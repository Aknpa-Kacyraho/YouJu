import type { Prisma } from "@/generated/prisma/client";
import type { JsonObject } from "@/games/shared/json";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { assertJsonSerializable } from "@/games/shared/json";
import { isPracticeBot } from "./bots";
import {
  normalizeGameOutcome,
  parseGameState,
  readRuntimeStatus,
  requireGameDefinition,
} from "./definitions";
import type { ApplyActionInput, GameActionResult } from "./types";

function isRetryableWriteConflict(error: unknown): boolean {
  if (error instanceof AppError) return false;
  const code = (error as { code?: string }).code;
  if (code === "P2034" || code === "P2028") return true;
  const message = error instanceof Error ? error.message : "";
  return /SQLITE_BUSY|database is locked|write conflict/i.test(message);
}

async function pendingSeats(
  tx: Prisma.TransactionClient,
  gameId: string,
  round: number,
): Promise<number[]> {
  const rows = await tx.gameActionSubmission.findMany({
    where: { gameId, round },
    select: { seat: true },
    orderBy: { seat: "asc" },
  });
  return rows.map((row) => row.seat);
}

export async function applySimultaneousAction(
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

        const duplicate = await tx.gameActionSubmission.findUnique({
          where: { gameId_actionId: { gameId, actionId: input.actionId } },
          select: { actorId: true, type: true },
        });
        if (duplicate) {
          if (
            duplicate.actorId !== input.actorId ||
            duplicate.type !== input.type
          ) {
            throw new AppError("CONFLICT", 409, "actionId 已被其他行动使用");
          }
          const current = await tx.game.findUnique({
            where: { id: gameId },
            select: { revision: true, status: true },
          });
          if (!current) throw new AppError("NOT_FOUND", 404, "对局不存在");
          const seats = await pendingSeats(tx, gameId, current.revision);
          const humanCount = game.players.filter(
            (player) => !isPracticeBot(player.userId),
          ).length;
          return {
            kind: "ok" as const,
            gameId,
            revision: current.revision,
            status: current.status,
            finished: current.status === "FINISHED",
            idempotent: true,
            // 重复提交只可能发生在结算之前：仍要等未提交的真人座位。
            pending: seats.length < humanCount,
            submittedSeats: seats,
            roomEvent: null,
          };
        }

        // 本轮已结算时提交记录会转入 gameAction 审计表。旧 actionId 不能再
        // 进入新轮，否则结算写审计时会撞 (gameId, actionId) 唯一约束，
        // 整个结算事务回滚，对局会永久卡住。这里把命中历史行动的请求按
        // 幂等处理，返回当前最新状态而不是重复写入。
        const archived = await tx.gameAction.findUnique({
          where: { gameId_actionId: { gameId, actionId: input.actionId } },
          select: { actorId: true, type: true },
        });
        if (archived) {
          if (
            archived.actorId !== input.actorId ||
            archived.type !== input.type
          ) {
            throw new AppError("CONFLICT", 409, "actionId 已被其他行动使用");
          }
          const current = await tx.game.findUnique({
            where: { id: gameId },
            select: { revision: true, status: true },
          });
          if (!current) throw new AppError("NOT_FOUND", 404, "对局不存在");
          const seats = await pendingSeats(tx, gameId, current.revision);
          const humanCount = game.players.filter(
            (player) => !isPracticeBot(player.userId),
          ).length;
          return {
            kind: "ok" as const,
            gameId,
            revision: current.revision,
            status: current.status,
            finished: current.status === "FINISHED",
            idempotent: true,
            pending: seats.length < humanCount,
            submittedSeats: seats,
            roomEvent: null,
          };
        }

        if (game.status === "FINISHED") {
          throw new AppError("GAME_FINISHED", 409, "对局已结束");
        }

        const definition = requireGameDefinition(game.gameType);
        if (!definition.resolveRound) {
          throw new AppError("INVALID_ACTION", 422, "该游戏不支持同时行动");
        }

        const round = game.revision;
        const existing = await tx.gameActionSubmission.findUnique({
          where: {
            gameId_round_seat: { gameId, round, seat: actor.seat },
          },
        });
        if (existing) {
          throw new AppError("CONFLICT", 409, "本轮已提交，不能重复提交");
        }

        const state = parseGameState(
          definition,
          game.state,
          game.schemaVersion,
        );
        const validation = definition.validateAction?.(
          state,
          { actionId: input.actionId, type: input.type, payload: input.payload },
          { now, actor: { userId: input.actorId, seat: actor.seat } },
        );
        if (validation) {
          throw new AppError(
            "INVALID_ACTION",
            422,
            validation.message,
            {
              ruleCode: validation.code,
              ...(validation.details === undefined
                ? {}
                : { details: validation.details }),
            },
          );
        }

        await tx.gameActionSubmission.create({
          data: {
            gameId,
            round,
            seat: actor.seat,
            actionId: input.actionId,
            actorId: input.actorId,
            type: input.type,
            payload: input.payload as Prisma.InputJsonValue,
          },
        });

        const seats = await pendingSeats(tx, gameId, round);
        const pendingSet = new Set(seats);
        const missing = game.players.filter(
          (player) => !pendingSet.has(player.seat),
        );
        const botSeats = missing.filter((player) =>
          isPracticeBot(player.userId),
        );
        const botAction = definition.botAction;
        if (
          missing.length > 0 &&
          (botSeats.length !== missing.length || !botAction)
        ) {
          return {
            kind: "ok" as const,
            gameId,
            revision: game.revision,
            status: game.status,
            finished: false,
            idempotent: false,
            pending: true,
            submittedSeats: seats,
            roomEvent: null,
          };
        }

        const submissions = await tx.gameActionSubmission.findMany({
          where: { gameId, round },
          orderBy: { seat: "asc" },
        });

        const botActions = botAction
          ? botSeats.map((player) => {
              const action = botAction(state, player.seat, { now });
              assertJsonSerializable(action.payload);
              return {
                seat: player.seat,
                actorId: player.userId,
                action,
              };
            })
          : [];
        const roundActions = [
          ...submissions.map((submission) => ({
            seat: submission.seat,
            action: {
              actionId: submission.actionId,
              type: submission.type,
              payload: submission.payload as JsonObject,
            },
          })),
          ...botActions.map((entry) => ({
            seat: entry.seat,
            action: entry.action,
          })),
        ];
        const actionResult = definition.resolveRound(
          state,
          roundActions,
          { now },
        );

        if (!actionResult.ok) {
          // 结算失败时清空本轮提交：否则非法行动会永久占住
          // (gameId, round, seat)，玩家无法用新 actionId 覆盖。
          await tx.gameActionSubmission.deleteMany({
            where: { gameId, round },
          });
          return {
            kind: "rule-error" as const,
            error: actionResult.error,
            revision: game.revision,
            status: game.status,
          };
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

        await tx.gameActionSubmission.deleteMany({
          where: { gameId, round },
        });

        const lastAction = await tx.gameAction.findFirst({
          where: { gameId },
          orderBy: { seq: "desc" },
          select: { seq: true },
        });
        let seq = lastAction?.seq ?? 0;
        const auditActions = [
          ...submissions.map((submission) => ({
            actionId: submission.actionId,
            actorId: submission.actorId,
            type: submission.type,
            payload: submission.payload as Prisma.InputJsonValue,
            seat: submission.seat,
          })),
          ...botActions.map((entry) => ({
            actionId: entry.action.actionId,
            actorId: entry.actorId,
            type: entry.action.type,
            payload: entry.action.payload as Prisma.InputJsonValue,
            seat: entry.seat,
          })),
        ].sort((left, right) => left.seat - right.seat);
        for (const action of auditActions) {
          seq += 1;
          await tx.gameAction.create({
            data: {
              gameId,
              actionId: action.actionId,
              seq,
              actorId: action.actorId,
              type: action.type,
              payload: action.payload,
              revisionAfter: nextRevision,
            },
          });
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

        return {
          kind: "ok" as const,
          gameId,
          revision: nextRevision,
          status: finished ? ("FINISHED" as const) : ("ACTIVE" as const),
          finished,
          idempotent: false,
          pending: false,
          submittedSeats: [],
          roomEvent,
        };
      });

      if (result.kind === "rule-error") {
        // revision 未变，但提交表已清空；通知客户端刷新本轮提交状态。
        gameHub.publish(gameId, {
          type: "game.updated",
          data: {
            gameId,
            revision: result.revision,
            status: result.status,
          },
        });
        throw new AppError(
          "INVALID_ACTION",
          422,
          result.error.message,
          {
            ruleCode: result.error.code,
            ...(result.error.details === undefined
              ? {}
              : { details: result.error.details }),
            resetRound: true,
          },
        );
      }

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
        pending: result.pending,
        submittedSeats: result.submittedSeats,
      };
    } catch (error) {
      if (error instanceof AppError) throw error;

      if ((error as { code?: string }).code === "P2002") {
        // 可能是结算写审计时撞到历史 actionId，也可能是并发重复提交。
        // 两种都把同一行动按幂等返回，避免玩家永久卡在冲突上。
        const game = await prisma.game.findUnique({
          where: { id: gameId },
          select: {
            revision: true,
            status: true,
            players: { select: { userId: true } },
          },
        });
        if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
        const submittedSeats = (
          await prisma.gameActionSubmission.findMany({
            where: { gameId, round: game.revision },
            select: { seat: true },
            orderBy: { seat: "asc" },
          })
        ).map((row) => row.seat);
        const humanCount = game.players.filter(
          (player) => !isPracticeBot(player.userId),
        ).length;

        const archived = await prisma.gameAction.findUnique({
          where: { gameId_actionId: { gameId, actionId: input.actionId } },
          select: { actorId: true, type: true },
        });
        if (
          archived &&
          archived.actorId === input.actorId &&
          archived.type === input.type
        ) {
          return {
            gameId,
            revision: game.revision,
            status: game.status,
            finished: game.status === "FINISHED",
            idempotent: true,
            pending: submittedSeats.length < humanCount,
            submittedSeats,
          };
        }

        const submission = await prisma.gameActionSubmission.findUnique({
          where: { gameId_actionId: { gameId, actionId: input.actionId } },
          select: { actorId: true, type: true },
        });
        if (
          submission &&
          submission.actorId === input.actorId &&
          submission.type === input.type
        ) {
          return {
            gameId,
            revision: game.revision,
            status: game.status,
            finished: game.status === "FINISHED",
            idempotent: true,
            pending: submittedSeats.length < humanCount,
            submittedSeats,
          };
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
