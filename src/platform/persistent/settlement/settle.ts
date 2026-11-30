import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { assertJsonSerializable } from "@/games/shared/json";
import type { GameOutcome } from "@/games/contract";
import type { JsonObject } from "@/games/shared/json";
import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { requireActiveAdmin } from "../day-service";
import { applySettle } from "./apply";
import {
  computeSettlement,
  loadSettlementContext,
} from "./context";
import { failSettle } from "./fail";
import type {
  BeginSettleResult,
  SettlementView,
} from "./types";

export interface SettleDayInput {
  gameId: string;
  dayNumber: number;
  adminId: string;
  settleAttemptId: string;
  previewHash: string;
  now?: number;
}

export async function loadExistingSettlement(input: {
  gameId: string;
  dayNumber: number;
  attemptId: string;
}): Promise<SettlementView> {
  const day = await prisma.gameDay.findUnique({
    where: {
      gameId_dayNumber: {
        gameId: input.gameId,
        dayNumber: input.dayNumber,
      },
    },
    select: {
      id: true,
      dayNumber: true,
      status: true,
      settleAttemptId: true,
      previewHash: true,
      report: true,
    },
  });
  if (!day) {
    throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
  }
  if (day.status !== "SETTLED" || day.settleAttemptId !== input.attemptId) {
    throw new AppError(
      "SETTLE_ATTEMPT_CONFLICT",
      409,
      "该 attempt 未完成结算",
    );
  }
  if (!day.previewHash || day.report === null) {
    throw new AppError("INTERNAL", 500, "结算报告不可用");
  }

  const game = await prisma.game.findUnique({
    where: { id: input.gameId },
    select: {
      revision: true,
      status: true,
      outcome: true,
    },
  });
  if (!game) {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }

  const report = day.report as JsonObject;
  const outcome = (game.outcome as GameOutcome | null) ?? null;
  try {
    assertJsonSerializable(report);
    if (outcome !== null) assertJsonSerializable(outcome);
  } catch {
    throw new AppError("INTERNAL", 500, "结算报告不可用");
  }

  let nextDay: SettlementView["nextDay"] = null;
  if (game.status === "ACTIVE") {
    const next = await prisma.gameDay.findFirst({
      where: {
        gameId: input.gameId,
        dayNumber: { gt: day.dayNumber },
        voidedAt: null,
      },
      orderBy: { dayNumber: "asc" },
      select: { dayNumber: true, opensAt: true, closesAt: true },
    });
    if (!next || !next.opensAt || !next.closesAt) {
      throw new AppError("INTERNAL", 500, "下一 GameDay 不可用");
    }
    nextDay = {
      dayNumber: next.dayNumber,
      opensAt: next.opensAt,
      closesAt: next.closesAt,
    };
  }

  return {
    gameId: input.gameId,
    dayNumber: day.dayNumber,
    attemptId: input.attemptId,
    previewHash: day.previewHash,
    revision: game.revision,
    status: game.status,
    finished: game.status === "FINISHED",
    report,
    outcome,
    nextDay,
    idempotent: true,
  };
}

