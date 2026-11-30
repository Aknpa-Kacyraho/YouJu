import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { writeAdminAudit } from "@/platform/audit/log";
import { gameHub } from "@/platform/realtime/game-hub";
import {
  getCurrentDayInTransaction,
  requireActiveAdmin,
  toDayView,
  type DayView,
} from "../day-service";

export async function lockDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<DayView> {
  const now = input.now ?? Date.now();

  const result = await prisma.$transaction(async (tx) => {
    await requireActiveAdmin(tx, input.adminId);

    const game = await tx.game.findUnique({
      where: { id: input.gameId },
      select: { id: true, mode: true, status: true },
    });
    if (!game || game.mode !== "PERSISTENT") {
      throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
    }
    if (game.status === "FINISHED") {
      throw new AppError("GAME_FINISHED", 409, "游戏已结束");
    }

    const current = await getCurrentDayInTransaction(tx, input.gameId);
    if (current.dayNumber !== input.dayNumber) {
      throw new AppError("DAY_NOT_CURRENT", 409, "不是当前 GameDay");
    }
    if (current.status === "PAUSED") {
      throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停，请先恢复");
    }
    if (current.status === "LOCKED") {
      return { day: toDayView(current), changed: false };
    }
    if (current.status !== "OPEN") {
      throw new AppError("DAY_NOT_OPEN", 409, "只有 OPEN Day 可以锁定");
    }

    const lockedAt = new Date(now);
    const settlementSeed = randomUUID();
    const updated = await tx.gameDay.updateMany({
      where: {
        id: current.id,
        status: "OPEN",
        voidedAt: null,
      },
      data: {
        status: "LOCKED",
        lockedAt,
        lockedById: input.adminId,
        settlementSeed,
      },
    });
    if (updated.count !== 1) {
      // 并发 LOCK：只有一个事务能完成状态转换；另一个必须重试。
      throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 状态已变化");
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "DAY_LOCKED",
        targetType: "GameDay",
        targetId: current.id,
        detail: {
          gameId: input.gameId,
          dayNumber: current.dayNumber,
          lockedAt: lockedAt.toISOString(),
        },
      },
      tx,
    );

    return {
      day: toDayView({ ...current, status: "LOCKED", lockedAt, settlementSeed }),
      changed: true,
    };
  });

  if (result.changed) {
    gameHub.publish(input.gameId, {
      type: "day.updated",
      data: {
        gameId: input.gameId,
        dayNumber: result.day.dayNumber,
        status: "LOCKED",
      },
    });
  }

  return result.day;
}
