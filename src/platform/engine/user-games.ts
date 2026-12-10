import { AppError } from "@/lib/errors";
import { listGameDefinitions } from "@/games/registry";
import { prisma } from "@/platform/db/client";

export interface UserGameItem {
  id: string;
  gameType: string;
  gameName: string;
  mode: "QUICK" | "PERSISTENT";
  status: "ACTIVE" | "FINISHED";
  createdAt: Date;
  finishedAt: Date | null;
  seat: number;
  displayName: string;
  playerCount: number;
  roomCode: string | null;
  result: "WIN" | "DRAW" | "LOSS" | null;
  reason: string | null;
}

export interface UserGameList {
  games: UserGameItem[];
  nextCursor: string | null;
}

interface Cursor {
  createdAt: Date;
  id: string;
}

function encodeCursor(cursor: Cursor): string {
  return Buffer.from(
    `${cursor.createdAt.toISOString()}|${cursor.id}`,
    "utf8",
  ).toString("base64url");
}

function decodeCursor(value: string): Cursor {
  try {
    const [createdAt, id] = Buffer.from(value, "base64url")
      .toString("utf8")
      .split("|");
    if (!createdAt || !id) throw new Error("invalid cursor");
    const parsed = new Date(createdAt);
    if (Number.isNaN(parsed.getTime())) throw new Error("invalid date");
    return { createdAt: parsed, id };
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "cursor 不合法");
  }
}

function gameName(gameType: string): string {
  return (
    listGameDefinitions().find((definition) => definition.meta.id === gameType)
      ?.meta.name ?? gameType
  );
}

function resultFor(
  status: "ACTIVE" | "FINISHED",
  outcome: unknown,
  seat: number,
): { result: "WIN" | "DRAW" | "LOSS" | null; reason: string | null } {
  if (status !== "FINISHED") return { result: null, reason: null };
  if (!outcome || typeof outcome !== "object") {
    return { result: null, reason: null };
  }
  const value = outcome as {
    winnerSeats?: unknown;
    reason?: unknown;
    result?: unknown;
  };
  const reason = typeof value.reason === "string" ? value.reason : null;
  if (value.result === "CANCELLED") {
    return { result: null, reason };
  }
  if (!Array.isArray(value.winnerSeats)) {
    return { result: null, reason };
  }

  const winners = value.winnerSeats;
  if (winners.length === 0) {
    return {
      result: value.result === "COMPLETED" ? "DRAW" : null,
      reason,
    };
  }
  if (winners.length === 1) {
    return {
      result: winners.includes(seat) ? "WIN" : "LOSS",
      reason,
    };
  }
  // 多人并列第一：并列者记平局，其余记负。
  return {
    result: winners.includes(seat) ? "DRAW" : "LOSS",
    reason,
  };
}

/**
 * 当前用户参与过的对局。只返回公开摘要，不读取 Game.state、seed 或动作内容。
 * 使用 createdAt + id 复合 cursor，避免相同创建时间下分页重复/遗漏。
 */
export async function listUserGames(
  userId: string,
  options: { cursor?: string; limit?: number } = {},
): Promise<UserGameList> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;

  const rows = await prisma.game.findMany({
    where: {
      players: { some: { userId } },
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: cursor.createdAt } },
              { createdAt: cursor.createdAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    select: {
      id: true,
      gameType: true,
      mode: true,
      status: true,
      createdAt: true,
      finishedAt: true,
      outcome: true,
      room: { select: { code: true } },
      players: {
        where: { userId },
        select: { seat: true, displayName: true },
      },
      _count: { select: { players: true } },
    },
  });

  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];

  return {
    games: page.map((row) => {
      const self = row.players[0];
      const seat = self?.seat ?? 0;
      const { result, reason } = resultFor(row.status, row.outcome, seat);
      return {
        id: row.id,
        gameType: row.gameType,
        gameName: gameName(row.gameType),
        mode: row.mode,
        status: row.status,
        createdAt: row.createdAt,
        finishedAt: row.finishedAt,
        seat,
        displayName: self?.displayName ?? "",
        playerCount: row._count.players,
        roomCode: row.room?.code ?? null,
        result,
        reason,
      };
    }),
    nextCursor: hasMore && last ? encodeCursor(last) : null,
  };
}
