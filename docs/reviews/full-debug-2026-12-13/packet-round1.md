# 游局（YouJu）平台核心 · 独立代码评审请求

CANDIDATE_SHA: 2b004ca2bfd6a0d50468d03717d059d01bd87443

## 0. 你的角色

你是一名资深 Node.js / TypeScript / SQLite 后端评审者。请对下面这份**平台核心实现**做一次严格的正确性评审，目标是发现真实缺陷，而不是提出重构或无边界优化。

## 1. 产品与架构约束（硬约束，违反即 P0/P1）

- 单人维护的 Next.js 16 + Prisma 7 + better-sqlite3 应用，**单实例**部署（1 个 Node 进程，SQLite 文件库）。不要建议 Redis、消息队列、微服务、多实例、事件溯源重写。
- **服务器权威**：客户端只提交意图；合法性、随机、计时、胜负、结算全在服务端。客户端传来的 userId/seat/role/gameId/revision 不可信。
- **信息隐藏**：完整 Game.state 永不进入 API/SSE/RSC/日志。每个 viewer 只通过 project(state, viewer) 取视图。
- **数据库是唯一真相**：先写库再返回成功；SSE 只是通知；重启后必须能从 DB 恢复。
- 状态必须 JSON 可序列化；游戏内禁止 Math.random()/Date.now()，平台注入 seed/now。
- 兼容性是硬要求：**不能破坏进行中的旧对局**。state 结构变更要 stateVersion + migrateState；API 响应字段只能加不能删。
- 不引入新依赖，不做无关重构，不要求补大量抽象层。

## 2. 需要评审的关键路径

1. 顺序动作：鉴权、幂等（actionId）、乐观并发（revision 条件更新）、事务边界、结束后房间状态、SSE 发布时机。
2. 同时行动：提交表唯一约束、全员提交检测、机器人补位、结算一次、审计写入、并发提交/重复提交。
3. 生命周期清理：在线判定、全员离线宽限、单人离线宽限、daily 例外、stale 活动、扫描重启状态、expectedRevision 防覆盖。
4. 结束对局：认输/取消/正常结束的 outcome 一致性、Room 状态、幂等。
5. 视图投影：是否可能泄漏完整 state；submittedSeats 的语义；finished 判定。
6. SQLite 配置与重试：busy_timeout、WAL、P2028/P2034 重试是否会重复执行副作用。

## 3. 已知背景（不是让你确认的结论，而是事实）

- better-sqlite3 adapter 是进程内同步单连接，事务由 Prisma 交互式事务包裹。
- 测试覆盖：94 个测试文件，包含 engine、game-lifecycle、auction-simultaneous、sync-simultaneous、game-api、p4-2 SSE 撤权等。
- 线上已有真实玩家对局；不能停机迁移，不能清库。
- 已知历史问题：曾有游戏规则写 outcome 时缺少 endReason/result；平台读取端做了 winnerSeats 归一化。

## 4. 候选源码（完整）

### FILE: src/games/contract.ts

```ts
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

```

### FILE: src/platform/engine/definitions.ts

```ts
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

```

### FILE: src/platform/engine/game-action.ts

```ts
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { assertJsonSerializable } from "@/games/shared/json";
import {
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
  game: { status: "ACTIVE" | "FINISHED" },
  revision: number,
): GameActionResult {
  return {
    gameId,
    revision,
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
            ...idempotentResult(gameId, game, duplicate.revisionAfter),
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

        const state = parseGameState(definition, game.state);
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
            revision: nextRevision,
            status: finished ? "FINISHED" : "ACTIVE",
            phase: runtime.phase,
            deadlineAt: runtime.deadlineAt
              ? new Date(runtime.deadlineAt)
              : null,
            outcome: change.outcome
              ? (change.outcome as unknown as Prisma.InputJsonValue)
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
          return idempotentResult(gameId, game, duplicate.revisionAfter);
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

```

