import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { getPersistentGameDefinition } from "@/games/persistent-registry";
import { assertJsonSerializable } from "@/games/shared/json";
import type { Viewer } from "@/games/contract";

export interface PersistentDayView {
  dayNumber: number;
  status:
    | "OPEN"
    | "LOCKED"
    | "SETTLING"
    | "SETTLED"
    | "PAUSED";
  opensAt: Date | null;
  closesAt: Date | null;
  pausedFrom:
    | "OPEN"
    | "LOCKED"
    | "SETTLING"
    | "SETTLED"
    | "PAUSED"
    | null;
}

export interface PersistentPlayerView {
  gameId: string;
  gameName: string;
  gameType: string;
  mode: "PERSISTENT";
  status: "ACTIVE" | "FINISHED";
  revision: number;
  schemaVersion: number;
  day: PersistentDayView | null;
  aggregate: {
    submittedCount: number;
    participantCount: number;
  };
  ownSubmission: {
    submissionId: string;
    revisionId: string;
    revision: number;
    submittedAt: Date;
  } | null;
  view: unknown;
  outcome: unknown;
}

export interface PersistentGameAccess {
  gameId: string;
  gameName: string;
  status: "ACTIVE" | "FINISHED";
  revision: number;
  finished: boolean;
  dayNumber: number | null;
  dayStatus: PersistentDayView["status"] | null;
}

const daySelect = {
  id: true,
  dayNumber: true,
  status: true,
  opensAt: true,
  closesAt: true,
  pausedFrom: true,
  voidedAt: true,
} satisfies Prisma.GameDaySelect;

function toDayView(
  day: {
    dayNumber: number;
    status: PersistentDayView["status"];
    opensAt: Date | null;
    closesAt: Date | null;
    pausedFrom: PersistentDayView["pausedFrom"];
  } | null,
): PersistentDayView | null {
  if (!day) return null;
  return {
    dayNumber: day.dayNumber,
    status: day.status,
    opensAt: day.opensAt,
    closesAt: day.closesAt,
    pausedFrom: day.pausedFrom,
  };
}

function getDefinition(gameType: string) {
  try {
    return getPersistentGameDefinition(gameType);
  } catch {
    throw new AppError("NOT_FOUND", 404, "长期游戏类型不存在");
  }
}

export async function getPersistentGameMode(
  gameId: string,
): Promise<"QUICK" | "PERSISTENT"> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { mode: true },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
  return game.mode;
}

export async function getPersistentPlayerView(
  gameId: string,
  userId: string,
): Promise<PersistentPlayerView> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      gameType: true,
      mode: true,
      status: true,
      state: true,
      revision: true,
      schemaVersion: true,
      outcome: true,
      _count: { select: { players: true } },
      days: {
        where: { voidedAt: null, status: { not: "SETTLED" } },
        orderBy: { dayNumber: "desc" },
        take: 1,
        select: daySelect,
      },
    },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }

  const player = await prisma.gamePlayer.findUnique({
    where: { gameId_userId: { gameId, userId } },
    select: { id: true, seat: true },
  });
  if (!player) {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在或你不是参与者");
  }

  const definition = getDefinition(game.gameType);
  const state = definition.parseState(game.state);
  const viewer: Viewer = {
    kind: "player",
    userId,
    seat: player.seat,
  };
  const view = definition.project(state, viewer);
  try {
    assertJsonSerializable(view);
  } catch {
    throw new AppError("INTERNAL", 500, "对局视图不可用");
  }

  const currentDay = game.days[0] ?? null;
  let ownSubmission: PersistentPlayerView["ownSubmission"] = null;
  let submittedCount = 0;
  if (currentDay) {
    const submission = await prisma.submission.findUnique({
      where: {
        dayId_gamePlayerId: {
          dayId: currentDay.id,
          gamePlayerId: player.id,
        },
      },
      include: {
        revisions: {
          where: { invalidatedAt: null },
          take: 1,
          select: {
            id: true,
            revision: true,
            submittedAt: true,
          },
        },
      },
    });
    const active = submission?.revisions[0];
    if (submission && active) {
      ownSubmission = {
        submissionId: submission.id,
        revisionId: active.id,
        revision: active.revision,
        submittedAt: active.submittedAt,
      };
    }
    submittedCount = await prisma.submission.count({
      where: {
        dayId: currentDay.id,
        revisions: { some: { invalidatedAt: null } },
      },
    });
  }

  return {
    gameId: game.id,
    gameName: definition.meta.name,
    gameType: game.gameType,
    mode: "PERSISTENT",
    status: game.status,
    revision: game.revision,
    schemaVersion: game.schemaVersion,
    day: toDayView(currentDay),
    aggregate: {
      submittedCount,
      participantCount: game._count.players,
    },
    ownSubmission,
    view,
    outcome: game.outcome,
  };
}

export async function getPersistentGameAccess(
  gameId: string,
  userId: string,
): Promise<PersistentGameAccess> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: {
      id: true,
      gameType: true,
      mode: true,
      status: true,
      revision: true,
      days: {
        where: { voidedAt: null, status: { not: "SETTLED" } },
        orderBy: { dayNumber: "desc" },
        take: 1,
        select: { dayNumber: true, status: true },
      },
    },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }
  const player = await prisma.gamePlayer.findUnique({
    where: { gameId_userId: { gameId, userId } },
    select: { id: true },
  });
  if (!player) {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在或你不是参与者");
  }
  const definition = getDefinition(game.gameType);
  const day = game.days[0] ?? null;
  return {
    gameId: game.id,
    gameName: definition.meta.name,
    status: game.status,
    revision: game.revision,
    finished: game.status === "FINISHED",
    dayNumber: day?.dayNumber ?? null,
    dayStatus: day?.status ?? null,
  };
}

export async function getPersistentPublicHistory(input: {
  gameId: string;
  userId: string;
  cursor?: number;
  limit?: number;
}): Promise<{
  days: Array<{
    dayNumber: number;
    settledAt: Date | null;
    report: Prisma.JsonValue;
  }>;
  nextCursor: string | null;
}> {
  const game = await prisma.game.findUnique({
    where: { id: input.gameId },
    select: { id: true, mode: true },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }
  const player = await prisma.gamePlayer.findUnique({
    where: {
      gameId_userId: {
        gameId: input.gameId,
        userId: input.userId,
      },
    },
    select: { id: true },
  });
  if (!player) {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在或你不是参与者");
  }

  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  const rows = await prisma.gameDay.findMany({
    where: {
      gameId: input.gameId,
      status: "SETTLED",
      voidedAt: null,
      ...(input.cursor === undefined
        ? {}
        : { dayNumber: { lt: input.cursor } }),
    },
    orderBy: { dayNumber: "desc" },
    take: limit + 1,
    select: {
      dayNumber: true,
      settledAt: true,
      report: true,
    },
  });
  const page = rows.filter((row) => row.report !== null).slice(0, limit);
  return {
    days: page.map((row) => ({
      dayNumber: row.dayNumber,
      settledAt: row.settledAt,
      report: row.report as Prisma.JsonValue,
    })),
    nextCursor:
      rows.length > limit
        ? String(page[page.length - 1]?.dayNumber ?? "")
        : null,
  };
}
