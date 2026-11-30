import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { assertJsonSerializable } from "@/games/shared/json";
import type { JsonValue } from "@/games/shared/json";
import { getPersistentGameDefinition } from "@/games/persistent-registry";
import type { PersistentGameDefinition } from "@/games/persistent-contract";
import { gameHub } from "@/platform/realtime/game-hub";
import {
  assertSubmissionWindow,
  getCurrentDay,
  getCurrentDayInTransaction,
} from "./day-service";

export interface SubmitPersistentInput {
  gameId: string;
  userId: string;
  dayNumber: number;
  requestId: string;
  expectedRevision: number;
  payload: unknown;
  now?: number;
}

export interface SubmitPersistentResult {
  submissionId: string;
  revisionId: string;
  revision: number;
  submittedAt: Date;
}

export interface OwnSubmissionHistory {
  dayNumber: number;
  submissionId: string | null;
  revisions: Array<{
    revisionId: string;
    revision: number;
    requestId: string;
    payload: JsonValue;
    submittedAt: Date;
    invalidatedAt: Date | null;
    active: boolean;
  }>;
  nextCursor: string | null;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

function parsePayload(
  definition: PersistentGameDefinition<unknown, unknown, unknown>,
  payload: unknown,
): unknown {
  const result = definition.submissionSchema.safeParse(payload);
  if (!result.success) {
    throw new AppError("VALIDATION_FAILED", 400, "提交内容不合法", {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String),
        message: issue.message,
      })),
    });
  }
  try {
    assertJsonSerializable(result.data);
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "提交内容不可序列化");
  }
  return result.data;
}

function validateSubmission(
  definition: PersistentGameDefinition<unknown, unknown, unknown>,
  state: unknown,
  payload: unknown,
  ctx: {
    dayNumber: number;
    opensAt: number | null;
    closesAt: number | null;
    now: number;
  },
): void {
  if (!definition.validateSubmission) return;
  const result = definition.validateSubmission(state, payload, ctx);
  if (!result.ok) {
    throw new AppError(
      "VALIDATION_FAILED",
      422,
      "提交内容不合法",
      { ruleCode: result.error.code },
    );
  }
}

