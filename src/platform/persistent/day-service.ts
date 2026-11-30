import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROLE, USER_STATUS } from "@/platform/auth/constants";
import { writeAdminAudit } from "@/platform/audit/log";
import { gameHub } from "@/platform/realtime/game-hub";
import { persistentGameName } from "./game-name";

export interface DayRecord {
  id: string;
  gameId: string;
  dayNumber: number;
  status:
    | "OPEN"
    | "LOCKED"
    | "SETTLING"
    | "SETTLED"
    | "PAUSED";
  opensAt: Date | null;
  closesAt: Date | null;
  lockedAt: Date | null;
  settlementSeed: string | null;
  pausedFrom:
    | "OPEN"
    | "LOCKED"
    | "SETTLING"
    | "SETTLED"
    | "PAUSED"
    | null;
  pausedAt: Date | null;
  pausedRemainingMs: number | null;
  pausedById: string | null;
  voidedAt: Date | null;
}

export interface DayView {
  gameId: string;
  dayNumber: number;
  status: DayRecord["status"];
  opensAt: Date | null;
  closesAt: Date | null;
  pausedFrom: DayRecord["pausedFrom"];
  pausedAt: Date | null;
  pausedRemainingMs: number | null;
}

const daySelect = {
  id: true,
  gameId: true,
  dayNumber: true,
  status: true,
  opensAt: true,
  closesAt: true,
  lockedAt: true,
  settlementSeed: true,
  pausedFrom: true,
  pausedAt: true,
  pausedRemainingMs: true,
  pausedById: true,
  voidedAt: true,
} satisfies Prisma.GameDaySelect;

async function findCurrentDay(
  db: Pick<Prisma.TransactionClient, "gameDay">,
  gameId: string,
): Promise<DayRecord> {
  const days = await db.gameDay.findMany({
    where: {
      gameId,
      voidedAt: null,
      status: { not: "SETTLED" },
    },
    orderBy: { dayNumber: "desc" },
    take: 2,
    select: daySelect,
  });

  if (days.length === 0) {
    throw new AppError("CURRENT_DAY_MISSING", 409, "当前没有进行中的 GameDay");
  }
  if (days.length > 1) {
    throw new AppError("DAY_STATE_CONFLICT", 409, "当前 GameDay 状态冲突");
  }
  return days[0]!;
}

export async function getCurrentDay(gameId: string): Promise<DayRecord> {
  return findCurrentDay(prisma, gameId);
}

export async function getCurrentDayInTransaction(
  tx: Prisma.TransactionClient,
  gameId: string,
): Promise<DayRecord> {
  return findCurrentDay(tx, gameId);
}

export function assertSubmissionWindow(
  day: Pick<DayRecord, "status" | "opensAt" | "closesAt">,
  now: number,
): void {
  if (day.status === "PAUSED") {
    throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停");
  }
  if (day.status !== "OPEN") {
    throw new AppError("SUBMISSION_LOCKED", 409, "当前 Day 不接受提交");
  }
  if (!day.opensAt || now < day.opensAt.getTime()) {
    throw new AppError("DAY_NOT_STARTED", 409, "当前 Day 尚未开始");
  }
  if (!day.closesAt || now >= day.closesAt.getTime()) {
    throw new AppError("SUBMISSION_CLOSED", 409, "当前 Day 已截止");
  }
}

export function toDayView(day: DayRecord): DayView {
  return {
    gameId: day.gameId,
    dayNumber: day.dayNumber,
    status: day.status,
    opensAt: day.opensAt,
    closesAt: day.closesAt,
    pausedFrom: day.pausedFrom,
    pausedAt: day.pausedAt,
    pausedRemainingMs: day.pausedRemainingMs,
  };
}

