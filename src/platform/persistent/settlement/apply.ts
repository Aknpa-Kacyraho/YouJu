import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { writeAdminAudit } from "@/platform/audit/log";
import { prisma } from "@/platform/db/client";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { readStoredCycleConfig } from "../config";
import { requireActiveAdmin } from "../day-service";
import type { ComputedSettlement, SettlementContext } from "./context";
import { getFixedRulesDefinition } from "./rules-version";
import type { ApplySettleResult, RoomSettlementEvent } from "./types";

export async function applySettle(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  attemptId: string;
  previewHash: string;
  context: SettlementContext;
  computed: ComputedSettlement;
  now?: number;
}): Promise<ApplySettleResult> {
  const now = input.now ?? Date.now();

  return prisma.$transaction(async (tx) => {
    await requireActiveAdmin(tx, input.adminId);

    const day = await tx.gameDay.findUnique({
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
        settlementSeed: true,
        previewHash: true,
        voidedAt: true,
      },
    });
    if (!day || day.voidedAt) {
      throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
    }
    if (day.status === "SETTLED") {
      if (day.settleAttemptId === input.attemptId) {
        return { applied: false };
      }
      throw new AppError(
        "SETTLE_ATTEMPT_CONFLICT",
        409,
        "该 GameDay 已由其他 attempt 结算",
      );
    }
    if (day.status !== "SETTLING" || day.settleAttemptId !== input.attemptId) {
      throw new AppError(
        "SETTLE_ATTEMPT_CONFLICT",
        409,
        "结算 attempt 与当前 GameDay 不匹配",
      );
    }
    if (day.previewHash !== input.previewHash) {
      throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
    }
    if (day.settlementSeed !== input.context.day.settlementSeed) {
      throw new AppError("DAY_STATE_CONFLICT", 409, "结算 seed 已变化");
    }
    if (input.computed.previewHash !== input.previewHash) {
      throw new AppError("STALE_PREVIEW", 409, "预览已失效，请重新预览");
    }

    const game = await tx.game.findUnique({
      where: { id: input.gameId },
      select: {
        id: true,
        gameType: true,
        mode: true,
        status: true,
        state: true,
        revision: true,
        schemaVersion: true,
        config: true,
        outcome: true,
        deadlineAt: true,
        phase: true,
      },
    });
    if (!game || game.mode !== "PERSISTENT") {
      throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
    }
    if (game.status !== "ACTIVE") {
      throw new AppError("GAME_FINISHED", 409, "游戏已结束");
    }
    if (
      game.revision !== input.context.game.revision ||
      game.schemaVersion !== input.context.game.schemaVersion
    ) {
      throw new AppError(
        "GAME_REVISION_CONFLICT",
        409,
        "游戏状态已变化，无法应用本次结算",
      );
    }
    const fixed = getFixedRulesDefinition({
      gameType: game.gameType,
      config: game.config,
      schemaVersion: game.schemaVersion,
    });
    if (fixed.rulesVersion !== input.context.rulesVersion) {
      throw new AppError(
        "GAME_VERSION_UNSUPPORTED",
        409,
        "当前服务端不支持该游戏规则版本",
      );
    }
    const storedCycle = readStoredCycleConfig(game.config);
    if (
      storedCycle.totalDays !== input.context.cycle.totalDays ||
      storedCycle.submissionDurationMs !==
        input.context.cycle.submissionDurationMs
    ) {
      throw new AppError(
        "GAME_REVISION_CONFLICT",
        409,
        "游戏周期配置已变化，无法应用本次结算",
      );
    }

    const nextDayNumber = day.dayNumber + 1;
    const finished =
      input.computed.outcome !== null ||
      input.computed.runtime.finished ||
      nextDayNumber > input.context.cycle.totalDays;
    const nextOpensAt = new Date(now);
    const nextClosesAt = new Date(
      now + input.context.cycle.submissionDurationMs,
    );
    const nextRevision = game.revision + 1;

    await tx.gameSnapshot.create({
      data: {
        gameId: game.id,
        dayNumber: day.dayNumber,
        label: `before-day-${day.dayNumber}`,
        settleAttemptId: input.attemptId,
        gameRevision: game.revision,
        schemaVersion: game.schemaVersion,
        state: game.state as Prisma.InputJsonValue,
        status: game.status,
        ...(game.outcome === null
          ? {}
          : { outcome: game.outcome as Prisma.InputJsonValue }),
        deadlineAt: game.deadlineAt,
        phase: game.phase,
        createdById: input.adminId,
      },
    });

    const updated = await tx.game.updateMany({
      where: {
        id: game.id,
        revision: game.revision,
        schemaVersion: game.schemaVersion,
        status: "ACTIVE",
      },
      data: {
        state: input.computed.state as Prisma.InputJsonValue,
        revision: nextRevision,
        status: finished ? "FINISHED" : "ACTIVE",
        outcome:
          input.computed.outcome === null
            ? Prisma.DbNull
            : (input.computed.outcome as unknown as Prisma.InputJsonValue),
        phase: input.computed.runtime.phase,
        deadlineAt: finished ? null : nextClosesAt,
        finishedAt: finished ? new Date(now) : null,
      },
    });
    if (updated.count !== 1) {
      throw new AppError(
        "GAME_REVISION_CONFLICT",
        409,
        "游戏状态已变化，无法应用本次结算",
      );
    }

    const settled = await tx.gameDay.updateMany({
      where: {
        id: day.id,
        status: "SETTLING",
        settleAttemptId: input.attemptId,
      },
      data: {
        status: "SETTLED",
        settledAt: new Date(now),
        settledById: input.adminId,
        settledRevision: nextRevision,
        report: input.computed.report as Prisma.InputJsonValue,
        settleError: null,
      },
    });
    if (settled.count !== 1) {
      throw new AppError(
        "SETTLE_ATTEMPT_CONFLICT",
        409,
        "GameDay 结算状态已变化",
      );
    }

    if (!finished) {
      const existingNextDay = await tx.gameDay.findUnique({
        where: {
          gameId_dayNumber: {
            gameId: game.id,
            dayNumber: nextDayNumber,
          },
        },
        select: {
          id: true,
          status: true,
          voidedAt: true,
          lockedAt: true,
          settleAttemptId: true,
          settledAt: true,
        },
      });
      if (existingNextDay) {
        if (
          existingNextDay.status !== "OPEN" ||
          existingNextDay.voidedAt === null ||
          existingNextDay.lockedAt !== null ||
          existingNextDay.settleAttemptId !== null ||
          existingNextDay.settledAt !== null
        ) {
          throw new AppError(
            "SETTLE_ATTEMPT_CONFLICT",
            409,
            "下一 GameDay 不可复用",
          );
        }
        const validSubmissions = await tx.submission.count({
          where: {
            dayId: existingNextDay.id,
            revisions: { some: { invalidatedAt: null } },
          },
        });
        if (validSubmissions > 0) {
          throw new AppError(
            "SETTLE_ATTEMPT_CONFLICT",
            409,
            "下一 GameDay 已有有效提交，不能复用",
          );
        }
        await tx.gameDay.update({
          where: { id: existingNextDay.id },
          data: {
            status: "OPEN",
            voidedAt: null,
            opensAt: nextOpensAt,
            closesAt: nextClosesAt,
            pausedFrom: null,
            pausedAt: null,
            pausedById: null,
            pausedRemainingMs: null,
            settleError: null,
          },
        });
      } else {
        await tx.gameDay.create({
          data: {
            gameId: game.id,
            dayNumber: nextDayNumber,
            status: "OPEN",
            opensAt: nextOpensAt,
            closesAt: nextClosesAt,
          },
        });
      }
    }

    let roomEvent: RoomSettlementEvent | null = null;
    if (finished) {
      const room = await tx.room.findUnique({
        where: { gameId: game.id },
        select: { id: true, code: true, status: true, version: true },
      });
      if (room && room.status === ROOM_STATUS.IN_GAME) {
        const roomUpdate = await tx.room.updateMany({
          where: { id: room.id, status: ROOM_STATUS.IN_GAME },
          data: {
            status: ROOM_STATUS.FINISHED,
            version: { increment: 1 },
          },
        });
        if (roomUpdate.count === 1) {
          roomEvent = { code: room.code, version: room.version + 1 };
        }
      }
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "SETTLE_APPLIED",
        targetType: "GameDay",
        targetId: day.id,
        detail: {
          gameId: game.id,
          dayNumber: day.dayNumber,
          attemptId: input.attemptId,
          revision: nextRevision,
          finished,
          nextDayNumber: finished ? null : nextDayNumber,
        },
      },
      tx,
    );

    return {
      applied: true,
      settlement: {
        gameId: game.id,
        dayNumber: day.dayNumber,
        attemptId: input.attemptId,
        previewHash: input.previewHash,
        revision: nextRevision,
        status: finished ? "FINISHED" : "ACTIVE",
        finished,
        report: input.computed.report,
        outcome: input.computed.outcome,
        nextDay: finished
          ? null
          : {
              dayNumber: nextDayNumber,
              opensAt: nextOpensAt,
              closesAt: nextClosesAt,
            },
        idempotent: false,
      },
      roomEvent,
    };
  });
}
