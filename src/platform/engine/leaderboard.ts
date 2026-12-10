import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/platform/db/client";
import { listGameDefinitions } from "@/games/registry";
import { isPracticeBot } from "./bots";

const WIN_POINTS = 3;
const DRAW_POINTS = 1;
const TOP_LIMIT = 100;

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  games: number;
  winRate: number;
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[];
  totalPlayers: number;
  countedGames: number;
  self: LeaderboardEntry | null;
}

interface MutableEntry {
  userId: string;
  displayName: string;
  points: number;
  wins: number;
  draws: number;
  losses: number;
  games: number;
}

function readOutcome(
  value: Prisma.JsonValue | null,
): { winnerSeats: number[]; result: string | null } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;

  const winnerSeats = Array.isArray(record.winnerSeats)
    ? record.winnerSeats.filter(
        (seat): seat is number =>
          typeof seat === "number" && Number.isInteger(seat),
      )
    : [];
  const result = typeof record.result === "string" ? record.result : null;

  return { winnerSeats, result };
}

function rankedGameTypes(): string[] {
  return listGameDefinitions()
    .filter(
      (definition) =>
        definition.meta.modes.includes("quick") &&
        definition.meta.tags.includes("ranked"),
    )
    .map((definition) => definition.meta.id);
}

/**
 * 全站总排行榜：只统计注册玩家，游客、机器人、练习局与取消局都不计入。
 *
 * 当前不新增统计表，直接从已结束对局聚合；规模上来后再考虑物化。
 * 积分规则：胜 3 分、平 1 分、负 0 分。
 */
export async function getLeaderboard(
  currentUserId?: string,
): Promise<LeaderboardResult> {
  const gameTypes = rankedGameTypes();
  if (gameTypes.length === 0) {
    return {
      entries: [],
      totalPlayers: 0,
      countedGames: 0,
      self: null,
    };
  }

  const games = await prisma.game.findMany({
    where: {
      status: "FINISHED",
      mode: "QUICK",
      gameType: { in: gameTypes },
    },
    select: {
      id: true,
      outcome: true,
      players: {
        select: {
          userId: true,
          seat: true,
          displayName: true,
          isAnonymous: true,
          user: { select: { name: true } },
        },
      },
    },
  });

  const byUser = new Map<string, MutableEntry>();
  let countedGames = 0;

  for (const game of games) {
    if (game.players.some((player) => isPracticeBot(player.userId))) {
      continue;
    }

    const outcome = readOutcome(game.outcome);
    if (!outcome || outcome.result === "CANCELLED") continue;

    const winners = new Set(outcome.winnerSeats);
    const winnerCount = winners.size;
    const isFullDraw =
      winnerCount === 0 && outcome.result === "COMPLETED";
    const isRated = winnerCount > 0 || isFullDraw;
    if (!isRated) continue;

    const registeredPlayers = game.players.filter(
      (player) => !player.isAnonymous,
    );
    if (registeredPlayers.length === 0) continue;

    countedGames += 1;

    for (const player of registeredPlayers) {
      const displayName = player.user?.name ?? player.displayName;
      const entry =
        byUser.get(player.userId) ??
        {
          userId: player.userId,
          displayName,
          points: 0,
          wins: 0,
          draws: 0,
          losses: 0,
          games: 0,
        };

      entry.displayName = displayName;
      entry.games += 1;

      if (winnerCount === 1 && winners.has(player.seat)) {
        entry.wins += 1;
        entry.points += WIN_POINTS;
      } else if (winnerCount > 1 && winners.has(player.seat)) {
        // 旧游戏可能用多个 winnerSeats 表示并列第一；按平局计分。
        entry.draws += 1;
        entry.points += DRAW_POINTS;
      } else if (isFullDraw) {
        entry.draws += 1;
        entry.points += DRAW_POINTS;
      } else {
        entry.losses += 1;
      }

      byUser.set(player.userId, entry);
    }
  }

  const ranked = [...byUser.values()]
    .map((entry) => ({
      ...entry,
      winRate:
        entry.games > 0
          ? Math.round((entry.wins / entry.games) * 1000) / 10
          : 0,
    }))
    .sort(
      (left, right) =>
        right.points - left.points ||
        right.wins - left.wins ||
        right.winRate - left.winRate ||
        right.games - left.games ||
        left.displayName.localeCompare(right.displayName, "zh-CN") ||
        left.userId.localeCompare(right.userId),
    )
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

  const self =
    currentUserId === undefined
      ? null
      : (ranked.find((entry) => entry.userId === currentUserId) ?? null);

  return {
    entries: ranked.slice(0, TOP_LIMIT),
    totalPlayers: ranked.length,
    countedGames,
    self,
  };
}
