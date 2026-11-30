import { AppError } from "@/lib/errors";
import { assertJsonSerializable } from "@/games/shared/json";
import type { JsonObject, JsonValue } from "@/games/shared/json";
import type {
  GameOutcome,
  GameRuntimeStatus,
} from "@/games/contract";
import type {
  AnyPersistentGameDefinition,
  PersistentPlayerSnapshot,
  PersistentSubmissionSnapshot,
  SettleInput,
} from "@/games/persistent-contract";
import { prisma } from "@/platform/db/client";
import {
  readStoredCycleConfig,
  type StoredCycleConfig,
} from "../config";
import { getCurrentDay, type DayRecord } from "../day-service";
import { getFixedRulesDefinition } from "./rules-version";
import { buildPreviewHash } from "./preview-hash";

export interface SettlementSubmission extends PersistentSubmissionSnapshot<JsonValue> {
  requestId: string;
}

export interface SettlementGameSnapshot {
  id: string;
  gameType: string;
  status: "ACTIVE" | "FINISHED";
  state: unknown;
  revision: number;
  schemaVersion: number;
  config: unknown;
  outcome: unknown;
  deadlineAt: Date | null;
  phase: string | null;
}

export interface SettlementContext {
  game: SettlementGameSnapshot;
  day: DayRecord;
  definition: AnyPersistentGameDefinition;
  rulesVersion: number;
  cycle: StoredCycleConfig;
  players: PersistentPlayerSnapshot[];
  submissions: SettlementSubmission[];
  missingSeats: number[];
  settleInput: SettleInput<JsonValue>;
  parsedState: unknown;
  settlementNow: number;
  previewHash: string;
}

export interface ComputedSettlement {
  state: unknown;
  report: JsonObject;
  outcome: GameOutcome | null;
  runtime: GameRuntimeStatus;
  previewHash: string;
}

export type LoadSettlementContextInput =
  | {
      gameId: string;
      dayNumber: number;
      expectedStatus: "LOCKED";
    }
  | {
      gameId: string;
      dayNumber: number;
      expectedStatus: "SETTLING";
      expectedAttemptId: string;
    };

function sortPlayers(
  left: PersistentPlayerSnapshot,
  right: PersistentPlayerSnapshot,
): number {
  if (left.seat !== right.seat) return left.seat - right.seat;
  if (left.userId < right.userId) return -1;
  if (left.userId > right.userId) return 1;
  return 0;
}

function sortSubmissions(
  left: SettlementSubmission,
  right: SettlementSubmission,
): number {
  if (left.seat !== right.seat) return left.seat - right.seat;
  if (left.userId < right.userId) return -1;
  if (left.userId > right.userId) return 1;
  return 0;
}

