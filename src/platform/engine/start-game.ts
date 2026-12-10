import { randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { normalizeRoomCode } from "@/platform/rooms/codes";
import { ROOM_STATUS, type RoomStatusValue } from "@/platform/rooms/constants";
import { roomHub } from "@/platform/realtime/room-hub";
import { assertGameStartable } from "./archived";
import { parseGameConfig, requireGameDefinition } from "./definitions";
import {
  createRoomGameInTransaction,
  roomWithMembersInclude,
  type RoomWithMembers,
} from "./room-game";
import type { StartGameResult } from "./types";

interface StartSnapshot {
  code: string;
  gameId: string | null;
  status: RoomStatusValue;
  version: number;
}

function resolveExistingStart(room: StartSnapshot): StartGameResult | null {
  if (room.status === ROOM_STATUS.CLOSED) {
    throw new AppError("ROOM_CLOSED", 409, "房间已关闭");
  }
  if (room.status === ROOM_STATUS.FINISHED) {
    throw new AppError("ROOM_FINISHED", 409, "房间已结束，不能重新开始");
  }
  if (room.gameId && room.status === ROOM_STATUS.IN_GAME) {
    // 同一房间的重复开局请求幂等返回已有对局。
    return {
      gameId: room.gameId,
      started: false,
      roomCode: room.code,
      roomVersion: room.version,
    };
  }
  if (room.status === ROOM_STATUS.IN_GAME) {
    throw new AppError("CONFLICT", 409, "房间状态异常，请刷新后重试");
  }
  if (room.gameId) {
    throw new AppError("CONFLICT", 409, "房间已关联对局，不能重新开始");
  }
  return null;
}

function assertStartable(room: RoomWithMembers, min: number, max: number): void {
  if (room.status !== ROOM_STATUS.LOBBY) {
    throw new AppError("ROOM_CLOSED", 409, "房间当前不能开始游戏");
  }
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

export async function startRoomGame(input: {
  roomCode: string;
  hostUserId: string;
  gameType: string;
  config?: unknown;
  now?: number;
}): Promise<StartGameResult> {
  const code = normalizeRoomCode(input.roomCode);
  const now = input.now ?? Date.now();
  const definition = requireGameDefinition(input.gameType);
  const meta = definition.meta;
  assertGameStartable(definition);

  if (!meta.modes.includes("quick")) {
    throw new AppError("VALIDATION_FAILED", 400, "该游戏不支持快速房间开局");
  }

  const initialRoom = await prisma.room.findUnique({
    where: { code },
    include: roomWithMembersInclude,
  });
  if (!initialRoom) throw new AppError("NOT_FOUND", 404, "房间不存在");
  if (initialRoom.hostId !== input.hostUserId) {
    throw new AppError("FORBIDDEN", 403, "只有房主可以开始游戏");
  }

  const existing = resolveExistingStart(initialRoom);
  if (existing) return existing;

  assertStartable(initialRoom, meta.players.min, meta.players.max);

  const config = parseGameConfig(definition, input.config);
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
          throw new AppError("FORBIDDEN", 403, "只有房主可以开始游戏");
        }

        const current = resolveExistingStart(room);
        if (current) {
          return { ...current, created: false };
        }

        assertStartable(room, meta.players.min, meta.players.max);

        const created = await createRoomGameInTransaction(tx, {
          room,
          definition,
          gameType: input.gameType,
          config,
          seed,
          now,
          createdById: input.hostUserId,
          expectedStatus: ROOM_STATUS.LOBBY,
          expectedGameId: null,
        });

        return {
          gameId: created.gameId,
          started: true,
          roomCode: room.code,
          roomVersion: created.roomVersion,
          created: true,
        };
      });

      if (result.created) {
        roomHub.publish(code, {
          type: "room.updated",
          data: {
            code,
            version: result.roomVersion,
            status: ROOM_STATUS.IN_GAME,
            hostId: input.hostUserId,
          },
        });
      }

      return {
        gameId: result.gameId,
        started: result.started,
        roomCode: result.roomCode,
        roomVersion: result.roomVersion,
      };
    } catch (error) {
      if (error instanceof AppError) {
        // 并发请求已经完成开局时，返回同一对局。
        if (error.code === "CONFLICT") {
          const room = await prisma.room.findUnique({
            where: { code },
            select: { code: true, gameId: true, status: true, version: true },
          });
          if (room) {
            const current = resolveExistingStart(room);
            if (current) return current;
          }
        }
        throw error;
      }

      if ((error as { code?: string }).code === "P2002") {
        const room = await prisma.room.findUnique({
          where: { code },
          select: { code: true, gameId: true, status: true, version: true },
        });
        if (room) {
          const current = resolveExistingStart(room);
          if (current) return current;
        }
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
