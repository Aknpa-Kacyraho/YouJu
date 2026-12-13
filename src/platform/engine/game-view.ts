import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import type { Viewer } from "@/games/contract";
import {
  parseGameState,
  projectGameView,
  readRuntimeStatus,
  requireGameDefinition,
} from "./definitions";
import type { GameAccess, GameViewPayload } from "./types";
import { isPracticeBot } from "./bots";

const gameInclude = {
  room: { select: { code: true } },
  players: {
    orderBy: { seat: "asc" as const },
    select: {
      userId: true,
      seat: true,
      displayName: true,
      isAnonymous: true,
    },
  },
} satisfies Prisma.GameInclude;

type GameWithPlayers = Prisma.GameGetPayload<{ include: typeof gameInclude }>;

function assertPlayer(game: GameWithPlayers, userId: string) {
  const player = game.players.find((item) => item.userId === userId);
  if (!player) {
    throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  }
  return player;
}

function readOutcomeWinnerSeats(outcome: unknown): number[] {
  if (!outcome || typeof outcome !== "object" || Array.isArray(outcome)) {
    return [];
  }
  const value = (outcome as Record<string, unknown>).winnerSeats;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (seat): seat is number =>
      typeof seat === "number" && Number.isInteger(seat),
  );
}

function buildView(
  game: GameWithPlayers,
  player: { userId: string; seat: number },
  view: unknown,
  runtime: ReturnType<typeof readRuntimeStatus>,
  gameName: string,
  submittedSeats: number[],
): GameViewPayload {
  return {
    gameId: game.id,
    gameName,
    gameType: game.gameType,
    roomCode: game.room?.code ?? null,
    mode: game.mode,
    status: game.status,
    revision: game.revision,
    schemaVersion: game.schemaVersion,
    phase: runtime.phase,
    deadlineAt: runtime.deadlineAt,
    finished: runtime.finished || game.status === "FINISHED",
    selfSeat: player.seat,
    submittedSeats,
    isPractice: game.players.some((item) => isPracticeBot(item.userId)),
    players: game.players.map((item) => ({
      seat: item.seat,
      displayName: item.displayName,
      isAnonymous: item.isAnonymous,
    })),
    view,
    outcome: game.outcome,
    winnerSeats: readOutcomeWinnerSeats(game.outcome),
  };
}

/** 页面选择游戏 UI 只需要类型；访问权限仍由 GET /api/games/:gameId 校验。 */
export async function getGameTypeForPage(
  gameId: string,
): Promise<string | null> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { gameType: true },
  });
  return game?.gameType ?? null;
}

export async function getGameView(
  gameId: string,
  userId: string,
): Promise<GameViewPayload> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: gameInclude,
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

  const player = assertPlayer(game, userId);
  const definition = requireGameDefinition(game.gameType);
  const state = parseGameState(definition, game.state, game.schemaVersion);
  const runtime = readRuntimeStatus(definition, state);
  const viewer: Viewer = {
    kind: "player",
    userId: player.userId,
    seat: player.seat,
  };
  const view = projectGameView(definition, state, viewer);
  const submissions = await prisma.gameActionSubmission.findMany({
    where: { gameId, round: game.revision },
    select: { seat: true },
    orderBy: { seat: "asc" },
  });

  return buildView(
    game,
    player,
    view,
    runtime,
    definition.meta.name,
    submissions.map((submission) => submission.seat),
  );
}

/**
 * SSE 只做玩家身份校验和版本通知，不向连接发送投影内容。
 */
export async function getGameAccess(
  gameId: string,
  userId: string,
): Promise<GameAccess> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      players: {
        where: { userId },
        select: { userId: true },
        take: 1,
      },
    },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
  if (game.players.length === 0) {
    throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  }

  const definition = requireGameDefinition(game.gameType);
  const state = parseGameState(definition, game.state, game.schemaVersion);
  const runtime = readRuntimeStatus(definition, state);

  return {
    gameId: game.id,
    status: game.status,
    revision: game.revision,
    finished: runtime.finished || game.status === "FINISHED",
    phase: runtime.phase,
  };
}