export async function requireActiveAdmin(
  tx: Prisma.TransactionClient,
  adminId: string,
): Promise<void> {
  const admin = await tx.user.findUnique({
    where: { id: adminId },
    select: { role: true, status: true },
  });
  if (!admin || admin.role !== ROLE.ADMIN || admin.status !== USER_STATUS.ACTIVE) {
    throw new AppError("FORBIDDEN", 403, "只有管理员可以操作 GameDay");
  }
}

type PausableStatus = "OPEN" | "LOCKED";

async function pauseDayInternal(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now: number;
  allowed: readonly PausableStatus[];
}): Promise<DayView> {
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

    const current = await findCurrentDay(tx, input.gameId);
    if (current.dayNumber !== input.dayNumber) {
      throw new AppError("DAY_NOT_CURRENT", 409, "不是当前 GameDay");
    }
    if (current.status === "PAUSED") {
      throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停");
    }
    if (!input.allowed.includes(current.status as PausableStatus)) {
      throw new AppError(
        "DAY_NOT_OPEN",
        409,
        input.allowed.includes("OPEN") && input.allowed.includes("LOCKED")
          ? "只有 OPEN 或 LOCKED Day 可以暂停"
          : input.allowed.includes("OPEN")
            ? "只有 OPEN Day 可以暂停"
            : "只有 LOCKED Day 可以暂停",
      );
    }

    let remainingMs: number | null = null;
    if (current.status === "OPEN") {
      if (!current.opensAt || input.now < current.opensAt.getTime()) {
        throw new AppError("DAY_NOT_STARTED", 409, "当前 Day 尚未开始");
      }
      if (!current.closesAt || input.now >= current.closesAt.getTime()) {
        throw new AppError("SUBMISSION_CLOSED", 409, "当前 Day 已截止");
      }
      remainingMs = Math.max(0, current.closesAt.getTime() - input.now);
    }

    const pausedAt = new Date(input.now);
    const updated = await tx.gameDay.updateMany({
      where: {
        id: current.id,
        status: current.status,
        voidedAt: null,
      },
      data: {
        status: "PAUSED",
        pausedFrom: current.status,
        pausedAt,
        pausedById: input.adminId,
        pausedRemainingMs: remainingMs,
      },
    });
    if (updated.count !== 1) {
      throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 状态已变化");
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "DAY_PAUSED",
        targetType: "GameDay",
        targetId: current.id,
        detail: {
          gameId: input.gameId,
          dayNumber: current.dayNumber,
          pausedFrom: current.status,
          remainingMs,
        },
      },
      tx,
    );

    return toDayView({
      ...current,
      status: "PAUSED",
      pausedFrom: current.status,
      pausedAt,
      pausedById: input.adminId,
      pausedRemainingMs: remainingMs,
    });
  });

  gameHub.publish(input.gameId, {
    type: "day.updated",
    data: {
      gameId: input.gameId,
      dayNumber: result.dayNumber,
      status: "PAUSED",
    },
  });
  return result;
}

export async function pauseOpenDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<DayView> {
  return pauseDayInternal({
    ...input,
    now: input.now ?? Date.now(),
    allowed: ["OPEN"],
  });
}

export async function pausePersistentDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<DayView> {
  return pauseDayInternal({
    ...input,
    now: input.now ?? Date.now(),
    allowed: ["OPEN", "LOCKED"],
  });
}

