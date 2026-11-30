import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { requireActiveAdmin } from "../day-service";
import type { RoomSettlementEvent } from "./types";

export interface RollbackResult {
  gameId: string;
  dayNumber: number;
  status: "LOCKED";
  revision: number;
  rolledBackAt: Date;
  voidedDayNumber: number | null;
}

export async function rollbackDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  reason: string;
  now?: number;
}): Promise<RollbackResult> {
  const now = input.now ?? Date.now();
  const rolledBackAt = new Date(now);

  const transactionResult = await prisma.$transaction(async (tx) => {
    await requireActiveAdmin(tx, input.adminId);

    const game = await tx.game.findUnique({
      where: { id: input.gameId },
      select: {
        id: true,
        mode: true,
        status: true,
        revision: true,
        schemaVersion: true,
        state: true,
        config: true,
        outcome: true,
        deadlineAt: true,
        phase: true,
      },
    });
    if (!game || game.mode !== "PERSISTENT") {
      throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
    }

    const room = await tx.room.findUnique({
      where: { gameId: input.gameId },
      select: {
        id: true,
        code: true,
        status: true,
        version: true,
      },
    });
    if (room?.status === ROOM_STATUS.CLOSED) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "关联房间已关闭，不能回滚游戏",
      );
    }
    let roomEvent: RoomSettlementEvent | null = null;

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
        settledRevision: true,
        settlementSeed: true,
        previewHash: true,
        lockedAt: true,
        voidedAt: true,
      },
    });
    if (!day || day.voidedAt) {
      throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
    }
    if (day.status !== "SETTLED") {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "只有已结算的 GameDay 可以回滚",
      );
    }
    if (!day.settleAttemptId || day.settledRevision === null) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "GameDay 缺少结算记录",
      );
    }

    const latestSettled = await tx.gameDay.findFirst({
      where: { gameId: input.gameId, status: "SETTLED" },
      orderBy: { dayNumber: "desc" },
      select: { dayNumber: true },
    });
    if (!latestSettled || latestSettled.dayNumber !== day.dayNumber) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "只能回滚最近一个已结算 Day",
      );
    }

    const snapshot = await tx.gameSnapshot.findUnique({
      where: {
        gameId_settleAttemptId: {
          gameId: input.gameId,
          settleAttemptId: day.settleAttemptId,
        },
      },
      select: {
        id: true,
        dayNumber: true,
        settleAttemptId: true,
        gameRevision: true,
        schemaVersion: true,
        state: true,
        status: true,
        outcome: true,
        deadlineAt: true,
        phase: true,
      },
    });
    if (
      !snapshot ||
      snapshot.dayNumber !== day.dayNumber ||
      snapshot.settleAttemptId !== day.settleAttemptId
    ) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "找不到对应的结算 Snapshot",
      );
    }
    if (snapshot.status !== "ACTIVE") {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "Snapshot 不是可回滚的活跃状态",
      );
    }
    if (
      game.revision !== day.settledRevision ||
      game.schemaVersion !== snapshot.schemaVersion ||
      snapshot.gameRevision !== day.settledRevision - 1
    ) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "Game revision 与结算记录不一致",
      );
    }

    const laterDays = await tx.gameDay.findMany({
      where: {
        gameId: input.gameId,
        dayNumber: { gt: day.dayNumber },
      },
      orderBy: { dayNumber: "asc" },
      select: {
        id: true,
        dayNumber: true,
        status: true,
        voidedAt: true,
        lockedAt: true,
        settleAttemptId: true,
        settledAt: true,
      },
    });
    const activeLater = laterDays.filter((later) => later.voidedAt === null);
    if (activeLater.length > 1) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "后续存在多个活跃 GameDay",
      );
    }
    const nextDay = activeLater[0] ?? null;
    if (nextDay) {
      if (
        nextDay.status !== "OPEN" ||
        nextDay.lockedAt !== null ||
        nextDay.settleAttemptId !== null ||
        nextDay.settledAt !== null
      ) {
        throw new AppError(
          "ROLLBACK_NOT_ALLOWED",
          409,
          "下一 Day 已进入不可逆结算流程",
        );
      }
      const validSubmissions = await tx.submission.count({
        where: {
          dayId: nextDay.id,
          revisions: { some: { invalidatedAt: null } },
        },
      });
      if (validSubmissions > 0) {
        throw new AppError(
          "ROLLBACK_NOT_ALLOWED",
          409,
          "下一 Day 已有有效提交，不能回滚",
        );
      }
    }

    const nextRevision = game.revision + 1;
    const restored = await tx.game.updateMany({
      where: {
        id: game.id,
        revision: game.revision,
      },
      data: {
        state: snapshot.state as Prisma.InputJsonValue,
        schemaVersion: snapshot.schemaVersion,
        status: snapshot.status,
        outcome:
          snapshot.outcome === null
            ? Prisma.DbNull
            : (snapshot.outcome as Prisma.InputJsonValue),
        deadlineAt: snapshot.deadlineAt,
        phase: snapshot.phase,
        revision: nextRevision,
        finishedAt: null,
      },
    });
    if (restored.count !== 1) {
      throw new AppError(
        "GAME_REVISION_CONFLICT",
        409,
        "游戏状态已变化，无法回滚",
      );
    }

    // 先 void 下一 Day，避免当前 Day 恢复 LOCKED 时触发活跃 Day 唯一索引。
    if (nextDay) {
      const voided = await tx.gameDay.updateMany({
        where: {
          id: nextDay.id,
          status: "OPEN",
          voidedAt: null,
          lockedAt: null,
          settleAttemptId: null,
          settledAt: null,
        },
        data: { voidedAt: rolledBackAt },
      });
      if (voided.count !== 1) {
        throw new AppError(
          "ROLLBACK_NOT_ALLOWED",
          409,
          "下一 Day 状态已变化",
        );
      }
      const validAfterVoid = await tx.submission.count({
        where: {
          dayId: nextDay.id,
          revisions: { some: { invalidatedAt: null } },
        },
      });
      if (validAfterVoid > 0) {
        throw new AppError(
          "ROLLBACK_NOT_ALLOWED",
          409,
          "下一 Day 已有有效提交，不能回滚",
        );
      }
    }

    const rolled = await tx.gameDay.updateMany({
      where: {
        id: day.id,
        status: "SETTLED",
        settleAttemptId: day.settleAttemptId,
        settledRevision: day.settledRevision,
      },
      data: {
        status: "LOCKED",
        rolledBackAt,
        settledAt: null,
        settledById: null,
        settledRevision: null,
        report: Prisma.DbNull,
        settleAttemptId: null,
        settleStartedAt: null,
        settleError: null,
        interruptedAt: null,
      },
    });
    if (rolled.count !== 1) {
      throw new AppError(
        "ROLLBACK_NOT_ALLOWED",
        409,
        "GameDay 结算状态已变化",
      );
    }

    if (room?.status === ROOM_STATUS.FINISHED) {
      const roomUpdated = await tx.room.updateMany({
        where: {
          id: room.id,
          status: ROOM_STATUS.FINISHED,
        },
        data: {
          status: ROOM_STATUS.IN_GAME,
          version: { increment: 1 },
        },
      });
      if (roomUpdated.count !== 1) {
        throw new AppError(
          "ROLLBACK_NOT_ALLOWED",
          409,
          "关联房间状态已变化",
        );
      }
      roomEvent = { code: room.code, version: room.version + 1 };
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "ROLLBACK_APPLIED",
        targetType: "GameDay",
        targetId: day.id,
        detail: {
          gameId: input.gameId,
          dayNumber: day.dayNumber,
          attemptId: day.settleAttemptId,
          snapshotId: snapshot.id,
          oldRevision: game.revision,
          newRevision: nextRevision,
          voidedDayNumber: nextDay?.dayNumber ?? null,
          roomRestored: roomEvent !== null,
          reason: input.reason,
        },
      },
      tx,
    );

    return {
      result: {
        gameId: input.gameId,
        dayNumber: day.dayNumber,
        status: "LOCKED" as const,
        revision: nextRevision,
        rolledBackAt,
        voidedDayNumber: nextDay?.dayNumber ?? null,
      },
      roomEvent,
    };
  });

  const { result, roomEvent } = transactionResult;
  gameHub.publish(input.gameId, {
    type: "day.updated",
    data: {
      gameId: input.gameId,
      dayNumber: result.dayNumber,
      status: "LOCKED",
    },
  });
  gameHub.publish(input.gameId, {
    type: "game.updated",
    data: {
      gameId: input.gameId,
      revision: result.revision,
      status: "ACTIVE",
    },
  });
  if (roomEvent) {
    roomHub.publish(roomEvent.code, {
      type: "room.updated",
      data: {
        code: roomEvent.code,
        version: roomEvent.version,
        status: ROOM_STATUS.IN_GAME,
      },
    });
  }

  return result;
}