### FILE: src/platform/engine/game-simultaneous.ts

```ts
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
          return {
            gameId,
            revision: current.revision,
            status: current.status,
            finished: current.status === "FINISHED",
            idempotent: true,
            pending: false,
            submittedSeats: await pendingSeats(tx, gameId, current.revision),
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

        const state = parseGameState(definition, game.state);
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

        const updated = await tx.game.updateMany({
          where: {
            id: gameId,
            revision: game.revision,
            status: "ACTIVE",
          },
          data: {
            state: change.state as Prisma.InputJsonValue,
            revision: nextRevision,
            status: finished ? "FINISHED" : "ACTIVE",
            phase: runtime.phase,
            deadlineAt: runtime.deadlineAt
              ? new Date(runtime.deadlineAt)
              : null,
            outcome: change.outcome
              ? (change.outcome as unknown as Prisma.InputJsonValue)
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

```

### FILE: src/platform/engine/game-cleanup.ts

```ts
import { logger, safeError } from "@/lib/logger";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { ROOM_STATUS } from "@/platform/rooms/constants";
import { endGame } from "./game-abandon";
import { isPracticeBot } from "./bots";
import { requireGameDefinition } from "./definitions";
import { GAME_LIFECYCLE } from "./constants";

interface ActiveGame {
  id: string;
  gameType: string;
  revision: number;
  updatedAt: Date;
  room: { code: string; status: string } | null;
  players: Array<{ userId: string; seat: number }>;
  actionSubmissions: Array<{ createdAt: Date }>;
  actions: Array<{ createdAt: Date }>;
}

const emptySince = new Map<string, number>();
const offlineSince = new Map<string, Map<string, number>>();
let readyAt = Number.POSITIVE_INFINITY;
let running = false;

function clearGameState(gameId: string): void {
  emptySince.delete(gameId);
  offlineSince.delete(gameId);
}

function lastActivityAt(game: ActiveGame): number {
  return Math.max(
    game.updatedAt.getTime(),
    game.actionSubmissions[0]?.createdAt.getTime() ?? 0,
    game.actions[0]?.createdAt.getTime() ?? 0,
  );
}

async function endInactiveGame(
  game: ActiveGame,
  input: {
    result: "FORFEIT" | "CANCELLED";
    endReason: "ALL_DISCONNECTED" | "INACTIVITY_TIMEOUT";
    reason: string;
    winnerSeats?: number[];
  },
): Promise<void> {
  await endGame({
    gameId: game.id,
    result: input.result,
    endReason: input.endReason,
    reason: input.reason,
    winnerSeats: input.winnerSeats,
    expectedRevision: game.revision,
  });
  clearGameState(game.id);
  logger.info("game_lifecycle_ended", {
    gameId: game.id,
    gameType: game.gameType,
    reason: input.endReason,
  });
}

async function scan(now: number): Promise<void> {
  if (running || now < readyAt) return;
  running = true;
  try {
    const presenceTtlMs = GAME_LIFECYCLE.presenceTtlMs;
    gameHub.prunePresence(now, presenceTtlMs);
    const games: ActiveGame[] = await prisma.game.findMany({
      where: {
        status: "ACTIVE",
        mode: "QUICK",
      },
      select: {
        id: true,
        gameType: true,
        revision: true,
        updatedAt: true,
        room: { select: { code: true, status: true } },
        players: { select: { userId: true, seat: true } },
        actionSubmissions: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
        actions: {
          select: { createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (games.length > 0) {
      logger.info("game_lifecycle_scan", { count: games.length });
    }

    const activeIds = new Set(games.map((game) => game.id));
    for (const gameId of emptySince.keys()) {
      if (!activeIds.has(gameId)) clearGameState(gameId);
    }
    for (const gameId of offlineSince.keys()) {
      if (!activeIds.has(gameId)) clearGameState(gameId);
    }

    for (const game of games) {
      let lifecycle: "match" | "daily" = "match";
      try {
        lifecycle = requireGameDefinition(game.gameType).meta.lifecycle ?? "match";
      } catch {
        // 未知游戏类型仍按快速局清理，避免永久挂起。
      }
      const isDaily = lifecycle === "daily";

      if (!game.room || game.room.status !== ROOM_STATUS.IN_GAME) {
        if (
          !isDaily &&
          now - lastActivityAt(game) >= GAME_LIFECYCLE.staleActivityMs
        ) {
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "INACTIVITY_TIMEOUT",
            reason: "对局状态异常，自动结束",
          });
        } else {
          clearGameState(game.id);
        }
        continue;
      }

      const online = game.players.filter(
        (player) =>
          !isPracticeBot(player.userId) &&
          gameHub.isUserPresent(
            game.id,
            player.userId,
            now,
            presenceTtlMs,
          ),
      );
      const humans = game.players.filter(
        (player) => !isPracticeBot(player.userId),
      );
      if (humans.length === 0) {
        clearGameState(game.id);
        continue;
      }

      if (online.length === 0) {
        const since = emptySince.get(game.id);
        if (since === undefined) {
          emptySince.set(game.id, now);
          continue;
        }
        const graceMs = isDaily
          ? GAME_LIFECYCLE.dailyAllOfflineGraceMs
          : GAME_LIFECYCLE.allOfflineGraceMs;
        if (now - since >= graceMs) {
          // 结束前再确认一次：扫描期间可能刚好有人刷新或重连。
          const reconnected = humans.some((player) =>
            gameHub.isUserPresent(
              game.id,
              player.userId,
              now,
              presenceTtlMs,
            ),
          );
          if (reconnected) {
            emptySince.delete(game.id);
            continue;
          }
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "ALL_DISCONNECTED",
            reason: isDaily
              ? "所有玩家已离开，剧情房间自动结束"
              : "所有玩家已离开，对局自动结束",
          });
        }
        continue;
      }

      emptySince.delete(game.id);

      if (isDaily) {
        // 长线剧情只处理全员离线；单人离线、60 分钟无行动都不自动结束。
        clearGameState(game.id);
        continue;
      }

      if (now - lastActivityAt(game) >= GAME_LIFECYCLE.staleActivityMs) {
        await endInactiveGame(game, {
          result: "CANCELLED",
          endReason: "INACTIVITY_TIMEOUT",
          reason: "对局长时间没有行动，自动结束",
        });
        continue;
      }

      const gameOffline = offlineSince.get(game.id) ?? new Map<string, number>();
      offlineSince.set(game.id, gameOffline);
      const onlineIds = new Set(online.map((player) => player.userId));

      for (const player of humans) {
        if (onlineIds.has(player.userId)) {
          gameOffline.delete(player.userId);
          continue;
        }

        const since = gameOffline.get(player.userId);
        if (since === undefined) {
          gameOffline.set(player.userId, now);
          continue;
        }
        if (now - since < GAME_LIFECYCLE.playerOfflineGraceMs) continue;

        let policy: "cancel" | "forfeit-opponent" = "cancel";
        try {
          policy =
            requireGameDefinition(game.gameType).meta.departurePolicy ??
            "cancel";
        } catch {
          // 未知游戏类型按取消处理，避免永久挂起。
        }

        if (
          policy === "forfeit-opponent" &&
          humans.length === 2 &&
          online.length === 1
        ) {
          await endInactiveGame(game, {
            result: "FORFEIT",
            endReason: "INACTIVITY_TIMEOUT",
            winnerSeats: [online[0]!.seat],
            reason: "对手离线超过 5 分钟，本局结束",
          });
        } else {
          await endInactiveGame(game, {
            result: "CANCELLED",
            endReason: "INACTIVITY_TIMEOUT",
            reason: "有玩家离线超过 5 分钟，本局取消",
          });
        }
        break;
      }
    }
  } catch (error) {
    logger.warn("game_lifecycle_scan_failed", safeError(error));
  } finally {
    running = false;
  }
}

/**
 * 启动单实例清理循环。Next instrumentation 在 nodejs runtime 调用一次；
 * dev HMR 通过 globalThis 防重复。进程重启时给所有在局对局一个重连宽限期。
 */
export function startGameCleanup(): void {
  const globalForCleanup = globalThis as unknown as {
    __youjuGameCleanupStarted?: boolean;
  };
  if (globalForCleanup.__youjuGameCleanupStarted) return;
  globalForCleanup.__youjuGameCleanupStarted = true;
  readyAt = Date.now() + GAME_LIFECYCLE.startupGraceMs;

  setInterval(() => {
    void runGameCleanupOnce();
  }, GAME_LIFECYCLE.scanIntervalMs);

  logger.info("game_lifecycle_started");
}

let lastOpportunisticRunAt = 0;

/**
 * 低成本触发点：健康检查/大厅请求可以顺手触发一次扫描。
 * 定时器不可靠或进程刚重启时，这个入口保证清理仍会推进。
 */
export function maybeRunGameCleanup(): void {
  const now = Date.now();
  if (now - lastOpportunisticRunAt < GAME_LIFECYCLE.scanIntervalMs) return;
  lastOpportunisticRunAt = now;
  void runGameCleanupOnce(now);
}

/** 单次扫描；测试可传 now 并跳过启动宽限期。 */
export async function runGameCleanupOnce(
  now = Date.now(),
  force = false,
): Promise<void> {
  if (!force) {
    await scan(now);
    return;
  }
  const previous = readyAt;
  readyAt = 0;
  try {
    await scan(now);
  } finally {
    readyAt = previous;
  }
}

/** 仅测试用：清空进程内计时状态。 */
export function resetGameCleanupForTests(): void {
  emptySince.clear();
  offlineSince.clear();
  readyAt = Number.POSITIVE_INFINITY;
  running = false;
}

```

