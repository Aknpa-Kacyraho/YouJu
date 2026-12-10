import type { Prisma } from "@/generated/prisma/client";
import type {
  GameEndReason,
  GameEndResult,
  GameOutcome,
} from "@/games/contract";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import {
  ROOM_STATUS,
  type RoomStatusValue,
} from "@/platform/rooms/constants";
import { requireGameDefinition } from "./definitions";
import { isPracticeBot } from "./bots";

export interface EndGameInput {
  gameId: string;
  result: Exclude<GameEndResult, "COMPLETED">;
  endReason: GameEndReason;
  reason: string;
  winnerSeats?: readonly number[];
  /**
   * 可选的乐观并发校验。清理任务使用扫描到的 revision，避免在“检查离线”
   * 与“写入结束”之间玩家刚好行动/重连时覆盖新状态。
   */
  expectedRevision?: number;
}

export interface EndGameResult {
  gameId: string;
  revision: number;
  status: "ACTIVE" | "FINISHED";
  idempotent: boolean;
  roomCode: string | null;
  roomStatus: RoomStatusValue | null;
  roomVersion: number | null;
}

interface EndGameTransactionResult extends EndGameResult {
  roomEvent: {
    code: string;
    version: number;
    status: RoomStatusValue;
  } | null;
}

function idempotent(
  game: {
    id: string;
    revision: number;
    status: "ACTIVE" | "FINISHED";
  },
  room: { code: string; status: RoomStatusValue; version: number } | null,
): EndGameTransactionResult {
  return {
    gameId: game.id,
    revision: game.revision,
    status: game.status,
    idempotent: true,
    roomCode: room?.code ?? null,
    roomStatus: room?.status ?? null,
    roomVersion: room?.version ?? null,
    roomEvent: null,
  };
}

/**
 * 统一结束一局：Game 必须进入 FINISHED；Room 在取消时关闭，在正常/认输结束时
 * 进入 FINISHED 以便再来一局。调用方负责判断谁有权结束。
 */
