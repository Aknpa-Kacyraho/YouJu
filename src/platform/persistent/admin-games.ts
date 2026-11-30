import { prisma } from "@/platform/db/client";
import { AppError } from "@/lib/errors";
import type { DayStatus, GameStatus } from "@/generated/prisma/client";
import { persistentGameName } from "./game-name";

export interface AdminGameListItem {
  gameId: string;
  gameType: string;
  gameName: string;
  mode: "QUICK" | "PERSISTENT";
  status: GameStatus;
  createdAt: Date;
  participantCount: number;
  currentDay: {
    dayNumber: number;
    status: DayStatus;
  } | null;
}

export interface AdminGameList {
  games: AdminGameListItem[];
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

/**
 * 管理员游戏列表使用复合 cursor（createdAt + id），
 * 与 createdAt DESC, id DESC 完全对应，避免相同时间下重复/遗漏。
 */
export async function listAdminGames(options: {
  cursor?: string;
  limit?: number;
}): Promise<AdminGameList> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const cursor = options.cursor ? decodeCursor(options.cursor) : null;

  const rows = await prisma.game.findMany({
    where: {
      mode: "PERSISTENT",
      ...(cursor
        ? {
            OR: [
              { createdAt: { lt: cursor.createdAt } },
              {
                createdAt: cursor.createdAt,
                id: { lt: cursor.id },
              },
            ],
          }
        : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    include: {
      _count: {
        select: { players: true },
      },
      days: {
        where: {
          voidedAt: null,
          status: { not: "SETTLED" },
        },
        orderBy: { dayNumber: "desc" },
        take: 1,
        select: {
          dayNumber: true,
          status: true,
        },
      },
    },
  });

  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > limit && last
      ? encodeCursor({ createdAt: last.createdAt, id: last.id })
      : null;

  return {
    games: page.map((game) => ({
      gameId: game.id,
      gameType: game.gameType,
      gameName: persistentGameName(game.gameType),
      mode: game.mode,
      status: game.status,
      createdAt: game.createdAt,
      participantCount: game._count.players,
      currentDay: game.days[0]
        ? {
            dayNumber: game.days[0].dayNumber,
            status: game.days[0].status,
          }
        : null,
    })),
    nextCursor,
  };
}