### FILE: src/platform/engine/game-abandon.ts

```ts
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

```

### FILE: src/platform/engine/game-view.ts

```ts
import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { prisma } from "@/platform/db/client";
import type { Viewer } from "@/games/contract";
import {
  parseGameState,
  projectGameView,
  readRuntimeStatus,
  requireGameDefinition,
} from "./definitions";
import type { GameAccess, GameViewPayload } from "./types";
import { isPracticeBot } from "./bots";

const gameInclude = {
  room: { select: { code: true } },
  players: {
    orderBy: { seat: "asc" as const },
    select: {
      userId: true,
      seat: true,
      displayName: true,
      isAnonymous: true,
    },
  },
} satisfies Prisma.GameInclude;

type GameWithPlayers = Prisma.GameGetPayload<{ include: typeof gameInclude }>;

function assertPlayer(game: GameWithPlayers, userId: string) {
  const player = game.players.find((item) => item.userId === userId);
  if (!player) {
    throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  }
  return player;
}

function readOutcomeWinnerSeats(outcome: unknown): number[] {
  if (!outcome || typeof outcome !== "object" || Array.isArray(outcome)) {
    return [];
  }
  const value = (outcome as Record<string, unknown>).winnerSeats;
  if (!Array.isArray(value)) return [];
  return value.filter(
    (seat): seat is number =>
      typeof seat === "number" && Number.isInteger(seat),
  );
}

function buildView(
  game: GameWithPlayers,
  player: { userId: string; seat: number },
  view: unknown,
  runtime: ReturnType<typeof readRuntimeStatus>,
  gameName: string,
  submittedSeats: number[],
): GameViewPayload {
  return {
    gameId: game.id,
    gameName,
    gameType: game.gameType,
    roomCode: game.room?.code ?? null,
    mode: game.mode,
    status: game.status,
    revision: game.revision,
    schemaVersion: game.schemaVersion,
    phase: runtime.phase,
    deadlineAt: runtime.deadlineAt,
    finished: runtime.finished || game.status === "FINISHED",
    selfSeat: player.seat,
    submittedSeats,
    isPractice: game.players.some((item) => isPracticeBot(item.userId)),
    players: game.players.map((item) => ({
      seat: item.seat,
      displayName: item.displayName,
      isAnonymous: item.isAnonymous,
    })),
    view,
    outcome: game.outcome,
    winnerSeats: readOutcomeWinnerSeats(game.outcome),
  };
}

/** 页面选择游戏 UI 只需要类型；访问权限仍由 GET /api/games/:gameId 校验。 */
export async function getGameTypeForPage(
  gameId: string,
): Promise<string | null> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    select: { gameType: true },
  });
  return game?.gameType ?? null;
}

export async function getGameView(
  gameId: string,
  userId: string,
): Promise<GameViewPayload> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: gameInclude,
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");

  const player = assertPlayer(game, userId);
  const definition = requireGameDefinition(game.gameType);
  const state = parseGameState(definition, game.state);
  const runtime = readRuntimeStatus(definition, state);
  const viewer: Viewer = {
    kind: "player",
    userId: player.userId,
    seat: player.seat,
  };
  const view = projectGameView(definition, state, viewer);
  const submissions = await prisma.gameActionSubmission.findMany({
    where: { gameId, round: game.revision },
    select: { seat: true },
    orderBy: { seat: "asc" },
  });

  return buildView(
    game,
    player,
    view,
    runtime,
    definition.meta.name,
    submissions.map((submission) => submission.seat),
  );
}

/**
 * SSE 只做玩家身份校验和版本通知，不向连接发送投影内容。
 */
export async function getGameAccess(
  gameId: string,
  userId: string,
): Promise<GameAccess> {
  const game = await prisma.game.findUnique({
    where: { id: gameId },
    include: {
      players: {
        where: { userId },
        select: { userId: true },
        take: 1,
      },
    },
  });
  if (!game) throw new AppError("NOT_FOUND", 404, "对局不存在");
  if (game.players.length === 0) {
    throw new AppError("FORBIDDEN", 403, "你不是该对局玩家");
  }

  const definition = requireGameDefinition(game.gameType);
  const state = parseGameState(definition, game.state);
  const runtime = readRuntimeStatus(definition, state);

  return {
    gameId: game.id,
    status: game.status,
    revision: game.revision,
    finished: runtime.finished || game.status === "FINISHED",
    phase: runtime.phase,
  };
}

```