export async function beginSettle(
  input: SettleDayInput,
): Promise<BeginSettleResult> {
  const now = input.now ?? Date.now();
  const day = await prisma.gameDay.findUnique({
    where: {
      gameId_dayNumber: {
        gameId: input.gameId,
        dayNumber: input.dayNumber,
      },
    },
    select: {
      id: true,
      status: true,
      settleAttemptId: true,
      settlementSeed: true,
      previewHash: true,
      voidedAt: true,
    },
  });
  if (!day || day.voidedAt) {
    throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
  }
  if (day.status === "SETTLED") {
    if (day.settleAttemptId === input.settleAttemptId) {
      return {
        kind: "already_settled",
        settlement: await loadExistingSettlement({
          gameId: input.gameId,
          dayNumber: input.dayNumber,
          attemptId: input.settleAttemptId,
        }),
      };
    }
    throw new AppError(
      "SETTLE_ATTEMPT_CONFLICT",
      409,
      "该 GameDay 已由其他 attempt 结算",
    );
  }
  if (day.status === "SETTLING") {
    if (day.settleAttemptId === input.settleAttemptId) {
      throw new AppError("SETTLE_IN_PROGRESS", 409, "该结算 attempt 正在进行中");
    }
    throw new AppError(
      "SETTLE_ATTEMPT_CONFLICT",
      409,
      "该 GameDay 正在由其他 attempt 结算",
    );
  }
  if (day.status === "PAUSED") {
    throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停");
  }
  if (day.status !== "LOCKED") {
    throw new AppError("DAY_NOT_LOCKED", 409, "只有 LOCKED Day 可以结算");
  }
  if (day.settleAttemptId !== null) {
    throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 已有结算 attempt");
  }
  const existingSnapshot = await prisma.gameSnapshot.findUnique({
    where: {
      gameId_settleAttemptId: {
        gameId: input.gameId,
        settleAttemptId: input.settleAttemptId,
      },
    },
    select: { id: true },
  });
  if (existingSnapshot) {
    throw new AppError(
      "SETTLE_ATTEMPT_CONFLICT",
      409,
      "该结算 attempt 已产生 Snapshot",
    );
  }
  if (day.previewHash !== input.previewHash) {
    throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
  }

  const context = await loadSettlementContext({
    gameId: input.gameId,
    dayNumber: input.dayNumber,
    expectedStatus: "LOCKED",
  });
  if (context.previewHash !== input.previewHash) {
    throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      await requireActiveAdmin(tx, input.adminId);

      const current = await tx.gameDay.findUnique({
        where: { id: day.id },
        select: {
          id: true,
          status: true,
          settleAttemptId: true,
          settlementSeed: true,
          previewHash: true,
          voidedAt: true,
        },
      });
      if (!current || current.voidedAt) {
        throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
      }
      if (current.status === "SETTLED") {
        if (current.settleAttemptId === input.settleAttemptId) {
          return { kind: "already_settled" as const };
        }
        throw new AppError(
          "SETTLE_ATTEMPT_CONFLICT",
          409,
          "该 GameDay 已由其他 attempt 结算",
        );
      }
      if (current.status === "SETTLING") {
        if (current.settleAttemptId === input.settleAttemptId) {
          throw new AppError(
            "SETTLE_IN_PROGRESS",
            409,
            "该结算 attempt 正在进行中",
          );
        }
        throw new AppError(
          "SETTLE_ATTEMPT_CONFLICT",
          409,
          "该 GameDay 正在由其他 attempt 结算",
        );
      }
      if (current.status === "PAUSED") {
        throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停");
      }
      if (current.status !== "LOCKED") {
        throw new AppError("DAY_NOT_LOCKED", 409, "只有 LOCKED Day 可以结算");
      }
      if (
        current.previewHash !== input.previewHash ||
        current.settlementSeed !== context.day.settlementSeed
      ) {
        throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
      }

      const updated = await tx.gameDay.updateMany({
        where: {
          id: current.id,
          status: "LOCKED",
          settleAttemptId: null,
          previewHash: input.previewHash,
          settlementSeed: context.day.settlementSeed,
          voidedAt: null,
        },
        data: {
          status: "SETTLING",
          settleAttemptId: input.settleAttemptId,
          settleStartedAt: new Date(now),
          settleError: null,
        },
      });
      if (updated.count !== 1) {
        const fresh = await tx.gameDay.findUnique({
          where: { id: current.id },
          select: { status: true, settleAttemptId: true },
        });
        if (fresh?.status === "SETTLING") {
          if (fresh.settleAttemptId === input.settleAttemptId) {
            throw new AppError(
              "SETTLE_IN_PROGRESS",
              409,
              "该结算 attempt 正在进行中",
            );
          }
          throw new AppError(
            "SETTLE_ATTEMPT_CONFLICT",
            409,
            "该 GameDay 正在由其他 attempt 结算",
          );
        }
        throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 状态已变化");
      }

      await writeAdminAudit(
        {
          actorId: input.adminId,
          action: "SETTLE_BEGIN",
          targetType: "GameDay",
          targetId: current.id,
          detail: {
            gameId: input.gameId,
            dayNumber: input.dayNumber,
            attemptId: input.settleAttemptId,
            previewHash: input.previewHash,
          },
        },
        tx,
      );

      return { kind: "begun" as const };
    });

    if (result.kind === "already_settled") {
      return {
        kind: "already_settled",
        settlement: await loadExistingSettlement({
          gameId: input.gameId,
          dayNumber: input.dayNumber,
          attemptId: input.settleAttemptId,
        }),
      };
    }

    return {
      kind: "begun",
      attemptId: input.settleAttemptId,
      previewHash: input.previewHash,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if ((error as { code?: string }).code === "P2002") {
      throw new AppError(
        "SETTLE_ATTEMPT_CONFLICT",
        409,
        "结算 attempt 已被使用",
      );
    }
    throw error;
  }
}

