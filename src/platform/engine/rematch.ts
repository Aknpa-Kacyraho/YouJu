import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { normalizeRoomCode } from "@/platform/rooms/codes";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { roomHub } from "@/platform/realtime/room-hub";
import type { AnyGameDefinition } from "@/games/contract";
import { assertGameStartable } from "./archived";
import { parseGameConfig, requireGameDefinition } from "./definitions";
import {
  createRoomGameInTransaction,
  roomWithMembersInclude,
  type RoomWithMembers,
} from "./room-game";
import type { RematchGameResult } from "./types";

interface ReusableGame {
  id: string;
  gameType: string;
  mode: "QUICK" | "PERSISTENT";
  status: "ACTIVE" | "FINISHED";
  config: unknown;
}

/** FINISHED 房间才允许 rematch；其余状态按语义返回 409。 */
function assertFinishedRoom(room: {
  status: "LOBBY" | "IN_GAME" | "FINISHED" | "CLOSED";
}): void {
  switch (room.status) {
    case ROOM_STATUS.CLOSED:
      throw new AppError("ROOM_CLOSED", 409, "房间已关闭");
    case ROOM_STATUS.IN_GAME:
      throw new AppError("ROOM_IN_GAME", 409, "对局进行中，不能再来一局");
    case ROOM_STATUS.LOBBY:
      throw new AppError(
        "CONFLICT",
        409,
        "上一局尚未结束，不能再来一局",
      );
    case ROOM_STATUS.FINISHED:
      return;
  }
}

function assertReusableGame(
  game: ReusableGame | null,
): asserts game is ReusableGame {
  if (!game) {
    throw new AppError("CONFLICT", 409, "房间没有可复用的上一局");
  }
  if (game.status !== "FINISHED") {
    throw new AppError(
      "CONFLICT",
      409,
      "上一局尚未结束，不能再来一局",
    );
  }
  if (game.mode !== "QUICK") {
    throw new AppError("CONFLICT", 409, "该对局不支持再来一局");
  }
}

function resolveDefinition(gameType: string): AnyGameDefinition {
  let definition: AnyGameDefinition;
  try {
    definition = requireGameDefinition(gameType);
  } catch {
    throw new AppError("CONFLICT", 409, "上一局游戏类型不可用");
  }
  if (!definition.meta.modes.includes("quick")) {
    throw new AppError("CONFLICT", 409, "该游戏不支持快速房间对局");
  }
  assertGameStartable(definition);
  return definition;
}

function reuseConfig(
  definition: AnyGameDefinition,
  game: ReusableGame,
): unknown {
  try {
    return parseGameConfig(definition, game.config);
  } catch {
    throw new AppError("CONFLICT", 409, "上一局配置无法复用");
  }
}

function assertMemberCount(
  room: RoomWithMembers,
  definition: AnyGameDefinition,
): void {
  const { min, max } = definition.meta.players;
  if (room.members.length < min || room.members.length > max) {
    throw new AppError(
      "VALIDATION_FAILED",
      422,
      `该游戏需要 ${min}～${max} 名玩家`,
    );
  }
}

function isRetryableWriteConflict(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const code = (error as { code?: string }).code;
  if (code === "P2034" || code === "P2028") return true;
  const message = error instanceof Error ? error.message : "";
  return /SQLITE_BUSY|database is locked|write conflict/i.test(message);
}

/**
 * 同房间再来一局：复用上一局 gameType/config 与当前 RoomMember 快照。
 * 旧 Game 保留为 FINISHED，Room.gameId 指向新 Game；无 schema 变更。
 */
export async function rematchRoomGame(input: {
  roomCode: string;
  hostUserId: string;
  now?: number;
}): Promise<RematchGameResult> {
  const code = normalizeRoomCode(input.roomCode);
  const now = input.now ?? Date.now();

  const initialRoom = await prisma.room.findUnique({
    where: { code },
    include: roomWithMembersInclude,
  });
  if (!initialRoom) throw new AppError("NOT_FOUND", 404, "房间不存在");
  if (initialRoom.hostId !== input.hostUserId) {
    throw new AppError("FORBIDDEN", 403, "只有房主可以再来一局");
  }
  assertFinishedRoom(initialRoom);

  const oldGameId = initialRoom.gameId;
  if (!oldGameId) {
    throw new AppError("CONFLICT", 409, "房间没有可复用的上一局");
  }
  const initialGame = await prisma.game.findUnique({
    where: { id: oldGameId },
  });
  assertReusableGame(initialGame);

  const definition = resolveDefinition(initialGame.gameType);
  const config = reuseConfig(definition, initialGame);
  assertMemberCount(initialRoom, definition);

  const seed = randomUUID();

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const room = await tx.room.findUnique({
          where: { code },
          include: roomWithMembersInclude,
        });
        if (!room) throw new AppError("NOT_FOUND", 404, "房间不存在");
        if (room.hostId !== input.hostUserId) {
          throw new AppError("FORBIDDEN", 403, "只有房主可以再来一局");
        }
        assertFinishedRoom(room);

        const currentGameId = room.gameId;
        if (!currentGameId || currentGameId !== oldGameId) {
          throw new AppError(
            "CONFLICT",
            409,
            "房间对局状态已变化，请刷新后重试",
          );
        }

        const game = await tx.game.findUnique({
          where: { id: currentGameId },
        });
        assertReusableGame(game);
        if (game.gameType !== initialGame.gameType) {
          throw new AppError(
            "CONFLICT",
            409,
            "房间对局状态已变化，请刷新后重试",
          );
        }

        assertMemberCount(room, definition);

        return createRoomGameInTransaction(tx, {
          room,
          definition,
          gameType: game.gameType,
          config,
          seed,
          now,
          createdById: input.hostUserId,
          expectedStatus: ROOM_STATUS.FINISHED,
          expectedGameId: currentGameId,
        });
      });

      roomHub.publish(code, {
        type: "room.updated",
        data: {
          code,
          version: result.roomVersion,
          status: ROOM_STATUS.IN_GAME,
          hostId: input.hostUserId,
          gameId: result.gameId,
        },
      });

      return {
        gameId: result.gameId,
        roomCode: code,
        roomVersion: result.roomVersion,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;

      if ((error as { code?: string }).code === "P2002") {
        throw new AppError("CONFLICT", 409, "房间状态已变化，请刷新后重试");
      }

      if (!isRetryableWriteConflict(error) || attempt > 0) {
        throw error;
      }
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AppError("CONFLICT", 409, "房间状态已变化，请刷新后重试");
}