### FILE: src/platform/db/client.ts

```ts
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../generated/prisma/client";

const databaseUrl = process.env["DATABASE_URL"];

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaBetterSqlite3({ url: databaseUrl });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

let configuration: Promise<void> | undefined;

/**
 * SQLite 连接级设置。WAL 是持久属性，其余是连接级；在单实例 adapter 上执行一次。
 * 这里使用固定的 PRAGMA 字符串，不拼接外部输入。
 */
export function ensureDatabaseConfigured(): Promise<void> {
  configuration ??= (async () => {
    // 先设置等待时间，避免与其他连接争用 WAL 模式时立即失败。
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000");
    await prisma.$queryRawUnsafe("PRAGMA foreign_keys = ON");
    await prisma.$queryRawUnsafe("PRAGMA synchronous = NORMAL");

    const rows = await prisma.$queryRawUnsafe<Array<{ journal_mode: string }>>(
      "PRAGMA journal_mode",
    );
    if (rows[0]?.journal_mode.toLowerCase() !== "wal") {
      await prisma.$queryRawUnsafe("PRAGMA journal_mode = WAL");
    }
  })().catch((error: unknown) => {
    configuration = undefined;
    throw error;
  });

  return configuration;
}


```

### FILE: src/platform/engine/constants.ts

