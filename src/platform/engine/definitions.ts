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
): unknown {
  let state: unknown;
  try {
    // 状态自带的 version 是游戏自己的 schema 版本。平台在读取时负责
    // 把旧版本状态迁到当前版本，避免升级后进行中的对局直接不可用。
    const savedVersion =
      input && typeof input === "object" && "version" in input
        ? (input as { version?: unknown }).version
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
