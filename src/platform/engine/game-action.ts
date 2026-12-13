import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { assertJsonSerializable } from "@/games/shared/json";
import {
  normalizeGameOutcome,
  parseGameState,
  readRuntimeStatus,
  requireGameDefinition,
} from "./definitions";
import { applySimultaneousAction } from "./game-simultaneous";
import type { ApplyActionInput, GameActionResult } from "./types";

function isRetryableWriteConflict(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const code = (error as { code?: string }).code;
  if (code === "P2034" || code === "P2028") return true;
  const message = error instanceof Error ? error.message : "";
  return /SQLITE_BUSY|database is locked|write conflict/i.test(message);
}

function idempotentResult(
  gameId: string,
  game: { status: "ACTIVE" | "FINISHED"; revision: number },
): GameActionResult {
  return {
    gameId,
    revision: game.revision,
    status: game.status,
    finished: game.status === "FINISHED",
    idempotent: true,
  };
}

async function applySequentialAction(
  gameId: string,
  input: ApplyActionInput,
  now = Date.now(),
): Promise<GameActionResult> {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const game = await tx.game.findUnique({
          where: { id: gameId },
          include: { players: true },
        });
        if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

        const actor = game.players.find(
          (player) => player.userId === input.actorId,
        );
        if (!actor) {
          throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
        }

        const duplicate = await tx.gameAction.findUnique({
          where: {
            gameId_actionId: { gameId, actionId: input.actionId },
          },
          select: { revisionAfter: true, actorId: true, type: true },
        });
        if (duplicate) {
          if (
            duplicate.actorId !== input.actorId ||
            duplicate.type !== input.type
          ) {
            throw new AppError("CONFLICT", 409, "actionId 已被其他行动使用");
          }
          return {
            ...idempotentResult(gameId, game),
            roomEvent: null,
          };
        }

        if (game.status === "FINISHED") {
          throw new AppError("GAME_FINISHED", 409, "对局已结束");
        }

        const definition = requireGameDefinition(game.gameType);
        if (!definition.act) {
          throw new AppError("INVALID_ACTION", 422, "该游戏不支持实时动作");
        }

        const state = parseGameState(definition, game.state, game.schemaVersion);
        const actionResult = definition.act(
          state,
          {
            actionId: input.actionId,
            type: input.type,
            payload: input.payload,
          },
          {
            now,
            actor: { userId: input.actorId, seat: actor.seat },
          },
        );

        if (!actionResult.ok) {
          throw new AppError(
            "INVALID_ACTION",
            422,
            actionResult.error.message,
            {
              ruleCode: actionResult.error.code,
              ...(actionResult.error.details === undefined
                ? {}
                : { details: actionResult.error.details }),
            },
          );
        }

        const change = actionResult.value;
        assertJsonSerializable(change.state);
        if (change.events !== undefined) {
          assertJsonSerializable(change.events);
        }
        if (change.outcome !== undefined) {
          assertJsonSerializable(change.outcome);
        }
        const runtime = readRuntimeStatus(definition, change.state);
        const finished = Boolean(change.outcome) || runtime.finished;
        const nextRevision = game.revision + 1;

        const lastAction = await tx.gameAction.findFirst({
          where: { gameId },
          orderBy: { seq: "desc" },
          select: { seq: true },
        });
        const seq = (lastAction?.seq ?? 0) + 1;

        // revision 条件更新是乐观并发保护；SQLite 写锁 + 唯一约束兜底。
        const updated = await tx.game.updateMany({
          where: {
            id: gameId,
            revision: game.revision,
            status: "ACTIVE",
          },
          data: {
            state: change.state as Prisma.InputJsonValue,
            schemaVersion: definition.stateVersion,
            revision: nextRevision,
            status: finished ? "FINISHED" : "ACTIVE",
            phase: runtime.phase,
            deadlineAt: runtime.deadlineAt
              ? new Date(runtime.deadlineAt)
              : null,
            outcome: change.outcome
              ? (normalizeGameOutcome(
                  change.outcome,
                ) as unknown as Prisma.InputJsonValue)
              : undefined,
            finishedAt: finished ? new Date(now) : undefined,
          },
        });

        if (updated.count !== 1) {
          throw new AppError("CONFLICT", 409, "对局状态已变化，请重试");
        }

        let roomEvent: { code: string; version: number } | null = null;
        if (finished) {
          const room = await tx.room.findUnique({
            where: { gameId },
            select: { id: true, code: true, status: true, version: true },
          });
          if (room && room.status === ROOM_STATUS.IN_GAME) {
            const roomUpdate = await tx.room.updateMany({
              where: { id: room.id, status: ROOM_STATUS.IN_GAME },
              data: {
                status: ROOM_STATUS.FINISHED,
                version: { increment: 1 },
              },
            });
            if (roomUpdate.count === 1) {
              roomEvent = { code: room.code, version: room.version + 1 };
            }
          }
        }

        await tx.gameAction.create({
          data: {
            gameId,
            actionId: input.actionId,
            seq,
            actorId: input.actorId,
            type: input.type,
            payload: input.payload as Prisma.InputJsonValue,
            revisionAfter: nextRevision,
          },
        });

        return {
          gameId,
          revision: nextRevision,
          status: finished ? ("FINISHED" as const) : ("ACTIVE" as const),
          finished,
          idempotent: false,
          roomEvent,
        };
      });

      if (!result.idempotent) {
        gameHub.publish(gameId, {
          type: "game.updated",
          data: {
            gameId,
            revision: result.revision,
            status: result.status,
          },
        });
      }
      if (result.roomEvent) {
        roomHub.publish(result.roomEvent.code, {
          type: "room.updated",
          data: {
            code: result.roomEvent.code,
            version: result.roomEvent.version,
            status: ROOM_STATUS.FINISHED,
          },
        });
      }

      return {
        gameId: result.gameId,
        revision: result.revision,
        status: result.status,
        finished: result.finished,
        idempotent: result.idempotent,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;

      if ((error as { code?: string }).code === "P2002") {
        const duplicate = await prisma.gameAction.findUnique({
          where: {
            gameId_actionId: { gameId, actionId: input.actionId },
          },
          select: { revisionAfter: true, actorId: true, type: true },
        });
        if (
          duplicate &&
          duplicate.actorId === input.actorId &&
          duplicate.type === input.type
        ) {
          const game = await prisma.game.findUnique({ where: { id: gameId } });
          if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
          return idempotentResult(gameId, game);
        }
        throw new AppError("CONFLICT", 409, "行动冲突，请重试");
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
    : new AppError("CONFLICT", 409, "行动冲突，请重试");
}

export async function applyGameAction(
  gameId: string,
  input: ApplyActionInput,
  now = Date.now(),
): Promise<GameActionResult> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { gameType: true },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
  const definition = requireGameDefinition(game.gameType);
  if (definition.meta.turnMode === "simultaneous") {
    return applySimultaneousAction(gameId, input, now);
  }
  return applySequentialAction(gameId, input, now);
}