```ts
export const GAME_LIMITS = {
  startPerMinute: 10,
  rematchPerMinute: 5,
  viewPerMinute: 120,
  actionsPer10Seconds: 30,
  maxPayloadBytes: 64 * 1024,
  maxConnectionsPerUser: 2,
  maxConnectionsPerGame: 100,
  maxConnectionsTotal: 500,
} as const;

/** 快速对局生命周期清理：单实例内执行，所有时间均为服务端时间。 */
export const GAME_LIFECYCLE = {
  scanIntervalMs: 60_000,
  startupGraceMs: 2 * 60_000,
  /**
   * 轮询式对局没有 SSE 连接；最近一次读取对局的时间在窗口内也算在线。
   * 30 秒能容忍短暂网络抖动，同时让真正离开的玩家在宽限期后结束。
   */
  presenceTtlMs: 30_000,
  /**
   * 全员离线只说明已经没人看着这局，90 秒足够覆盖刷新和短暂断网；
   * 单个玩家离线仍保留 5 分钟，避免把队友的短暂掉线直接判负。
   */
  allOfflineGraceMs: 90_000,
  /**
   * 长线剧情只处理“全员离线”这一种情况；剧情阅读/切标签页可能停留较久，
   * 用 5 分钟宽限，避免把短暂离开误判成弃局。
   */
  dailyAllOfflineGraceMs: 5 * 60_000,
  playerOfflineGraceMs: 5 * 60_000,
  staleActivityMs: 60 * 60_000,
} as const;

```