export async function endGame(input: EndGameInput): Promise<EndGameResult> {
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const game = await tx.game.findUnique({
      where: { id: input.gameId },
      include: {
        room: {
          select: { id: true, code: true, status: true, version: true },
        },
      },
    });
    if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

    if (game.status === "FINISHED") {
      return idempotent(game, game.room);
    }

    const outcome: GameOutcome = {
      winnerSeats: input.winnerSeats ?? [],
      reason: input.reason,
      summary: {
        endReason: input.endReason,
        result: input.result,
      },
      endReason: input.endReason,
      result: input.result,
    };
    const nextRevision = game.revision + 1;

    const updated = await tx.game.updateMany({
      where: {
        id: game.id,
        status: "ACTIVE",
        ...(input.expectedRevision !== undefined
          ? { revision: input.expectedRevision }
          : {}),
      },
      data: {
        status: "FINISHED",
        outcome: outcome as unknown as Prisma.InputJsonValue,
        finishedAt: now,
        deadlineAt: null,
        phase: "finished",
        revision: nextRevision,
      },
    });

    if (updated.count !== 1) {
      const current = await tx.game.findUnique({
        where: { id: game.id },
        include: {
          room: {
            select: { id: true, code: true, status: true, version: true },
          },
        },
      });
      if (!current) throw new AppError("NOT_FOUND", 404, "对局不存在");
      if (current.status === "FINISHED") return idempotent(current, current.room);
      throw new AppError("CONFLICT", 409, "对局状态已变化，请刷新后重试");
    }

    let roomEvent: EndGameTransactionResult["roomEvent"] = null;
    if (game.room && game.room.status === ROOM_STATUS.IN_GAME) {
      const nextRoomStatus =
        input.result === "CANCELLED"
          ? ROOM_STATUS.CLOSED
          : ROOM_STATUS.FINISHED;
      const roomUpdate = await tx.room.updateMany({
        where: { id: game.room.id, status: ROOM_STATUS.IN_GAME },
        data: {
          status: nextRoomStatus,
          version: { increment: 1 },
          ...(nextRoomStatus === ROOM_STATUS.CLOSED
            ? { closedAt: now }
            : {}),
        },
      });
      if (roomUpdate.count === 1) {
        roomEvent = {
          code: game.room.code,
          version: game.room.version + 1,
          status: nextRoomStatus,
        };
      }
    }

    return {
      gameId: game.id,
      revision: nextRevision,
      status: "FINISHED" as const,
      idempotent: false,
      roomCode: game.room?.code ?? null,
      roomStatus: roomEvent?.status ?? game.room?.status ?? null,
      roomVersion: roomEvent?.version ?? game.room?.version ?? null,
      roomEvent,
    } satisfies EndGameTransactionResult;
  });

  if (!result.idempotent) {
    gameHub.publish(result.gameId, {
      type: "game.updated",
      data: {
        gameId: result.gameId,
        revision: result.revision,
        status: "FINISHED",
      },
    });
  }

  if (result.roomEvent) {
    if (result.roomEvent.status === ROOM_STATUS.CLOSED) {
      roomHub.publish(result.roomEvent.code, {
        type: "room.closed",
        data: {
          code: result.roomEvent.code,
          version: result.roomEvent.version,
          status: ROOM_STATUS.CLOSED,
        },
      });
      roomHub.disconnectRoom(result.roomEvent.code);
    } else {
      roomHub.publish(result.roomEvent.code, {
        type: "room.updated",
        data: {
          code: result.roomEvent.code,
          version: result.roomEvent.version,
          status: ROOM_STATUS.FINISHED,
        },
      });
    }
  }

  return {
    gameId: result.gameId,
    revision: result.revision,
    status: result.status,
    idempotent: result.idempotent,
    roomCode: result.roomCode,
    roomStatus: result.roomStatus,
    roomVersion: result.roomVersion,
  };
}

/**
 * 玩家主动认输/放弃。2p 竞技局判对手获胜；合作局与多人局取消。
 */
export async function forfeitGame(
  gameId: string,
  userId: string,
): Promise<EndGameResult> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      players: { select: { userId: true, seat: true } },
      room: { select: { code: true, status: true, version: true } },
    },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

  if (game.mode === "PERSISTENT") {
    throw new AppError(
      "CONFLICT",
      409,
      "长期游戏不能由玩家结束，只能由管理员处理",
    );
  }

  const player = game.players.find((entry) => entry.userId === userId);
  if (!player) throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  if (game.status === "FINISHED") {
    return {
      gameId,
      revision: game.revision,
      status: "FINISHED",
      idempotent: true,
      roomCode: game.room?.code ?? null,
      roomStatus: game.room?.status ?? null,
      roomVersion: game.room?.version ?? null,
    };
  }

  const definition = requireGameDefinition(game.gameType);
  if (definition.meta.lifecycle === "daily") {
    throw new AppError(
      "CONFLICT",
      409,
      "长线剧情不能由玩家结束，只能由管理员处理",
    );
  }
  if (game.players.some((entry) => isPracticeBot(entry.userId))) {
    return endGame({
      gameId,
      result: "CANCELLED",
      endReason: "PLAYER_LEFT",
      reason: "练习局已结束",
    });
  }
  if (
    definition.meta.departurePolicy === "forfeit-opponent" &&
    game.players.length === 2
  ) {
    const opponent = game.players.find((entry) => entry.userId !== userId);
    if (opponent) {
      return endGame({
        gameId,
        result: "FORFEIT",
        endReason: "PLAYER_FORFEIT",
        winnerSeats: [opponent.seat],
        reason: "对手认输，本局结束",
      });
    }
  }

  return endGame({
    gameId,
    result: "CANCELLED",
    endReason: "PLAYER_LEFT",
    reason: "有玩家退出，本局取消",
  });
}
