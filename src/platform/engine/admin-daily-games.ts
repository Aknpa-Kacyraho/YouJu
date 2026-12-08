import { prisma } from "@/platform/db/client";
import { listGameDefinitions } from "@/games/registry";

export interface AdminDailyGameItem {
  gameId: string;
  gameType: string;
  gameName: string;
  chapter: number | null;
  playerCount: number;
  roomCode: string | null;
  updatedAt: Date;
}

export async function listAdminDailyGames(
  limit = 20,
): Promise<AdminDailyGameItem[]> {
  const definitions = new Map(
    listGameDefinitions()
      .filter((definition) => definition.meta.lifecycle === "daily")
      .map((definition) => [definition.meta.id, definition.meta.name]),
  );
  if (definitions.size === 0) return [];

  const games = await prisma.game.findMany({
    where: {
      gameType: { in: [...definitions.keys()] },
      status: "ACTIVE",
    },
    orderBy: { updatedAt: "desc" },
    take: Math.min(Math.max(limit, 1), 50),
    include: {
      _count: { select: { players: true } },
      room: { select: { code: true } },
    },
  });

  return games.map((game) => {
    const state = game.state as { chapter?: unknown } | null;
    return {
      gameId: game.id,
      gameType: game.gameType,
      gameName: definitions.get(game.gameType) ?? game.gameType,
      chapter:
        typeof state?.chapter === "number" ? state.chapter : null,
      playerCount: game._count.players,
      roomCode: game.room?.code ?? null,
      updatedAt: game.updatedAt,
    };
  });
}