async function requireGameAndPlayer(
  db: Prisma.TransactionClient,
  gameId: string,
  userId: string,
) {
  const game = await db.game.findUnique({
    where: { id: gameId },
    select: { id: true, gameType: true, mode: true, status: true, state: true },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }
  const player = await db.gamePlayer.findUnique({
    where: { gameId_userId: { gameId, userId } },
    select: { id: true, seat: true },
  });
  if (!player) {
    // 玩家侧私有接口统一 404，避免游戏 ID 枚举。
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在或你不是参与者");
  }
  return { game, player };
}

function getDefinition(gameType: string) {
  try {
    return getPersistentGameDefinition(gameType);
  } catch {
    throw new AppError("NOT_FOUND", 404, "长期游戏类型不存在");
  }
}

export async function submitPersistent(
  input: SubmitPersistentInput,
): Promise<SubmitPersistentResult> {
  if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0) {
    throw new AppError("VALIDATION_FAILED", 400, "expectedRevision 不合法");
  }
  if (!input.requestId.trim()) {
    throw new AppError("VALIDATION_FAILED", 400, "requestId 不能为空");
  }
  const now = input.now ?? Date.now();

  try {
    const result = await prisma.$transaction(async (tx) => {
      const { game, player } = await requireGameAndPlayer(
        tx,
        input.gameId,
        input.userId,
      );
      const day = await tx.gameDay.findUnique({
        where: {
          gameId_dayNumber: {
            gameId: input.gameId,
            dayNumber: input.dayNumber,
          },
        },
        select: {
          id: true,
          gameId: true,
          dayNumber: true,
          status: true,
          opensAt: true,
          closesAt: true,
          pausedFrom: true,
          pausedAt: true,
          pausedRemainingMs: true,
          pausedById: true,
          voidedAt: true,
        },
      });
      if (!day || day.voidedAt) {
        throw new AppError("NOT_FOUND", 404, "GameDay 不存在");
      }

      const submission = await tx.submission.findUnique({
        where: {
          dayId_gamePlayerId: {
            dayId: day.id,
            gamePlayerId: player.id,
          },
        },
        include: {
          revisions: {
            orderBy: { revision: "asc" },
          },
        },
      });
      const existingRequest = submission?.revisions.find(
        (revision) => revision.requestId === input.requestId,
      );
      if (existingRequest) {
        if (
          stableStringify(existingRequest.payload) !==
          stableStringify(input.payload)
        ) {
          throw new AppError(
            "IDEMPOTENCY_CONFLICT",
            409,
            "requestId 已用于不同提交内容",
          );
        }
        return {
          submissionId: submission!.id,
          revisionId: existingRequest.id,
          revision: existingRequest.revision,
          submittedAt: existingRequest.submittedAt,
          created: false,
        };
      }

      if (game.status === "FINISHED") {
        throw new AppError("GAME_FINISHED", 409, "游戏已结束");
      }

      const current = await getCurrentDayInTransaction(tx, input.gameId);
      if (current.id !== day.id) {
        throw new AppError("DAY_NOT_CURRENT", 409, "不是当前 GameDay");
      }
      assertSubmissionWindow(
        {
          status: day.status,
          opensAt: day.opensAt,
          closesAt: day.closesAt,
        },
        now,
      );

      const activeRevision =
        submission?.revisions.find((revision) => revision.invalidatedAt === null) ??
        null;
      const currentRevision = activeRevision?.revision ?? 0;
      if (input.expectedRevision !== currentRevision) {
        throw new AppError(
          "SUBMISSION_CONFLICT",
          409,
          "提交版本已变化，请刷新后重试",
        );
      }

      const definition = getDefinition(game.gameType) as PersistentGameDefinition<
        unknown,
        unknown,
        unknown
      >;
      const payload = parsePayload(definition, input.payload);
      const state = definition.parseState(game.state);
      validateSubmission(definition, state, payload, {
        dayNumber: day.dayNumber,
        opensAt: day.opensAt?.getTime() ?? null,
        closesAt: day.closesAt?.getTime() ?? null,
        now,
      });

      const logical =
        submission ??
        (await tx.submission.create({
          data: {
            gameId: input.gameId,
            dayId: day.id,
            gamePlayerId: player.id,
          },
        }));

      if (activeRevision) {
        const invalidated = await tx.submissionRevision.updateMany({
          where: {
            id: activeRevision.id,
            invalidatedAt: null,
          },
          data: { invalidatedAt: new Date(now) },
        });
        if (invalidated.count !== 1) {
          throw new AppError(
            "SUBMISSION_CONFLICT",
            409,
            "提交版本已变化，请刷新后重试",
          );
        }
      }

      const revision = await tx.submissionRevision.create({
        data: {
          submissionId: logical.id,
          revision: currentRevision + 1,
          requestId: input.requestId,
          payload: payload as Prisma.InputJsonValue,
        },
      });

      return {
        submissionId: logical.id,
        revisionId: revision.id,
        revision: revision.revision,
        submittedAt: revision.submittedAt,
        created: true,
      };
    });

    if (result.created) {
      const day = await prisma.gameDay.findUnique({
        where: {
          gameId_dayNumber: {
            gameId: input.gameId,
            dayNumber: input.dayNumber,
          },
        },
        select: { id: true },
      });
      if (day) {
        const [submittedCount, participantCount] = await Promise.all([
          prisma.submission.count({
            where: {
              dayId: day.id,
              revisions: { some: { invalidatedAt: null } },
            },
          }),
          prisma.gamePlayer.count({ where: { gameId: input.gameId } }),
        ]);
        gameHub.publish(input.gameId, {
          type: "submission.progress",
          data: {
            gameId: input.gameId,
            dayNumber: input.dayNumber,
            submittedCount,
            participantCount,
          },
        });
      }
    }

    return {
      submissionId: result.submissionId,
      revisionId: result.revisionId,
      revision: result.revision,
      submittedAt: result.submittedAt,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    if ((error as { code?: string }).code === "P2002") {
      // 并发同 requestId 或有效 revision 冲突：尝试返回已存在的结果。
      const submission = await prisma.submission.findUnique({
        where: {
          dayId_gamePlayerId: {
            dayId: (
              await prisma.gameDay.findUniqueOrThrow({
                where: {
                  gameId_dayNumber: {
                    gameId: input.gameId,
                    dayNumber: input.dayNumber,
                  },
                },
                select: { id: true },
              })
            ).id,
            gamePlayerId: (
              await prisma.gamePlayer.findUniqueOrThrow({
                where: {
                  gameId_userId: {
                    gameId: input.gameId,
                    userId: input.userId,
                  },
                },
                select: { id: true },
              })
            ).id,
          },
        },
        include: { revisions: true },
      });
      const existing = submission?.revisions.find(
        (revision) => revision.requestId === input.requestId,
      );
      if (existing) {
        if (
          stableStringify(existing.payload) !==
          stableStringify(input.payload)
        ) {
          throw new AppError(
            "IDEMPOTENCY_CONFLICT",
            409,
            "requestId 已用于不同提交内容",
          );
        }
        return {
          submissionId: submission!.id,
          revisionId: existing.id,
          revision: existing.revision,
          submittedAt: existing.submittedAt,
        };
      }
      throw new AppError(
        "SUBMISSION_CONFLICT",
        409,
        "提交版本已变化，请刷新后重试",
      );
    }
    throw error;
  }
}

export async function getOwnSubmissionHistory(input: {
  gameId: string;
  userId: string;
  dayNumber?: number;
  cursor?: string;
  limit?: number;
}): Promise<OwnSubmissionHistory> {
  const game = await prisma.game.findUnique({
    where: { id: input.gameId },
    select: { id: true, mode: true },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }
  const player = await prisma.gamePlayer.findUnique({
    where: {
      gameId_userId: {
        gameId: input.gameId,
        userId: input.userId,
      },
    },
    select: { id: true },
  });
  if (!player) {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在或你不是参与者");
  }

  const currentDay =
    input.dayNumber === undefined
      ? await getCurrentDay(input.gameId)
      : null;
  const dayNumber = input.dayNumber ?? currentDay!.dayNumber;
  const day = await prisma.gameDay.findUnique({
    where: {
      gameId_dayNumber: {
        gameId: input.gameId,
        dayNumber,
      },
    },
    select: { id: true },
  });
  if (!day) throw new AppError("NOT_FOUND", 404, "GameDay 不存在");

  const submission = await prisma.submission.findUnique({
    where: {
      dayId_gamePlayerId: {
        dayId: day.id,
        gamePlayerId: player.id,
      },
    },
    select: { id: true },
  });
  if (!submission) {
    return {
      dayNumber,
      submissionId: null,
      revisions: [],
      nextCursor: null,
    };
  }

  const limit = Math.min(Math.max(input.limit ?? 20, 1), 50);
  let revisions;
  try {
    revisions = await prisma.submissionRevision.findMany({
      where: { submissionId: submission.id },
      orderBy: { revision: "asc" },
      take: limit + 1,
      ...(input.cursor
        ? { cursor: { id: input.cursor }, skip: 1 }
        : {}),
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2025") {
      throw new AppError("VALIDATION_FAILED", 400, "cursor 不合法");
    }
    throw error;
  }

  const page = revisions.slice(0, limit);
  return {
    dayNumber,
    submissionId: submission.id,
    revisions: page.map((revision) => ({
      revisionId: revision.id,
      revision: revision.revision,
      requestId: revision.requestId,
      payload: revision.payload as JsonValue,
      submittedAt: revision.submittedAt,
      invalidatedAt: revision.invalidatedAt,
      active: revision.invalidatedAt === null,
    })),
    nextCursor:
      revisions.length > limit
        ? (page[page.length - 1]?.id ?? null)
        : null,
  };
}