export async function loadSettlementContext(
  input: LoadSettlementContextInput,
): Promise<SettlementContext> {
  const game = await prisma.game.findUnique({
    where: { id: input.gameId },
    select: {
      id: true,
      gameType: true,
      mode: true,
      status: true,
      state: true,
      revision: true,
      schemaVersion: true,
      config: true,
      outcome: true,
      deadlineAt: true,
      phase: true,
    },
  });
  if (!game || game.mode !== "PERSISTENT") {
    throw new AppError("NOT_FOUND", 404, "长期游戏不存在");
  }
  if (game.status === "FINISHED") {
    throw new AppError("GAME_FINISHED", 409, "游戏已结束");
  }

  const day = await getCurrentDay(input.gameId);
  if (day.dayNumber !== input.dayNumber) {
    throw new AppError("DAY_NOT_CURRENT", 409, "不是当前 GameDay");
  }
  if (day.status === "PAUSED") {
    throw new AppError("DAY_PAUSED", 409, "当前 Day 已暂停");
  }
  if (input.expectedStatus === "LOCKED") {
    if (day.status !== "LOCKED") {
      throw new AppError("DAY_NOT_LOCKED", 409, "只有 LOCKED Day 可以结算");
    }
  } else {
    if (day.status !== "SETTLING") {
      throw new AppError("DAY_STATE_CONFLICT", 409, "GameDay 不在结算中");
    }
    const currentAttempt = await prisma.gameDay.findUnique({
      where: { id: day.id },
      select: { settleAttemptId: true },
    });
    if (currentAttempt?.settleAttemptId !== input.expectedAttemptId) {
      throw new AppError(
        "SETTLE_ATTEMPT_CONFLICT",
        409,
        "结算 attempt 与当前 GameDay 不匹配",
      );
    }
  }
  if (!day.lockedAt || !day.settlementSeed) {
    throw new AppError(
      "DAY_STATE_CONFLICT",
      409,
      "GameDay 缺少锁定信息，无法结算",
    );
  }

  const { definition, rulesVersion } = getFixedRulesDefinition({
    gameType: game.gameType,
    config: game.config,
    schemaVersion: game.schemaVersion,
  });
  const cycle = readStoredCycleConfig(game.config);

  const players = await prisma.gamePlayer.findMany({
    where: { gameId: input.gameId },
    select: {
      id: true,
      userId: true,
      seat: true,
      displayName: true,
      isAnonymous: true,
    },
    orderBy: [{ seat: "asc" }, { userId: "asc" }],
  });
  const playerSnapshots: PersistentPlayerSnapshot[] = players
    .map((player) => ({
      gamePlayerId: player.id,
      userId: player.userId,
      seat: player.seat,
      displayName: player.displayName,
      isAnonymous: player.isAnonymous,
    }))
    .sort(sortPlayers);

  const submissionRows = await prisma.submission.findMany({
    where: { dayId: day.id },
    select: {
      id: true,
      gamePlayerId: true,
      revisions: {
        where: { invalidatedAt: null },
        select: {
          id: true,
          revision: true,
          requestId: true,
          payload: true,
        },
      },
      gamePlayer: {
        select: {
          userId: true,
          seat: true,
        },
      },
    },
  });

  const submissions: SettlementSubmission[] = [];
  for (const row of submissionRows) {
    if (row.revisions.length === 0) continue;
    if (row.revisions.length !== 1) {
      throw new AppError(
        "DAY_STATE_CONFLICT",
        409,
        "GameDay 存在多个有效提交版本，无法结算",
      );
    }
    const revision = row.revisions[0]!;
    const payload = revision.payload as JsonValue;
    try {
      assertJsonSerializable(payload);
    } catch {
      throw new AppError("INTERNAL", 500, "提交数据不可序列化");
    }
    submissions.push({
      submissionId: row.id,
      revisionId: revision.id,
      gamePlayerId: row.gamePlayerId,
      userId: row.gamePlayer.userId,
      seat: row.gamePlayer.seat,
      revision: revision.revision,
      requestId: revision.requestId,
      payload,
    });
  }
  submissions.sort(sortSubmissions);

  const submittedSeats = new Set(
    submissions.map((submission) => submission.seat),
  );
  const missingSeats = playerSnapshots
    .map((player) => player.seat)
    .filter((seat) => !submittedSeats.has(seat));

  let parsedState: unknown;
  try {
    parsedState = definition.parseState(game.state);
  } catch {
    throw new AppError("INTERNAL", 500, "游戏状态不可用");
  }

  const settlementNow = day.lockedAt.getTime();
  const previewHash = buildPreviewHash({
    gameType: game.gameType,
    gameId: game.id,
    dayNumber: day.dayNumber,
    gameRevision: game.revision,
    schemaVersion: game.schemaVersion,
    rulesVersion,
    settlementSeed: day.settlementSeed,
    settlementNow,
    players: playerSnapshots,
    submissions,
  });

  return {
    game: {
      id: game.id,
      gameType: game.gameType,
      status: game.status,
      state: game.state,
      revision: game.revision,
      schemaVersion: game.schemaVersion,
      config: game.config,
      outcome: game.outcome,
      deadlineAt: game.deadlineAt,
      phase: game.phase,
    },
    day,
    definition,
    rulesVersion,
    cycle,
    players: playerSnapshots,
    submissions,
    missingSeats,
    settleInput: {
      dayNumber: day.dayNumber,
      players: playerSnapshots,
      submissions,
      missingSeats,
    },
    parsedState,
    settlementNow,
    previewHash,
  };
}

export function computeSettlement(
  context: SettlementContext,
  errorCode: "SETTLE_FAILED" | "PREVIEW_FAILED" = "SETTLE_FAILED",
): ComputedSettlement {
  const result = context.definition.settle(
    context.parsedState,
    context.settleInput,
    {
      now: context.settlementNow,
      settlementSeed: context.day.settlementSeed!,
      dayNumber: context.day.dayNumber,
    },
  );
  if (!result.ok) {
    throw new AppError(errorCode, 422, "结算计算失败", {
      ruleCode: result.error.code,
    });
  }

  try {
    assertJsonSerializable(result.value.state);
    assertJsonSerializable(result.value.report);
    if (result.value.outcome !== undefined) {
      assertJsonSerializable(result.value.outcome);
    }
  } catch {
    throw new AppError("INTERNAL", 500, "结算结果不可序列化");
  }

  return {
    state: result.value.state,
    report: result.value.report,
    outcome: result.value.outcome ?? null,
    runtime: context.definition.runtimeStatus(result.value.state),
    previewHash: context.previewHash,
  };
}