## 5. 请重点回答的问题

1. 同时行动在 SQLite 单连接下是否真的不会出现「双方都 pending、永远不结算」或「后提交被推进下一轮」？给出具体交错时序。
2. 顺序动作的重复 actionId 幂等分支，返回的 revision/status 是否可能误导客户端？重试路径是否有重复副作用？
3. 生命周期清理是否存在会**误解散进行中对局**的路径？特别是轮询 presence、daily、机器人、房间状态异常、进程重启。
4. 结束对局时 outcome/state 内 outcome/DB outcome 三者是否一致，是否会让赛后 UI 或排行榜拿到错误数据？
5. project 是否可能泄漏完整状态（结合 buildView 与 getGameView）？
6. 有没有会直接导致 500、丢行动、丢结算、越权读写的真实 bug？
7. 对旧数据/旧客户端的兼容风险。

## 6. 输出格式（只输出一个 JSON，不要 JSON 外文字）

```json
{
  "schema_version": "1.0",
  "review_run_id": "（由提交脚本自动写入）",
  "candidate_sha": "2b004ca2bfd6a0d50468d03717d059d01bd87443",
  "decision": "APPROVE | CHANGES_REQUESTED | REJECT | INSUFFICIENT_EVIDENCE",
  "findings": [
    {
      "id": "F-001",
      "severity": "P0 | P1 | P2 | P3",
      "file": "src/...",
      "location": "line or symbol",
      "description": "具体问题",
      "evidence": ["可核验的代码/时序证据"],
      "required_change": "最小修复要求",
      "category": "correctness | security | architecture | compatibility | test_gap | other",
      "confidence": "high | medium | low",
      "blocking": true
    }
  ],
  "test_assessment": {
    "passed": [],
    "failed": [],
    "not_run": [],
    "insufficient_evidence": []
  },
  "architecture_assessment": {
    "contract_consistency": "pass | concern | fail",
    "lifecycle_correctness": "pass | concern | fail",
    "compatibility": "pass | concern | fail",
    "regression_risk": "low | medium | high"
  },
  "final_rationale": "一句话结论"
}
```

规则：
- APPROVE 不允许存在 P0/P1；CHANGES_REQUESTED 至少一个 finding。
- 每个 finding 必须有唯一 id、合法 severity、真实文件、至少一条可核验证据、最小修复要求。
- 没有证据的猜测标 confidence=low 并说明；无法判断用 INSUFFICIENT_EVIDENCE。
- P3 只保留确实值得改的，不要凑数。
