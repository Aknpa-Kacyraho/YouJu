import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { isPracticeBot } from "@/platform/engine/bots";
import { normalizeRoomCode } from "@/platform/rooms/codes";
import { listGameDefinitions } from "@/games/registry";
import type {
  FeedbackCreateInput,
  FeedbackListInput,
  FeedbackType,
} from "./schemas";

export interface FeedbackSummary {
  id: string;
  type: FeedbackType;
  body: string;
  gameType: string | null;
  gameId: string | null;
  roomCode: string | null;
  pagePath: string | null;
  userName: string;
  isAnonymous: boolean;
  createdAt: string;
}

export interface FeedbackPage {
  items: FeedbackSummary[];
  nextCursor: string | null;
}

function sanitizePagePath(value: string | undefined): string | null {
  if (!value) return null;
  const path = value.split(/[?#]/)[0]?.trim() ?? "";
  if (!/^\/[^\s\u0000-\u001F\u007F]*$/.test(path)) return null;
  return path.slice(0, 200);
}

function knownGameType(value: string | undefined): string | null {
  if (!value) return null;
  const known = listGameDefinitions().some(
    (definition) =>
      definition.meta.id === value &&
      !definition.meta.tags.includes("internal"),
  );
  return known ? value : null;
}

async function resolveContext(
  userId: string,
  input: FeedbackCreateInput,
): Promise<{
  gameId: string | null;
  gameType: string | null;
  roomCode: string | null;
  pagePath: string | null;
  isPractice: boolean;
}> {
  let gameId: string | null = null;
  let gameType: string | null = null;
  let roomCode: string | null = null;
  let isPractice = false;

  if (input.gameId) {
    const game = await prisma.game.findFirst({
      where: {
        id: input.gameId,
        players: { some: { userId } },
      },
      select: {
        id: true,
        gameType: true,
        room: { select: { code: true } },
        players: { select: { userId: true }, take: 2 },
      },
    });
    if (game) {
      gameId = game.id;
      gameType = game.gameType;
      roomCode = game.room?.code ?? null;
      isPractice = game.players.some((player) =>
        isPracticeBot(player.userId),
      );
    }
  } else {
    gameType = knownGameType(input.gameType);
  }

  if (!roomCode && input.roomCode) {
    const code = normalizeRoomCode(input.roomCode);
    if (code.length >= 4 && code.length <= 16) {
      // 只接受提交者实际加入过的房间，避免伪造任意房间码污染反馈上下文。
      const room = await prisma.room.findFirst({
        where: { code, members: { some: { userId } } },
        select: { code: true },
      });
      if (room) roomCode = room.code;
    }
  }

  return {
    gameId,
    gameType,
    roomCode,
    pagePath: sanitizePagePath(input.pagePath),
    isPractice,
  };
}

async function findIdempotentFeedback(
  userId: string,
  input: FeedbackCreateInput,
): Promise<{ id: string; createdAt: string } | null> {
  if (!input.requestId) return null;
  const existing = await prisma.feedback.findUnique({
    where: { id: input.requestId },
    select: {
      id: true,
      userId: true,
      type: true,
      body: true,
      createdAt: true,
    },
  });
  if (!existing) return null;
  if (
    existing.userId !== userId ||
    existing.type !== input.type ||
    existing.body !== input.body
  ) {
    throw new AppError(
      "IDEMPOTENCY_CONFLICT",
      409,
      "请求标识已被使用",
    );
  }
  return { id: existing.id, createdAt: existing.createdAt.toISOString() };
}

export async function findFeedbackReplay(
  userId: string,
  input: FeedbackCreateInput,
): Promise<{ id: string; createdAt: string } | null> {
  return findIdempotentFeedback(userId, input);
}

export async function createFeedback(
  userId: string,
  input: FeedbackCreateInput,
): Promise<{ id: string; createdAt: string }> {
  const replay = await findIdempotentFeedback(userId, input);
  if (replay) return replay;

  const context = await resolveContext(userId, input);
  if (input.type === "FUN" && context.isPractice) {
    throw new AppError(
      "VALIDATION_FAILED",
      422,
      "练习局不参与赛后评价",
    );
  }
  try {
    const feedback = await prisma.feedback.create({
      data: {
        ...(input.requestId ? { id: input.requestId } : {}),
        userId,
        type: input.type,
        body: input.body,
        gameType: context.gameType,
        gameId: context.gameId,
        roomCode: context.roomCode,
        pagePath: context.pagePath,
      },
      select: { id: true, createdAt: true },
    });

    return {
      id: feedback.id,
      createdAt: feedback.createdAt.toISOString(),
    };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      // 并发重试：另一个请求已经用同一 requestId 写入，返回同一条记录。
      const raced = await findIdempotentFeedback(userId, input);
      if (raced) return raced;
      throw new AppError("IDEMPOTENCY_CONFLICT", 409, "请求标识已被使用");
    }
    throw error;
  }
}

export interface FunFeedbackRatingCounts {
  good: number;
  ok: number;
  bad: number;
  total: number;
}

export interface FunFeedbackSummary {
  total: FunFeedbackRatingCounts;
  byGame: Array<
    FunFeedbackRatingCounts & {
      gameType: string | null;
    }
  >;
}

/** 赛后评价聚合；只读，不返回用户或对局明细。 */
export async function getFunFeedbackSummary(): Promise<FunFeedbackSummary> {
  const rows = await prisma.feedback.groupBy({
    by: ["gameType", "body"],
    where: { type: "FUN" },
    _count: { _all: true },
  });

  const total: FunFeedbackRatingCounts = {
    good: 0,
    ok: 0,
    bad: 0,
    total: 0,
  };
  const byGame = new Map<
    string,
    FunFeedbackRatingCounts & { gameType: string | null }
  >();

  for (const row of rows) {
    const count = row._count._all;
    const key =
      row.body === "GOOD" ? "good" : row.body === "OK" ? "ok" : row.body === "BAD" ? "bad" : null;
    if (!key) continue;
    total[key] += count;
    total.total += count;

    const gameKey = row.gameType ?? "__unknown__";
    const entry =
      byGame.get(gameKey) ??
      {
        gameType: row.gameType,
        good: 0,
        ok: 0,
        bad: 0,
        total: 0,
      };
    entry[key] += count;
    entry.total += count;
    byGame.set(gameKey, entry);
  }

  return {
    total,
    byGame: [...byGame.values()].sort((left, right) => right.total - left.total),
  };
}

export async function listFeedback(
  input: FeedbackListInput,
): Promise<FeedbackPage> {
  if (input.cursor) {
    const cursor = await prisma.feedback.findUnique({
      where: { id: input.cursor },
      select: { id: true },
    });
    if (!cursor) {
      throw new AppError("VALIDATION_FAILED", 400, "分页游标无效");
    }
  }

  const rows = await prisma.feedback.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: input.limit + 1,
    ...(input.cursor
      ? { cursor: { id: input.cursor }, skip: 1 }
      : {}),
    include: {
      user: {
        select: { name: true, isAnonymous: true },
      },
    },
  });

  const hasMore = rows.length > input.limit;
  const page = rows.slice(0, input.limit);

  return {
    items: page.map((row) => ({
      id: row.id,
      type: row.type as FeedbackType,
      body: row.body,
      gameType: row.gameType,
      gameId: row.gameId,
      roomCode: row.roomCode,
      pagePath: row.pagePath,
      userName: row.user.name,
      isAnonymous: row.user.isAnonymous,
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor: hasMore ? page[page.length - 1]?.id ?? null : null,
  };
}