export async function settleDay(
  input: SettleDayInput,
): Promise<SettlementView> {
  const begin = await beginSettle(input);
  if (begin.kind === "already_settled") {
    return begin.settlement;
  }

  let stage: "compute" | "apply" = "compute";
  try {
    const context = await loadSettlementContext({
      gameId: input.gameId,
      dayNumber: input.dayNumber,
      expectedStatus: "SETTLING",
      expectedAttemptId: input.settleAttemptId,
    });
    const computed = computeSettlement(context);
    if (computed.previewHash !== input.previewHash) {
      throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
    }

    stage = "apply";
    const applied = await applySettle({
      gameId: input.gameId,
      dayNumber: input.dayNumber,
      adminId: input.adminId,
      attemptId: input.settleAttemptId,
      previewHash: input.previewHash,
      context,
      computed,
      now: input.now,
    });
    if (!applied.applied) {
      return loadExistingSettlement({
        gameId: input.gameId,
        dayNumber: input.dayNumber,
        attemptId: input.settleAttemptId,
      });
    }

    const settlement = applied.settlement;
    gameHub.publish(input.gameId, {
      type: "day.updated",
      data: {
        gameId: input.gameId,
        dayNumber: settlement.dayNumber,
        status: "SETTLED",
      },
    });
    if (settlement.nextDay) {
      gameHub.publish(input.gameId, {
        type: "day.updated",
        data: {
          gameId: input.gameId,
          dayNumber: settlement.nextDay.dayNumber,
          status: "OPEN",
        },
      });
    }
    gameHub.publish(input.gameId, {
      type: "game.updated",
      data: {
        gameId: input.gameId,
        revision: settlement.revision,
        status: settlement.status,
      },
    });
    if (applied.roomEvent) {
      roomHub.publish(applied.roomEvent.code, {
        type: "room.updated",
        data: {
          code: applied.roomEvent.code,
          version: applied.roomEvent.version,
          status: ROOM_STATUS.FINISHED,
        },
      });
    }

    return settlement;
  } catch (error) {
    const errorCode = error instanceof AppError ? error.code : "INTERNAL";
    try {
      await failSettle({
        gameId: input.gameId,
        dayNumber: input.dayNumber,
        adminId: input.adminId,
        attemptId: input.settleAttemptId,
        stage,
        errorCode,
      });
    } catch {
      // 失败清理本身失败时保留原始错误；人工恢复由 P3-3-3 负责。
      logger.error("settle_fail_transition_failed", {
        gameId: input.gameId,
        dayNumber: input.dayNumber,
        errorCode,
      });
    }
    throw error;
  }
}
