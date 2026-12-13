import type { z } from "zod";
import type { JsonObject } from "./shared/json";

export type GameMode = "quick" | "persistent";

export interface GameMeta {
  /** 稳定标识，例如 "demo-quick"；上线后不得更改。 */
  id: string;
  name: string;
  description: string;
  modes: readonly GameMode[];
  /** 默认 sequential；simultaneous 表示全员提交后统一结算。 */
  turnMode?: "sequential" | "simultaneous";
  /**
   * 对局生命周期。
   * match：快速局，离线/无行动超时会自动结束（默认）。
   * daily：长线日常剧情，服务端只处理全员离线（5 分钟）自动结束，
   * 不因单人离线或长时间无行动自动解散，玩家不能认输。
   */
  lifecycle?: "match" | "daily";
  /**
   * 玩家退出/离线超时后的默认处理。
   * cancel：整局取消；forfeit-opponent：2p 竞技局判对手获胜。
   */
  departurePolicy?: "cancel" | "forfeit-opponent";
  players: {
    min: number;
    max: number;
  };
  estimatedMinutes?: number;
  tags: readonly string[];
}

export interface PlayerRef {
  userId: string;
  seat: number;
  displayName: string;
}

export interface CreateGameInput {
  mode: GameMode;
  players: readonly PlayerRef[];
  config: unknown;
  seed: string;
  now: number;
}

export interface GameContext {
  /** 平台注入的服务器时间（epoch ms）；游戏内禁止读取系统时间。 */
  now: number;
}

export interface ActionActor {
  userId: string;
  seat: number;
}

export interface ActionContext extends GameContext {
  actor: ActionActor;
}

export interface Viewer {
  kind: "player";
  userId: string;
  seat: number;
}

export interface GameAction {
  actionId: string;
  type: string;
  payload: JsonObject;
}

/** 同时行动：一个座位在本轮提交的行动。 */
export interface RoundAction {
  seat: number;
  action: GameAction;
}

export interface Submission {
  userId: string;
  seat: number;
  payload: JsonObject;
  submittedAt: number;
}

export interface SettleContext extends GameContext {
  settlementSeed: string;
  dayNumber: number;
}

export interface GameRuntimeStatus {
  phase: string;
  deadlineAt: number | null;
  finished: boolean;
}

export type GameEndReason =
  | "NORMAL"
  | "PLAYER_FORFEIT"
  | "HOST_ABANDONED"
  | "ALL_DISCONNECTED"
  | "INACTIVITY_TIMEOUT"
  | "PLAYER_LEFT"
  | "INSUFFICIENT_PLAYERS"
  | "ADMIN_ENDED";

export type GameEndResult = "COMPLETED" | "FORFEIT" | "CANCELLED";

export interface GameOutcome {
  winnerSeats: readonly number[];
  reason: string;
  summary: JsonObject;
  /** 结束原因；旧对局可能没有。 */
  endReason?: GameEndReason;
  /** 结束方式；旧对局可能没有。 */
  result?: GameEndResult;
}

export type GameEventDraft =
  | {
      type: string;
      visibility: "public";
      payload: JsonObject;
    }
  | {
      type: string;
      visibility: "player";
      audienceUserId: string;
      payload: JsonObject;
    };

export interface StateChange<TState> {
  state: TState;
  events?: readonly GameEventDraft[];
  outcome?: GameOutcome;
}

export interface GameRuleError {
  code: string;
  message: string;
  details?: JsonObject;
}

export type GameResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: GameRuleError };

export interface GameDefinition<TState, TView> {
  meta: GameMeta;
  /** 状态 schema 版本；结构变更必须递增并提供 migrateState。 */
  stateVersion: number;
  configSchema: z.ZodType<unknown>;
  parseState(input: unknown): TState;
  create(input: CreateGameInput): TState;

  /** 快速游戏必须实现。纯函数，无 IO。 */
  act?(
    state: TState,
    action: GameAction,
    ctx: ActionContext,
  ): GameResult<StateChange<TState>>;

  /** 练习模式：机器人座位的行动；纯函数，不得读取真实隐藏状态。 */
  botAction?(state: TState, seat: number, ctx: GameContext): GameAction;

