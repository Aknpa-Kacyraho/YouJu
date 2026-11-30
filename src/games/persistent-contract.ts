import type { z } from "zod";
import type {
  CreateGameInput,
  GameMeta,
  GameOutcome,
  GameResult,
  GameRuntimeStatus,
  SettleContext,
  Viewer,
} from "./contract";
import type { JsonObject } from "./shared/json";

export interface PersistentCycleDefaults {
  /** 一局长期游戏的总周期数（GameDay 数）。 */
  totalDays: number;
  /** 每个周期开放提交的时长（毫秒）。 */
  submissionDurationMs: number;
  /** IANA 时区，用于展示；存储仍为 UTC。 */
  timezone: string;
  /** 第一天实际开放时间（ISO-8601）；缺省使用创建时间。 */
  firstDayOpensAt?: string;
}

export interface PersistentPlayerSnapshot {
  gamePlayerId: string;
  userId: string;
  seat: number;
  displayName: string;
  isAnonymous: boolean;
}

export interface PersistentSubmissionSnapshot<TSubmission> {
  submissionId: string;
  revisionId: string;
  gamePlayerId: string;
  userId: string;
  seat: number;
  revision: number;
  payload: TSubmission;
}

export interface SettleInput<TSubmission> {
  dayNumber: number;
  players: PersistentPlayerSnapshot[];
  submissions: PersistentSubmissionSnapshot<TSubmission>[];
  /** 没有有效提交的座位；平台默认不生成行动。 */
  missingSeats: number[];
}

export interface PersistentSettleResult<TState> {
  state: TState;
  /** 公开日报告；不得包含玩家秘密。 */
  report: JsonObject;
  outcome?: GameOutcome;
}

export interface SubmissionContext {
  dayNumber: number;
  opensAt: number | null;
  closesAt: number | null;
  now: number;
}

/**
 * 长期游戏定义与快速游戏契约分离。
 * - 快速游戏使用 GameDefinition.act。
 * - 长期游戏使用 Submission + settle；不得把 settle 混入快速游戏。
 */
export interface PersistentGameDefinition<TState, TView, TSubmission> {
  meta: GameMeta & { modes: readonly ["persistent"] };
  stateVersion: number;
  /** 规则行为版本；创建 Game 时固化，结算必须使用该版本。 */
  rulesVersion: number;
  configSchema: z.ZodType<unknown>;
  submissionSchema: z.ZodType<TSubmission>;
  cycleDefaults: PersistentCycleDefaults;
  parseState(input: unknown): TState;
  create(input: CreateGameInput): TState;
  validateSubmission?(
    state: TState,
    submission: TSubmission,
    ctx: SubmissionContext,
  ): GameResult<void>;
  settle(
    state: TState,
    input: SettleInput<TSubmission>,
    ctx: SettleContext,
  ): GameResult<PersistentSettleResult<TState>>;
  project(state: TState, viewer: Viewer): TView;
  projectDayReport?(
    state: TState,
    dayNumber: number,
    report: JsonObject,
    viewer: Viewer,
  ): JsonObject;
  runtimeStatus(state: TState): GameRuntimeStatus;
  migrateState?(state: unknown, fromVersion: number): TState;
}

/**
 * 平台只依赖这个类型擦除视图；具体长期游戏内部保持强类型。
 */
export interface AnyPersistentGameDefinition {
  meta: GameMeta;
  stateVersion: number;
  rulesVersion: number;
  configSchema: z.ZodType<unknown>;
  submissionSchema: z.ZodType<unknown>;
  cycleDefaults: PersistentCycleDefaults;
  parseState(input: unknown): unknown;
  create(input: CreateGameInput): unknown;
  validateSubmission?(
    state: unknown,
    submission: unknown,
    ctx: SubmissionContext,
  ): GameResult<void>;
  settle(
    state: unknown,
    input: SettleInput<unknown>,
    ctx: SettleContext,
  ): GameResult<PersistentSettleResult<unknown>>;
  project(state: unknown, viewer: Viewer): unknown;
  projectDayReport?(
    state: unknown,
    dayNumber: number,
    report: JsonObject,
    viewer: Viewer,
  ): JsonObject;
  runtimeStatus(state: unknown): GameRuntimeStatus;
  migrateState?(state: unknown, fromVersion: number): unknown;
}

function assertCycleDefaults(defaults: PersistentCycleDefaults): void {
  if (!Number.isInteger(defaults.totalDays) || defaults.totalDays < 1) {
    throw new Error("Persistent game totalDays must be a positive integer");
  }
  if (
    !Number.isInteger(defaults.submissionDurationMs) ||
    defaults.submissionDurationMs < 1
  ) {
    throw new Error(
      "Persistent game submissionDurationMs must be a positive integer",
    );
  }
  if (!defaults.timezone.trim()) {
    throw new Error("Persistent game timezone is required");
  }
  if (
    defaults.firstDayOpensAt !== undefined &&
    Number.isNaN(Date.parse(defaults.firstDayOpensAt))
  ) {
    throw new Error("Persistent game firstDayOpensAt must be ISO-8601");
  }
}

export function definePersistentGame<TState, TView, TSubmission>(
  definition: PersistentGameDefinition<TState, TView, TSubmission>,
): AnyPersistentGameDefinition {
  const { meta } = definition;

  if (!meta.id.trim() || !meta.name.trim()) {
    throw new Error("Persistent game meta requires id and name");
  }
  if (meta.modes.length !== 1 || meta.modes[0] !== "persistent") {
    throw new Error(`Persistent game ${meta.id} must use persistent mode only`);
  }
  if (meta.players.min < 1 || meta.players.max < meta.players.min) {
    throw new Error(`Persistent game ${meta.id} has invalid player range`);
  }
  if (!Number.isInteger(definition.stateVersion) || definition.stateVersion < 1) {
    throw new Error(
      `Persistent game ${meta.id} stateVersion must be a positive integer`,
    );
  }
  if (
    !Number.isInteger(definition.rulesVersion) ||
    definition.rulesVersion < 1
  ) {
    throw new Error(
      `Persistent game ${meta.id} rulesVersion must be a positive integer`,
    );
  }
  if (typeof definition.settle !== "function") {
    throw new Error(`Persistent game ${meta.id} must implement settle`);
  }
  if (typeof definition.create !== "function") {
    throw new Error(`Persistent game ${meta.id} must implement create`);
  }
  if (typeof definition.parseState !== "function") {
    throw new Error(`Persistent game ${meta.id} must implement parseState`);
  }
  if (typeof definition.submissionSchema?.safeParse !== "function") {
    throw new Error(`Persistent game ${meta.id} requires submissionSchema`);
  }
  assertCycleDefaults(definition.cycleDefaults);

  // 泛型擦除只发生在平台契约边界。
  return definition as unknown as AnyPersistentGameDefinition;
}
