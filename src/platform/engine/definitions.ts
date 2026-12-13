import { AppError } from "@/lib/errors";
import { getGameDefinition } from "@/games/registry";
import { assertJsonSerializable } from "@/games/shared/json";
import { logger, safeError } from "@/lib/logger";
import type {
  AnyGameDefinition,
  CreateGameInput,
  GameRuntimeStatus,
  Viewer,
} from "@/games/contract";

/**
 * 所有游戏定义都通过注册表查找；平台层不按 gameType 写分支。
 */
export function requireGameDefinition(gameType: string): AnyGameDefinition {
  try {
    return getGameDefinition(gameType);
  } catch {
    throw new AppError("NOT_FOUND", 404, "游戏类型不存在");
  }
}

export function parseGameConfig(
  definition: AnyGameDefinition,
  input: unknown,
): unknown {
  const result = definition.configSchema.safeParse(input ?? {});
  if (!result.success) {
    throw new AppError("VALIDATION_FAILED", 400, "游戏配置不合法", {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.map(String),
        message: issue.message,
      })),
    });
  }

  try {
    assertJsonSerializable(result.data);
  } catch {
    throw new AppError("VALIDATION_FAILED", 400, "游戏配置不可序列化");
  }
  return result.data;
}

export function createGameState(
  definition: AnyGameDefinition,
  input: CreateGameInput,
): unknown {
  let state: unknown;
  try {
    state = definition.create(input);
    assertJsonSerializable(state);
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("game_state_create_failed", {
      gameType: definition.meta.id,
      ...safeError(error),
    });
    throw new AppError("INTERNAL", 500, "对局初始化失败");
  }
  return state;
}

export function parseGameState(
  definition: AnyGameDefinition,
  input: unknown,
  storedVersion?: number,
): unknown {
  let state: unknown;
  try {
    // 版本优先级：state 内部 version 是结构真实版本；旧数据缺少该字段时
    // 才回退到数据库 Game.schemaVersion。迁移逻辑保持幂等。
    const internalVersion =
      input && typeof input === "object" && "version" in input
        ? (input as { version?: unknown }).version
        : undefined;
    const savedVersion =
      typeof internalVersion === "number"
        ? internalVersion
        : typeof storedVersion === "number" &&
            Number.isInteger(storedVersion) &&
            storedVersion > 0
          ? storedVersion
          : undefined;
    if (
      typeof savedVersion === "number" &&
      savedVersion !== definition.stateVersion &&
      definition.migrateState
    ) {
      state = definition.parseState(
        definition.migrateState(input, savedVersion),
      );
    } else {
      state = definition.parseState(input);
    }
    assertJsonSerializable(state);
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("game_state_parse_failed", {
      gameType: definition.meta.id,
      ...safeError(error),
    });
    throw new AppError("INTERNAL", 500, "对局状态不可用");
  }
  return state;
}

export function readRuntimeStatus(
  definition: AnyGameDefinition,
  state: unknown,
): GameRuntimeStatus {
  const status = definition.runtimeStatus(state);
  if (
    typeof status.phase !== "string" ||
    !status.phase.trim() ||
    typeof status.finished !== "boolean" ||
    (status.deadlineAt !== null && !Number.isFinite(status.deadlineAt))
  ) {
    logger.error("game_runtime_status_invalid", {
      gameType: definition.meta.id,
      errorCode: "INTERNAL",
    });
    throw new AppError("INTERNAL", 500, "对局状态不可用");
  }
  return status;
}

/**
 * 游戏自然结束时通常只写 winnerSeats/reason/summary；平台补上统一的
 * endReason/result，保证新旧对局的赛后数据形状一致。旧字段原样保留。
 */
export function normalizeGameOutcome(outcome: unknown): unknown {
  if (!outcome || typeof outcome !== "object" || Array.isArray(outcome)) {
    return outcome;
  }
  const record = outcome as Record<string, unknown>;
  return {
    ...record,
    endReason: record.endReason ?? "NORMAL",
    result: record.result ?? "COMPLETED",
  };
}

export function projectGameView(
  definition: AnyGameDefinition,
  state: unknown,
  viewer: Viewer,
): unknown {
  let view: unknown;
  try {
    view = definition.project(state, viewer);
    assertJsonSerializable(view);
  } catch (error) {
    if (error instanceof AppError) throw error;
    logger.error("game_projection_failed", {
      gameType: definition.meta.id,
      ...safeError(error),
    });
    throw new AppError("INTERNAL", 500, "对局视图不可用");
  }
  return view;
}