async function resumeDayInternal(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now: number;
  allowed: readonly PausableStatus[];
}): Promise<DayView> {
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

    const current = await findCurrentDay(tx, input.gameId);
    if (current.dayNumber !== input.dayNumber) {
      throw new AppError("DAY_NOT_CURRENT", 409, "不是当前 GameDay");
    }
    if (current.status !== "PAUSED") {
      throw new AppError("DAY_NOT_OPEN", 409, "当前 Day 不在暂停状态");
    }
    if (
      current.pausedFrom !== "OPEN" &&
      current.pausedFrom !== "LOCKED"
    ) {
      throw new AppError("DAY_STATE_CONFLICT", 409, "暂停来源状态不可恢复");
    }
    if (!input.allowed.includes(current.pausedFrom)) {
      throw new AppError(
        "DAY_STATE_CONFLICT",
        409,
        current.pausedFrom === "OPEN"
          ? "只有 OPEN 暂停可以由该操作恢复"
          : "只有 LOCKED 暂停可以由该操作恢复",
      );
    }

    let closesAt = current.closesAt;
    if (current.pausedFrom === "OPEN") {
      if (
        current.pausedRemainingMs === null ||
        current.pausedRemainingMs < 0
      ) {
        throw new AppError("DAY_STATE_CONFLICT", 409, "暂停剩余时间缺失");
      }
      closesAt = new Date(input.now + current.pausedRemainingMs);
    }

    const updated = await tx.gameDay.updateMany({
      where: {
        id: current.id,
        status: "PAUSED",
        pausedFrom: current.pausedFrom,
        voidedAt: null,
      },
      data: {
        status: current.pausedFrom,
        closesAt,
        pausedFrom: null,
        pausedAt: null,
        pausedById: null,
        pausedRemainingMs: null,
      },
    });
    if (updated.count !== 1) {
      throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 状态已变化");
    }

    await writeAdminAudit(
      {
        actorId: input.adminId,
        action: "DAY_RESUMED",
        targetType: "GameDay",
        targetId: current.id,
        detail: {
          gameId: input.gameId,
          dayNumber: current.dayNumber,
          pausedFrom: current.pausedFrom,
          closesAt: closesAt?.toISOString() ?? null,
        },
      },
      tx,
    );

    return {
      gameId: current.gameId,
      dayNumber: current.dayNumber,
      status: current.pausedFrom,
      opensAt: current.opensAt,
      closesAt,
      pausedFrom: null,
      pausedAt: null,
      pausedRemainingMs: null,
    };
  });

  gameHub.publish(input.gameId, {
    type: "day.updated",
    data: {
      gameId: input.gameId,
      dayNumber: result.dayNumber,
      status: result.status,
    },
  });
  return result;
}

export async function resumeOpenDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<DayView> {
  return resumeDayInternal({
    ...input,
    now: input.now ?? Date.now(),
    allowed: ["OPEN"],
  });
}

export async function resumePersistentDay(input: {
  gameId: string;
  dayNumber: number;
  adminId: string;
  now?: number;
}): Promise<DayView> {
  return resumeDayInternal({
    ...input,
    now: input.now ?? Date.now(),
    allowed: ["OPEN", "LOCKED"],
  });
}

export async function getAdminGameView(gameId: string): Promise<{
  gameId: string;
  gameType: string;
  gameName: string;
  mode: "PERSISTENT";
  status: "ACTIVE" | "FINISHED";
  createdAt: Date;
  participantCount: number;
  currentDay: DayView | null;
  aggregate: { submittedCount: number; participantCount: number };
}> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      gameType: true,
      mode: true,
      status: true,
      createdAt: true,
      _count: { select: { players: true } },
      days: {
        where: {
          voidedAt: null,
          status: { not: "SETTLED" },
        },
        orderBy: { dayNumber: "desc" },
        take: 1,
        select: daySelect,
      },
    },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }

  const currentDay = game.days[0] ?? null;
  let submittedCount = 0;
  if (currentDay) {
    submittedCount = await prisma.submission.count({
      where: {
        dayId: currentDay.id,
        revisions: { some: { invalidatedAt: null } },
      },
    });
  }

  return {
    gameId: game.id,
    gameType: game.gameType,
    gameName: persistentGameName(game.gameType),
    mode: "PERSISTENT",
    status: game.status,
    createdAt: game.createdAt,
    participantCount: game._count.players,
    currentDay: currentDay ? toDayView(currentDay) : null,
    aggregate: {
      submittedCount,
      participantCount: game._count.players,
    },
  };
}