  /**
   * 可选：同时行动提交前的单行动校验。用于在写入提交表前拒绝明显非法
   * 的行动，避免全员提交后结算失败、把对局卡在当前轮。
   */
  validateAction?(
    state: TState,
    action: GameAction,
    ctx: ActionContext,
  ): GameRuleError | null;

  /** 同时行动游戏必须实现：全员提交后统一结算一次。纯函数，无 IO。 */
  resolveRound?(
    state: TState,
    actions: readonly RoundAction[],
    ctx: GameContext,
  ): GameResult<StateChange<TState>>;

  /** 长期游戏必须实现。必须确定性。 */
  settle?(
    state: TState,
    submissions: readonly Submission[],
    ctx: SettleContext,
  ): GameResult<StateChange<TState>>;

  /** 每个观察者单独投影；不得返回完整状态。 */
  project(state: TState, viewer: Viewer): TView;

  runtimeStatus(state: TState): GameRuntimeStatus;

  /** 可选：阶段截止时间到达；必须幂等。 */
  onDeadline?(
    state: TState,
    ctx: GameContext,
  ): GameResult<StateChange<TState>>;

  /** 可选：旧状态升级。 */
  migrateState?(state: unknown, fromVersion: number): TState;
}

/**
 * 平台只依赖这个类型擦除视图；具体游戏内部仍由 GameDefinition 保持强类型。
 */
export interface AnyGameDefinition {
  meta: GameMeta;
  stateVersion: number;
  configSchema: z.ZodType<unknown>;
  parseState(input: unknown): unknown;
  create(input: CreateGameInput): unknown;
  act?(
    state: unknown,
    action: GameAction,
    ctx: ActionContext,
  ): GameResult<StateChange<unknown>>;
  botAction?(state: unknown, seat: number, ctx: GameContext): GameAction;
  validateAction?(
    state: unknown,
    action: GameAction,
    ctx: ActionContext,
  ): GameRuleError | null;
  resolveRound?(
    state: unknown,
    actions: readonly RoundAction[],
    ctx: GameContext,
  ): GameResult<StateChange<unknown>>;
  settle?(
    state: unknown,
    submissions: readonly Submission[],
    ctx: SettleContext,
  ): GameResult<StateChange<unknown>>;
  project(state: unknown, viewer: Viewer): unknown;
  runtimeStatus(state: unknown): GameRuntimeStatus;
  onDeadline?(
    state: unknown,
    ctx: GameContext,
  ): GameResult<StateChange<unknown>>;
  migrateState?(state: unknown, fromVersion: number): unknown;
}

export function defineGame<TState, TView>(
  definition: GameDefinition<TState, TView>,
): AnyGameDefinition {
  const { meta } = definition;

  if (!meta.id.trim() || !meta.name.trim()) {
    throw new Error("Game meta requires id and name");
  }
  if (meta.modes.length === 0) {
    throw new Error(`Game ${meta.id} requires at least one mode`);
  }
  if (meta.players.min < 1 || meta.players.max < meta.players.min) {
    throw new Error(`Game ${meta.id} has invalid player range`);
  }
  if (!Number.isInteger(definition.stateVersion) || definition.stateVersion < 1) {
    throw new Error(`Game ${meta.id} stateVersion must be a positive integer`);
  }
  if (meta.modes.includes("quick") && typeof definition.act !== "function") {
    if (meta.turnMode !== "simultaneous" || typeof definition.resolveRound !== "function") {
      throw new Error(`Quick game ${meta.id} must implement act`);
    }
  }
  if (
    meta.turnMode === "simultaneous" &&
    typeof definition.resolveRound !== "function"
  ) {
    throw new Error(
      `Simultaneous game ${meta.id} must implement resolveRound`,
    );
  }
  if (
    meta.modes.includes("persistent") &&
    typeof definition.settle !== "function"
  ) {
    throw new Error(`Persistent game ${meta.id} must implement settle`);
  }

  // 泛型擦除只发生在平台契约边界，具体游戏仍通过 GameDefinition 保持类型安全。
  return definition as unknown as AnyGameDefinition;
}
