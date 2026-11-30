# 游局（YouJu）技术架构

> 状态：已确认（2026-11-23）；P0 技术验证通过
> 日期：2026-11-23
> 关联文档：`PROJECT_PLAN.md`、`AGENTS.md`

---

## 1. 架构目标与原则

1. **服务器权威**：规则、随机、计时、权限、胜负全部在服务端。客户端提交的是“我想做什么”，不是“世界应该变成什么样”。
2. **信息最小暴露**：每个玩家只收到自己的投影视图。完整状态永远不离开服务端。
3. **平台与游戏分离**：平台提供身份、房间、引擎、存储、实时、管理；游戏只提供纯领域逻辑和 UI。
4. **单实例优先**：第一阶段明确运行在单台机器、单个 Node 进程上；所有依赖单实例的假设写进文档，不偷偷依赖多实例能力。
5. **可替换的边界**：实时 Hub、限流器、调度器都定义窄接口；未来换 Redis/多实例时只替换实现。
6. **数据可恢复**：任何管理员的高风险操作都必须可预览、可审计、可回滚。
7. **渐进式复杂度**：没有真实压力前，不引入消息队列、微服务、CQRS、事件溯源等重型模式。

### 1.1 关键约束（必须记住）

- **不能部署到 Vercel/Netlify 等 Serverless 平台**：SQLite 需要持久磁盘，SSE 需要长连接，计时器/结算需要常驻进程。
- **SSE Hub、限流器、截止时间调度器都是进程内状态**：只支持单实例。横向扩容前必须替换。
- **数据库是唯一真相**：玩家提交、游戏状态、结算状态、暂停状态必须落库；进程内存不能作为唯一存储。重启后从 DB 恢复。
- **长期游戏只由管理员手动推进**：不按现实时间自动锁定或结算；`SETTLING`/`PAUSED` 必须落库，支持崩溃恢复。
- **Prisma 固定 7.10.1**：npm `latest` 当前指向 8.0.0-rc，禁止用 `@latest` 安装 Prisma。
- **认证使用 Better Auth 1.7.27**：P1 先做 SQLite/Prisma 7/游客 spike，失败按 §7.9 回退；不得同时维护两套认证。
- **所有游戏状态必须可 JSON 序列化**：禁止 Date、Map、Set、BigInt、类实例、函数进入 state/view。
- **动作处理必须短小**：事务内禁止网络请求、文件 IO、长时间计算。

---

## 2. 系统上下文

```
┌─────────────────────────────────────────────────────────────────┐
│                         浏览器（桌面/移动）                       │
│  Next.js 页面（RSC + Client Components）                          │
│  ├─ HTTP fetch：认证、房间、动作、视图                            │
│  └─ EventSource：/api/games/:id/stream（仅版本通知）              │
└───────────────┬─────────────────────────────────────────────────┘
                │ HTTPS / HTTP2
┌───────────────▼─────────────────────────────────────────────────┐
│                    反向代理（Caddy / Nginx）                      │
│  TLS、HTTP/2、SSE 不缓冲、请求体上限、基础限流                     │
└───────────────┬─────────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────────┐
│                 Next.js 16 单进程（Node 26）                      │
│                                                                  │
│  Route Handlers（薄应用层）                                       │
│        │                                                         │
│  Platform Services                                               │
│  ├─ auth/session      ├─ rooms         ├─ engine                │
│  ├─ realtime hub      ├─ scheduler     ├─ rate-limit            │
│  └─ audit             └─ db (Prisma)                            │
│        │                       │                                 │
│  Game Registry ──► Game Modules（纯逻辑 + UI）                    │
│        │                                                         │
└────────┼─────────────────────────────────────────────────────────┘
         │
┌────────▼──────────────┐        ┌──────────────────────────────┐
│  SQLite（WAL）         │        │  备份目录 / 异地对象存储（可选） │
│  data/youju.db        │◄───────│  每日 .backup + 迁移前快照      │
└───────────────────────┘        └──────────────────────────────┘
```

### 2.1 运行时假设

| 项目 | 假设 |
| --- | --- |
| 实例数 | 1 个 Next.js 进程 |
| 数据库 | 单个 SQLite 文件，WAL 模式 |
| 实时 | 进程内 EventEmitter + SSE |
| 定时 | 进程内 5 秒扫描 + DB 中的 `deadlineAt`（重启可恢复） |
| 文件存储 | 第一阶段无用户上传；日志走 stdout |
| 时区 | 服务器 UTC；界面固定 `Asia/Shanghai` 展示 |
| 反向代理 | 终止 TLS，透传 SSE，设置请求体上限 |

---

## 3. 分层与依赖方向

```
app/（路由、页面、Route Handler）
  ↓ 只能调用
platform/（服务、引擎、基础设施）
  ↓ 只能通过 contract + registry
games/（游戏模块）
```

**硬规则**：

1. `src/games/**` 不得 import `next/*`、`@prisma/*`、`@/platform/**`、`@/app/**`。
2. `src/games/*/rules/**`、`definition.ts`、`projection.ts` 不得 import React。
3. `src/platform/**` 不得 import 具体游戏（`@/games/cipher` 等），只能 import `@/games/contract`、`@/games/registry`、`@/games/shared/**`。
4. Route Handler 不写业务规则，只做：解析请求 → 鉴权 → 调用 service → 映射响应。
5. 数据库访问只出现在 `platform/**`，游戏模块不碰 Prisma。
6. 游戏 UI 只能通过平台提供的视图类型与组件渲染，不直接请求数据库或服务端内部 API。

依赖方向由 ESLint `no-restricted-imports` 强制（见 §12.2），代码评审也必须检查。

### 3.1 各层职责

| 层 | 职责 | 不负责 |
| --- | --- | --- |
| `app/` | 路由、页面组合、HTTP 语义、重定向、缓存头 | 规则、事务、持久化细节 |
| `platform/auth` | 会话、密码、当前用户、RBAC、限流挂钩 | 游戏身份/角色 |
| `platform/rooms` | 房间生命周期、座位、房主权限、开局 | 游戏内规则 |
| `platform/engine` | 加载/保存、事务、幂等、投影调用、状态版本 | 具体游戏规则 |
| `platform/realtime` | 订阅、广播版本信号、心跳、连接清理 | 传输业务状态/秘密 |
| `platform/scheduler` | 扫描截止时间、调用游戏 `onDeadline` | 替游戏决定规则 |
| `games/*` | 初始状态、动作校验、状态迁移、投影、胜负、结算 | 数据库、HTTP、会话、UI 框架 |

---

## 4. 目录结构

```text
D:\Game\Webgames\
├─ AGENTS.md
├─ ARCHITECTURE.md
├─ PROJECT_PLAN.md
├─ README.md
├─ package.json
├─ package-lock.json
├─ next.config.ts
├─ tsconfig.json
├─ eslint.config.mjs
├─ vitest.config.ts
├─ prisma7.config.ts
├─ .env.example
├─ .nvmrc
├─ .gitignore
│
├─ prisma/
│  ├─ schema.prisma
│  ├─ migrations/
│  └─ seed.ts                  # 仅开发数据；管理员用 CLI 创建
│
├─ public/
│  └─ ...                      # 静态资源、favicon、OG 图
│
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx
│  │  ├─ page.tsx              # 大厅首页
│  │  ├─ globals.css
│  │  ├─ not-found.tsx
│  │  ├─ error.tsx
│  │  ├─ (auth)/
│  │  │  ├─ login/page.tsx
│  │  │  └─ register/page.tsx
│  │  ├─ lobby/page.tsx
│  │  ├─ rooms/[code]/page.tsx
│  │  ├─ games/[gameType]/page.tsx
│  │  ├─ play/[gameId]/page.tsx
│  │  ├─ islands/
│  │  │  ├─ page.tsx
│  │  │  └─ [gameId]/page.tsx
│  │  ├─ me/page.tsx
│  │  ├─ admin/
│  │  │  ├─ layout.tsx
│  │  │  ├─ page.tsx
│  │  │  ├─ games/page.tsx
│  │  │  ├─ games/[gameId]/page.tsx
│  │  │  └─ audit/page.tsx
│  │  └─ api/
│  │     ├─ health/route.ts
│  │     ├─ auth/
│  │     │  ├─ guest/route.ts
│  │     │  ├─ register/route.ts
│  │     │  ├─ login/route.ts
│  │     │  ├─ logout/route.ts
│  │     │  └─ me/route.ts
│  │     ├─ rooms/
│  │     │  ├─ route.ts
│  │     │  └─ [code]/
│  │     │     ├─ route.ts
│  │     │     ├─ join/route.ts
│  │     │     ├─ leave/route.ts
│  │     │     ├─ ready/route.ts
│  │     │     └─ start/route.ts
│  │     ├─ games/[gameId]/
│  │     │  ├─ view/route.ts
│  │     │  ├─ actions/route.ts
│  │     │  └─ stream/route.ts
│  │     ├─ islands/
│  │     │  ├─ route.ts
│  │     │  └─ [gameId]/
│  │     │     ├─ route.ts
│  │     │     └─ days/[dayNumber]/submission/route.ts
│  │     └─ admin/
│  │        ├─ islands/route.ts
│  │        ├─ islands/[gameId]/days/[dayNumber]/
│  │        │  ├─ lock/route.ts
│  │        │  ├─ preview/route.ts
│  │        │  ├─ settle/route.ts
│  │        │  └─ rollback/route.ts
│  │        └─ audit/route.ts
│  │
│  ├─ components/
│  │  ├─ ui/                   # Button, Card, Dialog, Input, Badge, Tabs, Toast
│  │  ├─ layout/               # AppShell, TopNav, MobileNav, PageHeader
│  │  ├─ game/                 # GameShell, PlayerList, PhaseTimer, EventLog, ConnectionBadge
│  │  └─ admin/                # 结算预览、提交进度、确认对话框
│  │
│  ├─ games/
│  │  ├─ contract.ts           # 平台与游戏唯一共享契约（类型 + Zod）
│  │  ├─ registry.ts           # 服务端游戏注册表（只含逻辑）
│  │  ├─ ui-registry.tsx       # 客户端游戏 UI 注册表
│  │  ├─ shared/
│  │  │  ├─ rng.ts             # 可序列化、确定性的 PRNG
│  │  │  ├─ result.ts          # GameResult / 错误构造
│  │  │  └─ json.ts            # JSON 类型、可序列化断言
│  │  ├─ cipher/
│  │  │  ├─ definition.ts      # 实现 GameDefinition
│  │  │  ├─ schema.ts          # config/action/state 的 Zod schema
│  │  │  ├─ rules/             # 纯函数规则（phases, votes, win, ...）
│  │  │  ├─ projection.ts      # 按 viewer 投影
│  │  │  ├─ ui/GamePanel.tsx
│  │  │  └─ __tests__/
│  │  └─ archipelago/
│  │     ├─ definition.ts
│  │     ├─ schema.ts
│  │     ├─ rules/
│  │     ├─ projection.ts
│  │     ├─ ui/GamePanel.tsx
│  │     └─ __tests__/
│  │
│  ├─ platform/
│  │  ├─ auth/
│  │  │  ├─ password.ts
│  │  │  ├─ session.ts
│  │  │  ├─ current-user.ts
│  │  │  └─ guard.ts
│  │  ├─ db/
│  │  │  ├─ client.ts          # Prisma + better-sqlite3 adapter + 单例
│  │  │  └─ transaction.ts
│  │  ├─ engine/
│  │  │  ├─ create-game.ts
│  │  │  ├─ act.ts
│  │  │  ├─ settle.ts
│  │  │  ├─ project.ts
│  │  │  └─ serialize.ts
│  │  ├─ rooms/
│  │  │  ├─ service.ts
│  │  │  └─ codes.ts
│  │  ├─ realtime/
│  │  │  ├─ hub.ts             # 接口 + 进程内实现
│  │  │  └─ sse.ts             # ReadableStream 编码、心跳
│  │  ├─ scheduler/
│  │  │  └─ deadline.ts
│  │  ├─ rate-limit/
│  │  │  └─ limiter.ts
│  │  ├─ islands/
│  │  │  └─ service.ts
│  │  ├─ admin/
│  │  │  └─ service.ts
│  │  └─ audit/
│  │     └─ log.ts
│  │
│  ├─ lib/
│  │  ├─ api.ts                # 响应/错误信封、JSON 解析
│  │  ├─ errors.ts             # AppError + 错误码
│  │  ├─ time.ts               # now、时区格式化、倒计时
│  │  ├─ ids.ts                # 房间码、随机 ID
│  │  ├─ env.ts                # 环境变量 Zod 校验
│  │  ├─ logger.ts             # 结构化日志 + 脱敏
│  │  └─ cn.ts                 # className 合并
│  │
│  └─ generated/
│     └─ prisma/               # Prisma Client 产物（gitignore）
│
├─ tests/
│  ├─ setup.ts
│  ├─ helpers/
│  │  ├─ db.ts                 # 临时 SQLite + 迁移
│  │  ├─ auth.ts
│  │  └─ leak.ts               # 投影泄漏断言工具
│  ├─ integration/
│  │  ├─ auth.test.ts
│  │  ├─ rooms.test.ts
│  │  ├─ engine.test.ts
│  │  └─ settlement.test.ts
│  └─ e2e/                     # 可选 Playwright（P3 起）
│
├─ docs/
│  ├─ rules/
│  │  ├─ cipher.md             # 待创建
│  │  └─ archipelago.md        # 待创建
│  ├─ decisions/               # ADR
│  └─ ops.md                   # 部署/备份/恢复手册
│
└─ data/                       # 运行时 SQLite（gitignore，Docker volume）
```

### 4.1 为什么游戏 UI 也放在 `games/` 内

新增游戏时希望“一个目录 + 两处注册”即可完成。把 UI 放在游戏目录内，避免 `src/features/games/cipher` 与 `src/games/cipher` 两地分裂。通过子目录与 ESLint 规则保证 `rules/` 的纯净性；`ui/` 允许依赖平台 UI 组件，但禁止依赖服务端模块。

---

## 5. 游戏模块契约（草案）

> 以下为**目标接口**，P2 落地。先冻结形状，再实现游戏。所有类型必须是纯类型/纯函数，不依赖框架。

### 5.1 核心类型

```ts
// src/games/contract.ts
import type { z } from "zod";

export type GameMode = "quick" | "persistent";
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface GameMeta {
  id: string;                      // 稳定标识："cipher" | "archipelago"
  name: string;                    // 中文显示名
  description: string;
  modes: readonly GameMode[];      // 一款游戏可支持一种或两种模式
  players: { min: number; max: number };
  estimatedMinutes?: number;       // 快速游戏参考时长
  tags: readonly string[];
}

export interface PlayerRef {
  userId: string;
  seat: number;                    // 从 0 开始，稳定不变
  displayName: string;
}

export interface CreateGameInput {
  mode: GameMode;
  players: readonly PlayerRef[];   // 已按 seat 排序
  config: unknown;                 // 已通过 configSchema 校验
  seed: string;                    // 加密随机，创建时生成并持久化
  now: number;                     // epoch ms，由平台注入
}

export interface GameContext {
  now: number;                     // 平台时钟；游戏内禁止 Date.now()
}

export interface Viewer {
  kind: "player";
  userId: string;
  seat: number;
}
// 观战/管理员视图暂不实现；若实现必须使用独立类型，避免误用玩家投影。

export interface GameAction {
  actionId: string;                // 客户端 UUID，幂等键
  type: string;
  payload: JsonObject;             // 已通过 action schema 的结构校验
}

export interface Submission {
  userId: string;
  seat: number;
  payload: JsonObject;             // 已通过模块的 submission schema
  submittedAt: number;
}

export interface GameRuntimeStatus {
  phase: string;                   // 给 UI 展示的阶段标识/文案键
  deadlineAt: number | null;       // 平台用于调度与倒计时
  finished: boolean;
}

export interface GameOutcome {
  winnerSeats: readonly number[];
  reason: string;
  summary: JsonObject;             // 可公开的结算摘要
}

export type GameEventDraft =
  | { type: string; visibility: "public"; payload: JsonObject }
  | {
      type: string;
      visibility: "player";
      audienceUserId: string;
      payload: JsonObject;
    };

export interface StateChange<TState> {
  state: TState;
  events?: readonly GameEventDraft[];   // 用于审计/通知，不参与状态重建
  outcome?: GameOutcome;
}

export interface GameRuleError {
  code: string;                    // 稳定错误码，如 "NOT_YOUR_TURN"
  message: string;                 // 面向玩家的中文说明
  details?: JsonObject;
}

export type GameResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: GameRuleError };

export interface GameDefinition<TState, TView> {
  meta: GameMeta;
  stateVersion: number;            // 状态 schema 版本，从 1 开始
  configSchema: z.ZodType<unknown>;
  parseState(input: unknown): TState;

  create(input: CreateGameInput): TState;

  // 快速游戏：实时应用一个动作。纯函数，无 IO。
  act?(
    state: TState,
    action: GameAction,
    ctx: GameContext,
  ): GameResult<StateChange<TState>>;

  // 长期游戏：应用一天的全部提交。必须确定性（同 seed + 同输入 → 同结果）。
  settle?(
    state: TState,
    submissions: readonly Submission[],
    ctx: GameContext & { settlementSeed: string; dayNumber: number },
  ): GameResult<StateChange<TState>>;

  // 每个观察者单独调用；返回值必须是 JSON 可序列化对象。
  project(state: TState, viewer: Viewer): TView;

  // 平台用于写 DB 的冗余字段与调度。
  runtimeStatus(state: TState): GameRuntimeStatus;

  // 可选：阶段截止时间到达时推进（必须幂等，平台可能重复调用）。
  onDeadline?(state: TState, ctx: GameContext): GameResult<StateChange<TState>>;

  // 可选：状态 schema 升级。
  migrateState?(state: unknown, fromVersion: number): TState;
}

// 类型擦除后的平台视图；内部实现仍由 defineGame 保持强类型。
export interface AnyGameDefinition {
  meta: GameMeta;
  stateVersion: number;
  configSchema: z.ZodType<unknown>;
  parseState(input: unknown): unknown;
  create(input: CreateGameInput): unknown;
  act?(state: unknown, action: GameAction, ctx: GameContext): GameResult<StateChange<unknown>>;
  settle?(
    state: unknown,
    submissions: readonly Submission[],
    ctx: GameContext & { settlementSeed: string; dayNumber: number },
  ): GameResult<StateChange<unknown>>;
  project(state: unknown, viewer: Viewer): unknown;
  runtimeStatus(state: unknown): GameRuntimeStatus;
  onDeadline?(state: unknown, ctx: GameContext): GameResult<StateChange<unknown>>;
  migrateState?(state: unknown, fromVersion: number): unknown;
}

export function defineGame<TState, TView>(
  def: GameDefinition<TState, TView>,
): AnyGameDefinition; // 实现时校验 modes 与 act/settle 的一致性
```

**契约要求**：

- `meta.modes` 包含 `quick` 时必须实现 `act`；包含 `persistent` 时必须实现 `settle`。
- `create` 必须验证人数与配置；失败抛 `Error`（属于编程/配置错误，由平台转成 500/422，不应在正常操作中出现）。
- `act`/`settle` 不得抛异常表达“玩家操作非法”，必须返回 `{ ok: false }`。异常只用于不变量被破坏。
- `project` 必须对未知 viewer 抛错，不得返回完整状态。
- 所有返回对象必须只含 JSON 值；开发/测试环境由引擎做可序列化断言。

### 5.2 视图基础形状（约定）

平台壳需要少量通用字段。游戏视图应扩展：

```ts
export interface BaseGameView {
  gameId: string;
  gameType: string;
  revision: number;            // 平台注入，不由游戏维护
  phaseLabel: string;          // 展示文案
  deadlineAt: number | null;
  self: {
    seat: number;
    displayName: string;
    canAct: boolean;
  };
  players: Array<{
    seat: number;
    displayName: string;
    connected?: boolean;       // 平台补充；不来自游戏状态
    // 游戏公开状态（淘汰、分数等）由游戏追加
  }>;
  log: Array<{ at: number; text: string }>;  // 仅公共日志
  availableActions: Array<{ type: string; label: string }>; // 仅提示，非授权
}
```

`revision`、`connected` 由平台在返回前合并，游戏模块不需要知道连接状态。`availableActions` 是 UI 提示，服务端仍独立校验。

> **实现状态（2026-11-26）**：`availableActions` 尚未在 `demo-quick` 投影中实现；UI 临时用 `turnSeat + pendingCard` 推导。正式字段在正式游戏接入前补齐。见 `docs/decisions/p4-available-actions.md`。

### 5.3 注册表

```ts
// src/games/registry.ts（服务端）
import type { AnyGameDefinition } from "./contract";
import { cipher } from "./cipher/definition";
import { archipelago } from "./archipelago/definition";

const definitions: Record<string, AnyGameDefinition> = {
  cipher,
  archipelago,
};

export function getGameDefinition(gameType: string): AnyGameDefinition { /* 未注册则抛错 */ }
export function listGameDefinitions(): AnyGameDefinition[] { /* 按展示顺序 */ }
```

```tsx
// src/games/ui-registry.tsx（客户端）
"use client";
import type { ComponentType } from "react";

export const gamePanels: Record<string, ComponentType<{ gameId: string }>> = {
  cipher: CipherPanel,
  archipelago: ArchipelagoPanel,
};
```

新增游戏步骤：新建目录 → 实现契约 → 服务端注册 → 客户端注册 → 写规则文档 → 写测试。**不修改引擎。**

### 5.4 随机性与时间

- 游戏内禁止 `Math.random()`、`Date.now()`、`new Date()`。
- 初始 `seed` 由平台用 `crypto.randomUUID()` 生成，写入 `Game.seed`。
- 游戏状态内维护可序列化的 PRNG 状态，例如 `{ seed: string; counter: number }`。
- `src/games/shared/rng.ts` 提供纯函数：`nextFloat(rng) → { value, next }`，基于 `seed + counter` 的确定性哈希；同状态必得同结果。
- 长期游戏使用 `GameDay.settlementSeed`，在**锁定**时生成并持久化；预览与正式结算使用同一 seed，因此“预览即结果”。
- 平台传入 `now`；所有截止时间比较使用它，避免测试与部署环境时钟差异。

### 5.5 状态版本与迁移

- `Game.schemaVersion` 记录状态结构版本；`Game.revision` 记录业务版本（每次成功变更 +1）。
- 加载时：`schemaVersion < def.stateVersion` → 调用 `def.migrateState(raw, fromVersion)` → 校验 → 写回。
- 迁移必须在测试中覆盖“旧版本样例 → 新版本”的路径。
- 不允许在没有迁移函数的情况下直接改 state 结构。
- 数据库迁移（Prisma）与游戏状态迁移是两个独立概念，不得混淆。

### 5.6 动作处理流水线（快速游戏）

```
POST /api/games/:gameId/actions
  ① 认证 → userId
  ② Zod 解析信封（actionId、type、payload 大小限制）
  ③ 限流（用户 + 对局）
  ④ prisma.$transaction:
       a. 加载 Game + GamePlayer，校验对局存在、ACTIVE、actor 是成员
       b. 若 (gameId, actionId) 已存在 → 返回当前视图（幂等短路）
       c. def.parseState(game.state)
       d. def.act(state, action, { now })
       e. 失败 → 422，不写任何状态
       f. 成功 → 序列化新 state
       g. 条件更新：UPDATE ... WHERE id = ? AND revision = ?（防御并发）
       h. 插入 GameAction（唯一键兜底幂等）
       i. 若 outcome → 更新 status/finishedAt/finalRank
       j. 更新 runtimeStatus 的 deadlineAt/phase 冗余列
  ⑤ 事务提交后：hub.publish(`game:${id}`, { revision })
  ⑥ 返回 200 + 操作者投影视图（或仅 revision，由客户端拉取）
```

**关键决策：动作是“意图”，不是“状态补丁”**。服务端总是基于最新状态应用动作，不要求客户端版本匹配。客户端基于过期视图点击时，由规则本身决定是否合法（例如投票通常仍合法；抢座位则后到者失败）。这样避免多人同时投票时大量 409。`revision` 只用于通知、缓存与调试。

**幂等**：成功应用的动作写入 `GameAction`，`(gameId, actionId)` 唯一。重复请求直接返回当前视图，不重复应用。失败的动作不写幂等记录（重试会重新校验，仍无副作用）。

**事务边界**：SQLite 写事务串行化；动作计算必须毫秒级。禁止在事务内发送 SSE、写文件、调用网络。

### 5.7 长期游戏状态机与结算流水线

> P3 详细设计提案：`docs/decisions/p3-persistent-game-design.md`（待审查；本节的长期游戏模型为设计目标，尚未实现）。

**状态机（GameDay）**

```
OPEN ──pause──► PAUSED ──resume──► OPEN
OPEN ──lock───► LOCKED ──pause──► PAUSED ──resume──► LOCKED
LOCKED ──begin──► SETTLING ──apply──► SETTLED
SETTLING ──fail / 超时 / 崩溃恢复──► LOCKED
SETTLED ──rollback──► LOCKED
```

- `OPEN`：接受玩家提交。
- `LOCKED`：提交冻结，可预览、可暂停、可开始结算。
- `SETTLING`：结算进行中；只读；不能提交、暂停或再次开始结算。
- `SETTLED`：结算完成；创建下一天 `OPEN`。
- `PAUSED`：只能从 `OPEN`/`LOCKED` 进入；`pausedFrom` 记录暂停前状态。暂停期间拒绝提交、锁定、预览、结算；恢复后回到 `pausedFrom`。`SETTLING`/`SETTLED` 不能暂停。

**为什么暂停放在 GameDay 而不是 Game**：长期游戏的推进单位是游戏日；暂停当前日即可阻止一切推进。`Game` 保持 `ACTIVE`，避免两套状态机叠加。所有长期操作先检查“当前游戏日是否 PAUSED”。

**字段（GameDay）**：`status`、`pausedFrom`、`pausedAt`、`pausedById`、`settleAttemptId`、`settleStartedAt`、`settledAt`、`settledById`、`settlementSeed`、`report`、`settleError`、`rolledBackAt`。

**结算流水线（事务保护 + 可重试 + 崩溃恢复）**

```
① 锁定 lock
   - 校验 ADMIN；day 必须 OPEN（重复 lock 幂等返回）
   - 生成并持久化 settlementSeed（若尚未生成）
   - day: OPEN → LOCKED、lockedAt；审计 DAY_LOCKED
   - 此后拒绝提交

② 预览 preview
   - 校验 ADMIN；day 必须 LOCKED
   - 读取每人最新有效提交（invalidatedAt IS NULL 的最大 revision）
   - 在内存中调用 def.settle(state, submissions, { settlementSeed, dayNumber })
   - 返回变化摘要、非法提交、previewHash；不写游戏状态
   - 可重复执行；不改变 day 状态

③ 开始结算 beginSettle（短事务，先提交）
   - 校验 ADMIN；day 必须 LOCKED
   - 生成 settleAttemptId；day: LOCKED → SETTLING
   - 写 settleStartedAt、settledById；审计 SETTLE_BEGIN
   - 提交：玩家看到“结算中”，所有写操作被拒绝
   - 若 day 已是 SETTLING：返回 409（正在结算），不允许并发

④ 计算 compute（事务外）
   - 读取 Game 状态快照 + 提交副本 + seed
   - 调用 def.settle（纯函数，确定性）
   - 得到 nextState、outcome、report、previewHash
   - 此阶段不持数据库写锁；计算失败进入 ⑤

⑤ 应用 applySettle（单事务）
   - 校验 day 仍为 SETTLING 且 settleAttemptId 匹配
   - 校验 Game.revision 与预览时一致、previewHash 匹配
   - 写 GameSnapshot（结算前完整状态，label=before-day-N）
   - 更新 Game.state / revision / schemaVersion / status / outcome / deadlineAt / phase
   - day: SETTLED、settledAt、settledById、report
   - 创建下一天 GameDay（OPEN）
   - 审计 SETTLE_APPLIED（含 attemptId、previewHash、revision 变化）
   - 提交后通知所有玩家

⑥ 失败 failSettle（短事务）
   - 计算失败或 apply 事务抛错后调用
   - day: SETTLING → LOCKED；记录 settleError、失败时间
   - 审计 SETTLE_FAILED（错误码、attemptId）
   - 玩家提交仍保留；管理员可重新预览/结算
   - 重试使用同一 settlementSeed，结果确定且可复现

⑦ 崩溃恢复（启动时）
   - 扫描 status=SETTLING 的 GameDay
   - 全部恢复为 LOCKED，记录 interruptedAt 与审计 SETTLE_INTERRUPTED
   - 不自动应用未完成结算；管理员重新预览/结算
   - applySettle 是单事务：要么完全提交（SETTLED），要么完全回滚（仍 SETTLING），不存在半个状态
```

**幂等与并发**

- `settleAttemptId` 标识一次结算尝试；同一 attempt 重复 `apply` 返回已有结果（若已 SETTLED），不重复推进。
- 不同 attempt 在 `SETTLING` 期间并发 → 409。
- `previewHash` = `gameType + gameId + dayNumber + settlementSeed + stateRevision + 有效提交版本摘要`。预览后任何输入变化都会导致 apply 拒绝，要求重新预览。
- `lock` / `pause` / `resume` 重复调用返回当前状态（幂等）或 409，并写审计。

**回滚（MVP 限制）**

- 仅允许回滚“最近一次 SETTLED、且之后没有新的 SETTLED 日”的游戏日。
- 事务：
  1. 读取该日之前的 `GameSnapshot`（before-day-N），校验 revision/schemaVersion。
  2. 恢复 `Game` 的 state/revision/schemaVersion/status/outcome/deadlineAt/phase。
  3. 该日：`status=LOCKED`、`rolledBackAt=now`；保留 settledAt/report 作为历史（重新结算时覆盖）。
  4. 若下一天已创建且为 `OPEN`：把其已有提交标记 `invalidatedAt`（软作废，不物理删除），下一天保持 `OPEN`，通知玩家重新提交。
  5. 若下一天已 `SETTLED`：禁止回滚（先回滚更晚的日，或人工处理）。
  6. 审计 `ROLLBACK_APPLIED`（原因、快照 ID、受影响提交数）。
- 回滚后该日可重新预览/结算；不物理删除任何提交或历史。

**暂停/恢复**

- `pause`：仅 `OPEN`/`LOCKED`；记录 `pausedFrom`、`pausedAt`、`pausedById`；审计 `DAY_PAUSED`。
- `resume`：`PAUSED → pausedFrom`；清空暂停字段（保留审计）；审计 `DAY_RESUMED`。
- 暂停期间只读；倒计时/截止时间暂停（如果展示）。

### 5.8 时间推进与截止时间（可选）

- 长期游戏**不依赖现实时间自动结算**。锁定、预览、结算全部由管理员手动触发。
- 可选 `deadlineAt` 只用于 UI 提示或提醒，不自动改变状态；管理员可以忽略。
- 快速游戏的阶段倒计时如果需要自动推进，才使用进程内调度器：
  - 状态变更后把 `runtimeStatus().deadlineAt` 写入 `Game.deadlineAt`（可索引列）；
  - 每 5 秒查询 `status=ACTIVE AND deadlineAt <= now`，调用 `def.onDeadline`；
  - 内存锁 + 数据库条件更新避免重复推进；
  - 重启后从 DB 恢复，不依赖内存计时器；
  - `onDeadline` 必须幂等。
- 第一阶段不实现“按现实时间自动结算长期游戏”。

### 5.9 房间生命周期（Lobby，P2-A 更新）

```
LOBBY ──start──► IN_GAME ──game finished──► FINISHED ──close──► CLOSED
   │                                          │
   └────close────────────────────────────────► CLOSED
                                              │
                                              └──host rematch──► IN_GAME（新 Game）
```

- `RoomStatus` 为 `LOBBY | IN_GAME | FINISHED | CLOSED`。
- `LOBBY`：可加入、离开、聊天、房主关闭、房主开局。
- `IN_GAME`：禁止加入/离开/再次开局/关闭；保留房间聊天；成员可读。
- `FINISHED`：默认只读；禁止加入/离开/start/发送聊天；房主可以关闭，或通过 `POST /api/rooms/:code/rematch` 开新局（2026-11-27 增补；复用当前成员/座位，旧 Game 保留，Room 指向新 Game）。
- `CLOSED`：P1 行为保持；成员可只读历史，禁止加入/聊天。
- 房主离开：仅 `LOBBY` 按 `joinedAt ASC, id ASC` 转移；`IN_GAME/FINISHED` 不允许离开。
- 关闭房间不删除成员或聊天；`closedAt` 记录时间，`version` 递增。
- 开局/结束/rematch 必须由服务端事务完成；房间只保存 `gameId/gameType`，不保存游戏状态。
- rematch 无 schema 变更；旧 Game 保留但失去 Room 反向关系，旧局 URL 仍可访问，`roomCode=null` 时 UI 返回大厅；不做旧局历史列表。
- 8 位 Crockford Base32 房间码，唯一约束 + 冲突重试；不信任客户端 hostId。

### 5.10 P2-A 游戏引擎实现状态（2026-11-23）

- 契约：`src/games/contract.ts`；`defineGame` 校验 quick→act、persistent→settle。
- 注册表：`src/games/registry.ts`；平台通过 `gameType` 查找，不写游戏分支。
- 确定性 RNG：`src/games/shared/rng.ts`；状态内 counter，禁止 `Math.random()`。
- 持久化：`Game / GamePlayer / GameAction`（迁移 `20261123131755_p2a_engine`）。
- 开局：`POST /api/rooms/:code/start`，事务内完成房主/状态/人数/配置校验、玩家快照、Game 创建、`Room IN_GAME`；`gameId` 唯一 + 条件更新；重复请求幂等。
- 再来一局：`POST /api/rooms/:code/rematch`，仅 FINISHED 房主；事务内复用当前成员/座位与上一局 gameType/config，创建新 Game，Room 条件更新回 `IN_GAME`；旧 Game 保留、旧局 URL 可访问；无 schema 变更。
- Action：`POST /api/games/:gameId/actions`；actor 来自 Session + `GamePlayer`；`(gameId, actionId)` 幂等，`(gameId, seq)` 保序，revision 乐观并发；成功后才写库并发布 SSE。
- 投影：`GET /api/games/:gameId`；每个玩家单独 `project`，只返回视图、玩家公开快照与 outcome，绝不返回 `Game.state`。outcome 视为公开结算信息，游戏不得在其中放入未公开秘密。
- 结束：Action 产生 outcome 或 runtime finished 时，同一事务将 Game/Room 置 FINISHED；事务提交后广播。
- SSE：`GET /api/games/:gameId/stream` 只发 `ready` / `game.updated` / 心跳，不发送 state/投影。
- 范围：P2-A 不实现放弃对局、管理员强制终止、长期游戏 `GameDay/Submission/GameSnapshot`；这些留到后续阶段。

### 5.11 P2-B 示例游戏与对局 UI（2026-11-24）

- 游戏：`demo-quick`「暗牌竞速」，4～6 人、3 轮；每人 3 张私有手牌，每轮最高牌获胜。
- 规则文档：`docs/rules/demo-quick.md`。
- 游戏 UI 位于 `src/games/demo-quick/ui/`；页面 `/games/:gameId` 只传 gameId，状态由客户端 API 拉取。
- 房间页房主可通过 `GET /api/games` 获取快速游戏元数据，再调用 `POST /api/rooms/:code/start` 开局。
- 对局页读取 `GET /api/games/:gameId` 投影，通过 Action API 出牌，SSE 只接收 revision 信号。
- 未新增数据库迁移；未实现长期游戏、观战、匹配、排行、放弃对局。

---

## 6. 实时通信（SSE）

### 6.1 端点与鉴权

```
GET /api/games/:gameId/stream      # 对局版本通知
GET /api/rooms/:code/stream        # 房间成员/状态/聊天信号
```

- 使用会话 Cookie 鉴权（EventSource 不能自定义 header）。
- 对局流：校验当前用户是该局玩家；否则 403。
- 房间流：校验当前用户是房间成员；游客也可连接。
- 返回 `text/event-stream`，`Cache-Control: no-store, no-transform`，`X-Accel-Buffering: no`。
- `export const runtime = "nodejs"; export const dynamic = "force-dynamic";`

### 6.2 事件格式

```
retry: 3000

event: ready
data: {"gameId":"...","revision":12}

event: game.updated
id: 13
data: {"gameId":"...","revision":13,"status":"ACTIVE"}

event: room.updated
data: {"code":"ABCD-EFGH","version":4}

event: room.chat
data: {"code":"ABCD-EFGH","messageId":"..."}

event: room.chat.deleted
data: {"code":"ABCD-EFGH","messageId":"..."}

event: room.closed
data: {"code":"ABCD-EFGH"}

: ping
```

- **SSE 只发送“版本/信号已变化”，不发送状态、秘密或聊天正文。** 客户端收到后调用对应 GET 接口拉取自己的投影/最近消息。
- `id` 使用 revision/version；客户端断线重连后不依赖服务端重放，直接重新拉取。
- 心跳每 15 秒，防止代理断开空闲连接。
- 初始 `ready` 事件让客户端确认连接成功。
- 房间关闭：发送 `room.updated`（status=CLOSED）与 `room.closed`，随后服务端关闭该连接；客户端显示只读关闭状态。

### 6.3 Hub 设计

```ts
interface RealtimeHub {
  publish(channel: string, event: { type: string; data: JsonObject }): void;
  subscribe(channel: string, listener: (event) => void): () => void;
  connectionCount(): number;
}
```

- 进程内实现：`Map<string, Set<Listener>>`，挂在 `globalThis` 上，避免 Next dev 热重载产生多个实例。
- 每用户每局/房间最多 2 个并发连接；全局上限可配置（默认 500）。
- `request.signal` abort、流 `cancel()` 双路径清理，防止泄漏。
- 发布必须在数据库事务提交之后，避免“通知了但回滚了”。
- 房间频道 `room:<code>`；禁止跨房间广播。

### 6.4 客户端行为

- 进入对局页：先 `GET /api/games/:gameId`，再建立 SSE。
- 进入房间页：先 `GET /api/rooms/:code` 与最近消息，再建立 `GET /api/rooms/:code/stream`。
- 收到 `room.updated`/`room.chat`/`room.chat.deleted` → 重新拉取房间详情/消息；并发请求去抖（最多一个在途）。
- 收到 `room.closed` → 显示关闭只读状态，禁用加入/聊天/关闭按钮，关闭 EventSource。
- `visibilitychange` 恢复可见时主动拉取一次。
- 断线显示“重连中”，不阻塞本地只读浏览；提交失败提示刷新。
- 不做乐观状态变更；只做按钮 loading/禁用。

---

## 7. 认证、会话与授权

### 7.1 认证方案评估与结论

第一阶段的技术栈是 Next.js 16 + React 19 + Prisma 7 + SQLite。认证需求不是“标准邮箱登录”那么简单：

- 游客一键进入快速游戏；
- 注册用户使用邮箱 + 密码；
- 注册可受邀请码约束；
- 管理员 RBAC；
- SSE（EventSource）复用 Cookie 会话；
- 游客后续注册时需要迁移已有对局数据。

**评估结论：采用 Better Auth 1.7.27，不自建完整认证栈。**

| 维度 | 自建薄层 | Better Auth | Auth.js |
| --- | --- | --- | --- |
| 与当前栈的兼容声明 | 完全可控 | peer 明确支持 Next 16 / React 19 / Prisma 7 / Vitest 5 | npm `latest` 仍是 4.x；v5 需额外确认 |
| 邮箱密码注册/登录 | 自己写 | 内置 | Credentials 需自己写注册 |
| 游客身份 | 自己写 | 官方 `anonymous` 插件，支持后续 link | 无内置等价能力 |
| Session / Cookie / Origin 校验 | 自己写 | 内置 | 内置（数据库 session 需 adapter） |
| 限流 | 自己写 | 内置基础限流 | 无 |
| 数据库 schema | 完全自定义 | CLI 生成，需审查与扩展 | adapter 固定模型，需扩展 |
| 安全责任 | 全部在自己 | 框架负责核心流程，仍需正确配置 | 框架负责核心流程 |
| 主要风险 | 细节写错（会话固定/CSRF/哈希） | CLI 改写 schema、升级耦合、游客迁移 | 版本与模型约束 |

选择 Better Auth 的理由：它同时覆盖了本项目最特殊的两个需求（游客、邮箱密码），且官方支持 SQLite/Prisma 7；继续自建会把会话固定、CSRF、密码哈希、限流等高风险细节全部压在个人项目上。Auth.js 的 v5 仍需要确认版本稳定性，且没有官方游客能力。

**P1 必须先做集成验证（spike）**：

1. Better Auth 1.7.27 + Prisma 7.10.1 + SQLite + `@prisma/adapter-better-sqlite3` 的注册/登录/登出。
2. `anonymous` 插件：游客创建、设置昵称、后续邮箱注册时的 `onLinkAccount` 数据迁移。
3. 邀请码：注册前置校验（包装 signUp 或 database hook）。
4. `role` / `status` 扩展字段与 `auth.api.getSession()` 返回。
5. session token 的存储方式与密码哈希算法；不满足安全基线时配置或记录风险。
6. SSE Route Handler 中通过 Cookie 获取 session。

若 spike 出现无法绕过的阻断（SQLite adapter、匿名迁移、schema 冲突），回退到 §7.9 的自建薄层方案，并写 ADR 记录原因。**不允许在未验证的情况下同时维护两套认证。**

### 7.2 账号类型

| 类型 | 创建方式 | 能力 | 数据保留 |
| --- | --- | --- | --- |
| 游客（`isAnonymous=true`） | 昵称一键创建，Better Auth `anonymous` 插件 | 快速游戏、浏览、房间文字聊天 | 30 天无活动可清理 |
| 注册用户 | 邮箱 + 密码 + 有效邀请码 | 全部（含长期游戏） | 长期 |
| 管理员 | 注册用户 + `role=ADMIN`（CLI 提升） | 管理后台、邀请码管理 | 长期 |

- **初期不开放公开注册**；注册必须提供有效邀请码。
- 管理员可以生成、撤销邀请码，并设置使用次数；邀请码使用次数在事务内占用。
- 显示名使用 Better Auth `User.name`；游客创建时写入玩家输入的昵称。
- 游客可后续注册；`onLinkAccount` 必须在事务内迁移 `GamePlayer`、`GameAction`、`Submission` 等 `userId` 外键，失败时抛错以保留匿名用户，不静默丢数据。
- 管理员账号不由公开注册产生；用 CLI 脚本提升/创建。
- 长期游戏要求 `isAnonymous=false`；快速游戏允许游客。
- 游客不能访问长期游戏、管理接口或其他明确要求注册的功能。
- `User.status` 由平台扩展：`ACTIVE | SUSPENDED | DELETED`；封禁时删除该用户全部 session。

### 7.3 认证流程

| 流程 | 实现 |
| --- | --- |
| 游客 | `auth.api.signInAnonymous()` → 更新 `name` 为昵称 → 建立 session |
| 注册 | 预占邀请码（独立事务）→ Better Auth `signUpEmail` → 成功标记 consume / 失败 release |
| 登录 | Better Auth `signInEmail`；统一错误提示 |
| 登出 | Better Auth `signOut`；删除当前 session |
| 当前用户 | `auth.api.getSession({ headers })`；额外检查 `status=ACTIVE` |
| 游客升级 | Better Auth `onLinkAccount` → 平台事务迁移数据 → 成功后库才删除匿名用户 |
| 管理员 | 登录后检查 `role=ADMIN`；管理 API 再校验 TOTP + verified 行；敏感操作审计 |
| 管理员 2FA | Better Auth `twoFactor`；启用后登录需 TOTP/恢复码；未绑定只能访问 `/admin/security`；重置走 CLI |
| 邀请码管理 | 管理员生成/撤销/设置次数；写审计；使用情况可查 |

- Better Auth 挂载在 `/api/auth/[...all]`；平台的注册/游客包装端点放在 `/api/auth/guest`、`/api/auth/register`，内部调用 Better Auth API。
- 所有自定义端点仍必须走平台限流与错误映射，不能绕过。
- 不使用 Better Auth 的 impersonation（管理员模拟用户）功能。

#### 7.3.1 邀请码事务边界（不能假设同一事务）

Better Auth 的注册写入使用它自己的 adapter，**不能把 `auth.api.signUpEmail` 放进我们的 Prisma 事务**。采用两阶段预占：

1. **reserve（单事务）**：
   - 读取邀请码，校验未撤销、未过期、`usedCount < maxUses`；
   - 用条件更新原子占用：`UPDATE ... WHERE id=? AND revokedAt IS NULL AND usedCount < maxUses AND (expiresAt IS NULL OR expiresAt > now)`；
   - 插入 `InviteRedemption`，`status=PENDING`、`email`、`expiresAt=now+15min`；
   - 提交。任何一步失败都不占用次数。
2. **Better Auth 注册**：在事务外调用 `signUpEmail`；此时已预占一个名额，但用户尚未创建。
3. **consume（单事务）**：注册成功后按 userId 标记 `CONSUMED`；失败只记录日志，**不回滚已创建的用户**，也不释放名额（避免超额）。
4. **release（单事务）**：注册失败时标记 `RELEASED` 并 `usedCount - 1`；只有 `PENDING` 状态可释放，防止重复扣减。
5. **过期清理**：注册前/邀请码列表时释放超过 15 分钟仍为 `PENDING` 的预占；释放前先查该邮箱是否已有用户——有则按 `CONSUMED` 处理，避免“用户已创建但 consume 前崩溃”导致名额被释放、超额使用。
6. **撤销语义**：撤销立即阻止新的预占；已预占的 15 分钟窗口内仍允许完成注册，避免用户注册中途被抢走名额。需要立即停止时，同时封禁/关闭注册入口。

并发安全由“条件 `usedCount` 更新 + SQLite 单写事务 + 状态检查”保证，不依赖内存计数。

#### 7.3.2 游客升级事务语义

- Better Auth 的 `onLinkAccount` 在创建新账号/会话之后、删除匿名用户之前调用；**回调成功返回后** Better Auth 才会删除匿名用户。
- 平台回调 `runGuestLinkMigration` 必须在**一个 Prisma 事务**内：
  1. 检查是否已有 `GuestLink` 记录（幂等；重复请求直接返回）；
  2. 迁移匿名用户的房间/游戏外键：`Room.hostId`、`RoomMember.userId`、`ChatMessage.userId/deletedById`、`Game.createdById`、`GamePlayer.userId`、`GameAction.actorId`、`InviteRedemption.userId`；唯一约束冲突必须抛错回滚。
  3. 插入 `GuestLink`（`anonymousUserId`、`newUserId`、`COMPLETED`）；
  4. 写审计。
- 任一步失败：抛出异常，事务回滚，`onLinkAccount` 失败，Better Auth 保留匿名用户与全部数据；不能吞错返回成功。
- 冲突处理：迁移步骤必须处理目标用户已有同唯一键数据的情况（合并或明确拒绝并抛错）；拒绝时保留匿名用户。
- 迁移成功但 Better Auth 删除匿名用户失败：两个账号都存在，数据已复制/转移；通过 `GuestLink` 与审计可识别，重试幂等，不重复迁移。
- 测试必须模拟“迁移步骤抛错”，断言 `GuestLink` 未写入、匿名用户/测试数据仍在；同时测试重复调用幂等。

### 7.4 会话与密码安全（方案 A：接受 Better Auth 默认存储）

**已确认（2026-11-23）**：接受 Better Auth 1.7.27 默认 Session Token 存储，不实现自定义 Session Adapter，不回退自建认证层。

- **有效期**：Session 7 天（`expiresIn: 604800`），刷新周期 1 天。
- **Secret 独立**：`BETTER_AUTH_SECRET` 只存在于服务器环境/密钥管理，不写入数据库、不提交 Git、不输出日志。
- **数据库文件权限**：生产必须限制为运行用户可读写（Linux `600`/目录 `700`）；备份目录同样限制。
- **备份**：必须加密；备份存放位置与数据库服务器分离；备份密钥与数据分离。
- **撤销能力**：
  - 当前设备登出（Better Auth sign-out）；
  - 当前用户全部 Session 失效（删除该用户全部 session）；
  - 管理员撤销指定用户全部 Session（写审计）。
- **Secret 轮换**：
  1. 生成新 secret；
  2. 更新环境变量并重启；
  3. 旧 Cookie 因签名失效；
  4. 显式删除全部 Session（`scripts/revoke-all-sessions`），强制所有用户重新登录；
  5. 旧 TOTP secret/恢复码因加密密钥变化不可用，管理员需用 `admin:reset-2fa` 清除后重新绑定；
  6. 记录操作时间与影响范围。
- **Cookie**：开发环境已验证 HttpOnly、SameSite=Lax、Path=/、Max-Age；P4 HTTPS 正式部署必须开启并实测 `Secure`。
- **TOTP**：管理员管理 API 已强制要求 TOTP（Better Auth `twoFactor` 插件）；未绑定管理员只能访问 `/admin/security`。恢复码加密存储、只展示一次并一次性消费；每次登录都验证，不使用信任设备。生产管理员绑定待验收。
- **接受的风险**：Session token 在数据库中为明文；Cookie 为 `token.signature`，仅数据库泄露不足以伪造 Cookie；数据库 + secret 同时泄露时会话可被接管。通过上述权限、备份、secret 管理和撤销能力补偿。
- 禁止在日志、错误、审计中记录密码、哈希、session token、Cookie。
- 密码长度 10～128；不强制特殊字符，但提示强度。
- 登录失败统一提示“邮箱或密码不正确”，不泄露账号是否存在。

### 7.5 授权

- `requireUser()`：无会话 → 401；`status !== ACTIVE` → 401 + 清 Cookie。
- `requireRegistered()`：长期游戏要求 `isAnonymous=false`。
- `requireAdmin()`：`role !== ADMIN` → 403；`twoFactorEnabled !== true` 或缺少 `verified=true` 的 `TwoFactor` 行 → 403 `TOTP_SETUP_REQUIRED`。
- `requireAdminIdentity()`：只要求 ACTIVE + ADMIN，允许未绑定 TOTP；仅用于 `/admin/security` 首次绑定。
- 资源级校验在每个 service 内完成，不依赖路由中间件：
  - 房间操作：必须是成员/房主。
  - 对局动作：必须是 `GamePlayer`。
  - 长期提交：必须已加入该长期游戏且当前日 OPEN。
  - 管理操作：ADMIN + 审计。
- **客户端传来的 userId、seat、role、gameType 一律不可信**；只从会话与数据库读取。
- SSE 路由同样必须调用 `getSession` 并校验对局成员身份；不能只依赖连接时的页面状态。

### 7.6 CSRF / XSS / 点击劫持

- 依赖 Better Auth 的 Origin/CSRF 校验；平台自定义 mutation 仍校验 `Origin` 与 `APP_URL` 同源。
- 所有非 GET 平台 API 要求 `Content-Type: application/json`。
- 不使用 `dangerouslySetInnerHTML`；聊天/昵称按纯文本渲染。
- 响应头：`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`、`Permissions-Policy` 最小化。
- CSP：游局公开前用 nonce 或 hash 方案；在此之前至少 Report-Only 或基础安全头。

### 7.7 房间文字聊天

- 仅房间成员可读/写；游客可以聊天。
- 纯文本：长度 ≤ 500 字符，去除控制字符，禁止 HTML。
- 限频：每用户每 10 秒最多 5 条；超限返回 429。
- 管理员可以软删除消息（`deletedAt`），并写 `AdminAuditLog`。
- 不提供公共聊天室、私信、好友、图片/文件上传。
- SSE 只发 `chat.created` 信号与房间版本，不推送消息正文；客户端通过 API 拉取最近消息。这样避免把不该看到的内容推给非成员。
- 消息保留 30 天（可配置），清理脚本需可审计。

### 7.8 限流（进程内滑动窗口）

| 操作 | 维度 | 建议阈值 |
| --- | --- | --- |
| 游客创建 | IP | 5 / 小时 |
| 注册 | IP | 3 / 小时 |
| 登录 | IP + 账号 | 10 / 15 分钟（IP），10 / 小时（账号） |
| 建房 | 用户 | 5 / 小时 |
| 加入房间 | 用户 + IP | 20 / 分钟 |
| 游戏动作 | 用户 + 对局 | 30 / 分钟 |
| 长期提交 | 用户 + 游戏 | 10 / 分钟 |
| SSE 连接 | 用户 + 对局 | 2 并发 |
| 管理操作 | 用户 | 按端点 1 / 5 分钟至 120 / 分钟；见 P4-2.4.2 |

- Better Auth 自带的基础限流与平台限流可以叠加，不冲突。
- 只信任来自已配置反向代理的 `X-Forwarded-For`；否则使用 socket 地址。
- 限流状态在内存中，重启后清空；这是单实例假设的一部分。
- 被限流返回 429 + `Retry-After`。

### 7.9 回退方案（自建薄层）

仅在 Better Auth spike 失败时启用：

- `User` 表增加 `passwordHash`；`Session` 表存 `tokenHash`；
- token 32 字节随机，Cookie 存原文，DB 存 SHA-256；
- argon2id（`@node-rs/argon2`），参数按 OWASP 基线；
- 自带会话轮换、登出、封禁失效；
- 自定义 Origin 校验 + 限流；
- 必须补齐与 Better Auth 方案相同的测试覆盖。

回退方案不是默认路线，不得与 Better Auth 并行运行。

---

## 8. 数据库设计（初步）

### 8.1 Prisma schema 草案

> Prisma 7 + SQLite。SQLite 从 Prisma 6.2 起支持 `Json`/`enum`。若实际生成遇到 provider 限制，回退为 `String` 存 JSON 文本 + Zod 解析（见 §8.4）。

```prisma
generator client {
  provider = "prisma-client"
  output   = "../src/generated/prisma"
}

datasource db {
  provider = "sqlite"
}

enum Role {
  PLAYER
  ADMIN
}

enum UserStatus {
  ACTIVE
  SUSPENDED
  DELETED
}

enum RoomStatus {
  LOBBY
  IN_GAME
  FINISHED
  CLOSED
}

enum GameMode {
  QUICK
  PERSISTENT
}

enum GameStatus {
  ACTIVE
  FINISHED
}

enum DayStatus {
  OPEN
  LOCKED
  SETTLING
  SETTLED
  PAUSED
}

model User {
  id            String     @id
  name          String
  email         String     @unique
  emailVerified Boolean    @default(false)
  image         String?
  isAnonymous   Boolean?   @default(false)   // Better Auth anonymous 插件
  role          Role       @default(PLAYER)  // 平台扩展
  status        UserStatus @default(ACTIVE)  // 平台扩展
  createdAt     DateTime   @default(now())
  updatedAt     DateTime   @updatedAt
  lastSeenAt    DateTime   @default(now())

  sessions       Session[]
  accounts       Account[]
  hostedRooms    Room[]          @relation("RoomHost")
  roomMembers    RoomMember[]
  gamePlayers    GamePlayer[]
  createdGames   Game[]          @relation("GameCreator")
  actions        GameAction[]
  submissions    Submission[]
  settledDays    GameDay[]       @relation("DaySettler")
  pausedDays     GameDay[]       @relation("DayPauser")
  snapshots      GameSnapshot[]  @relation("SnapshotCreator")
  auditLogs      AdminAuditLog[] @relation("AuditActor")
  inviteCodes    InviteCode[]    @relation("InviteCreator")
  inviteRedemptions InviteRedemption[]
  chatMessages   ChatMessage[]
  deletedChatMessages ChatMessage[] @relation("ChatDeleter")

  @@index([status])
  @@index([isAnonymous])
  @@map("user")
}

// Better Auth 管理的会话表：字段与 CLI 生成结果保持一致，不手工改语义。
model Session {
  id        String   @id
  token     String   @unique
  expiresAt DateTime
  ipAddress String?
  userAgent String?
  userId    String
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  @@index([userId])
  @@index([expiresAt])
  @@map("session")
}

// Better Auth 管理的账号表：邮箱密码哈希在 password 字段，由库负责算法与验证。
model Account {
  id                    String    @id
  accountId             String
  providerId            String
  userId                String
  user                  User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  accessToken           String?
  refreshToken          String?
  idToken               String?
  accessTokenExpiresAt  DateTime?
  refreshTokenExpiresAt DateTime?
  scope                 String?
  password              String?
  createdAt             DateTime  @default(now())
  updatedAt             DateTime  @updatedAt

  @@index([userId])
  @@map("account")
}

// Better Auth 管理的验证表（邮箱验证/重置密码等）。
model Verification {
  id         String   @id
  identifier String
  value      String
  expiresAt  DateTime
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  @@index([identifier])
  @@map("verification")
}

model InviteCode {
  id          String   @id @default(cuid())
  code        String   @unique
  createdById String
  createdBy   User     @relation("InviteCreator", fields: [createdById], references: [id])
  maxUses     Int      @default(1)
  usedCount   Int      @default(0)
  expiresAt   DateTime?
  revokedAt   DateTime?
  note        String?
  createdAt   DateTime @default(now())

  redemptions InviteRedemption[]

  @@index([expiresAt])
  @@index([revokedAt])
}

model InviteRedemption {
  id         String   @id @default(cuid())
  inviteId   String
  invite     InviteCode @relation(fields: [inviteId], references: [id], onDelete: Cascade)
  email      String
  status     String   @default("PENDING") // PENDING | CONSUMED | RELEASED
  userId     String?
  user       User?    @relation(fields: [userId], references: [id], onDelete: SetNull)
  expiresAt  DateTime
  createdAt  DateTime @default(now())
  consumedAt DateTime?
  releasedAt DateTime?

  @@index([inviteId, status])
  @@index([email])
}

model Room {
  id         String     @id @default(cuid())
  code       String     @unique
  name       String
  hostId     String
  host       User       @relation("RoomHost", fields: [hostId], references: [id])
  status     RoomStatus @default(LOBBY)
  maxPlayers Int
  gameType   String?
  gameId     String?    @unique
  game       Game?      @relation(fields: [gameId], references: [id])
  version    Int        @default(0)
  createdAt  DateTime   @default(now())
  closedAt   DateTime?

  members  RoomMember[]
  messages ChatMessage[]

  @@index([status, createdAt])
  @@index([hostId])
}

model RoomMember {
  id       String   @id @default(cuid())
  roomId   String
  room     Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)
  userId   String
  user     User     @relation(fields: [userId], references: [id])
  seat     Int
  joinedAt DateTime @default(now())

  @@unique([roomId, userId])
  @@unique([roomId, seat])
  @@index([userId])
  @@index([roomId, joinedAt])
}

model Game {
  id            String     @id @default(cuid())
  gameType      String
  mode          GameMode   @default(QUICK)
  status        GameStatus @default(ACTIVE)
  state         Json
  schemaVersion Int        @default(1)
  revision      Int        @default(0)
  seed          String
  config        Json?
  phase         String?
  deadlineAt    DateTime?
  outcome       Json?
  createdById   String
  creator       User       @relation("GameCreator", fields: [createdById], references: [id])
  createdAt     DateTime   @default(now())
  updatedAt     DateTime   @updatedAt
  finishedAt    DateTime?

  room     Room?
  players  GamePlayer[]
  actions  GameAction[]
  // P3 长期游戏扩展；P2-A 尚未建表。
  days      GameDay[]
  snapshots GameSnapshot[]

  @@index([status, mode])
  @@index([gameType, status])
  @@index([deadlineAt])
}

model GamePlayer {
  id          String   @id @default(cuid())
  gameId      String
  game        Game     @relation(fields: [gameId], references: [id], onDelete: Cascade)
  userId      String
  user        User     @relation(fields: [userId], references: [id])
  seat        Int
  displayName String
  isAnonymous Boolean  @default(false)
  joinedAt    DateTime @default(now())

  @@unique([gameId, userId])
  @@unique([gameId, seat])
  @@index([userId])
}

model GameAction {
  id            String   @id @default(cuid())
  gameId        String
  game          Game     @relation(fields: [gameId], references: [id], onDelete: Cascade)
  actionId      String
  seq           Int
  actorId       String
  actor         User     @relation(fields: [actorId], references: [id])
  type          String
  payload       Json
  revisionAfter Int
  createdAt     DateTime @default(now())

  @@unique([gameId, actionId])
  @@unique([gameId, seq])
  @@index([gameId, createdAt])
}

model GameDay {
  id             String    @id @default(cuid())
  gameId         String
  game           Game      @relation(fields: [gameId], references: [id], onDelete: Cascade)
  dayNumber      Int
  status         DayStatus @default(OPEN)
  opensAt        DateTime?
  closesAt       DateTime?
  lockedAt       DateTime?
  settledAt      DateTime?
  settledById    String?
  settledBy      User?     @relation("DaySettler", fields: [settledById], references: [id])
  settlementSeed String?
  report         Json?
  pausedFrom     DayStatus?
  pausedAt       DateTime?
  pausedById     String?
  pausedBy       User?     @relation("DayPauser", fields: [pausedById], references: [id])
  settleAttemptId String?  @unique
  settleStartedAt DateTime?
  settleError    String?
  interruptedAt  DateTime?
  rolledBackAt   DateTime?
  createdAt      DateTime  @default(now())

  submissions Submission[]

  @@unique([gameId, dayNumber])
  @@index([status])
}

model Submission {
  id          String   @id @default(cuid())
  dayId       String
  day         GameDay  @relation(fields: [dayId], references: [id], onDelete: Cascade)
  userId      String
  user        User     @relation(fields: [userId], references: [id])
  revision      Int       @default(1)
  payload       Json
  invalidatedAt DateTime?
  createdAt     DateTime  @default(now())

  @@unique([dayId, userId, revision])
  @@index([dayId, userId, revision])
}

model GameSnapshot {
  id              String      @id @default(cuid())
  gameId          String
  game            Game        @relation(fields: [gameId], references: [id], onDelete: Cascade)
  dayNumber       Int
  label           String
  settleAttemptId String
  gameRevision    Int
  schemaVersion   Int
  state           Json
  status          GameStatus
  outcome         Json?
  deadlineAt      DateTime?
  phase           String?
  createdById     String
  createdBy       User        @relation("SnapshotCreator", fields: [createdById], references: [id])
  createdAt       DateTime    @default(now())

  @@unique([gameId, settleAttemptId])
  @@index([gameId, dayNumber])
  @@index([gameId, createdAt])
}

model AdminAuditLog {
  id         String   @id @default(cuid())
  actorId    String
  actor      User     @relation("AuditActor", fields: [actorId], references: [id])
  action     String
  targetType String
  targetId   String?
  detail     Json?
  ipHash     String?
  createdAt  DateTime @default(now())

  @@index([createdAt])
  @@index([actorId, createdAt])
  @@index([targetType, targetId])
}

// 游客升级审计/幂等记录；不建外键，因为匿名用户会在成功后删除。
model GuestLink {
  id              String   @id @default(cuid())
  anonymousUserId String
  newUserId       String
  status          String   @default("COMPLETED")
  detail          Json?
  createdAt       DateTime @default(now())

  @@unique([anonymousUserId, newUserId])
  @@index([newUserId])
}

// 房间文字聊天（第一阶段）。
model ChatMessage {
  id          String   @id @default(cuid())
  roomId      String
  room        Room     @relation(fields: [roomId], references: [id], onDelete: Cascade)
  userId      String
  user        User     @relation(fields: [userId], references: [id])
  body        String
  createdAt   DateTime @default(now())
  deletedAt   DateTime?
  deletedById String?
  deletedBy   User?    @relation("ChatDeleter", fields: [deletedById], references: [id])

  @@index([roomId, createdAt])
}
```

### 8.2 表职责与关键字段

| 表 | 职责 | 关键约束 |
| --- | --- | --- |
| User | Better Auth 用户 + 平台扩展 | `email` 唯一；游客用占位 email + `isAnonymous`；`role` 非空默认 `PLAYER`，`status` 非空默认 `ACTIVE` |
| Account | 邮箱密码 / 未来 OAuth 账号 | 密码哈希在 `password`，由 Better Auth 管理；禁止手工写入 |
| Session | 登录会话 | 由 Better Auth 管理；7 天；token 明文存储已接受（方案 A）；过期索引 |
| Verification | 邮箱验证/重置凭证 | 由 Better Auth 管理；不含业务数据 |
| InviteCode | 邀请码注册（强制） | 管理员生成/撤销/设置次数；`usedCount < maxUses` 且未过期/未撤销；条件更新 |
| InviteRedemption | 邀请码预占/使用记录 | `PENDING/CONSUMED/RELEASED`；预占 15 分钟；失败释放；用于查看使用情况 |
| GuestLink | 游客升级幂等/审计 | `(anonymousUserId, newUserId)` 唯一；迁移成功后才写；不建外键 |
| ChatMessage | 房间文字聊天（第一阶段） | 纯文本；`roomId` 必填；软删除；按房间/时间索引；删除写审计 |
| Room | 房间 Lobby | `code` 唯一；状态 `LOBBY/IN_GAME/FINISHED/CLOSED`；`gameId` 唯一；`name/maxPlayers/version` |
| RoomMember | 房间成员 | `(roomId,userId)` 与 `(roomId,seat)` 唯一；`joinedAt` 决定房主转移顺序 |
| Game | 对局实例 | `state` + `schemaVersion` + `revision` + `seed/config`；`Room.gameId` 关联；P2-A 仅 quick |
| GamePlayer | 开局快照 | `(gameId,userId)` 与 `(gameId,seat)` 唯一；`displayName/isAnonymous` 固定 |
| GameAction | 行动流水 | `(gameId,actionId)` 幂等；`(gameId,seq)` 保序；`revisionAfter` 记录结果 |
| GameDay | 长期游戏日 | `(gameId, dayNumber)` 唯一；状态机 OPEN/LOCKED/SETTLING/SETTLED/PAUSED；含结算 attempt、错误、暂停字段 |
| Submission | 每日提交（保留历史） | `(dayId, userId, revision)` 唯一；当前 = `invalidatedAt IS NULL` 的最大 revision |
| GameSnapshot | 结算前快照/回滚点 | 保存 state 与状态元数据（status/outcome/deadline）；保留最近 N 个 |
| AdminAuditLog | 管理操作审计 | 只追加，不更新/删除；结算/暂停/回滚/封禁必须写 |

### 8.3 关键设计决策

**为什么采用 Better Auth 的表结构**：认证的核心字段（user/session/account/verification）由成熟库维护，减少自建会话与密码哈希的风险。平台只扩展 `role`、`status`，业务表通过 `userId` 外键引用 `User`。不要为了“统一命名”去改 Better Auth 的字段语义；升级时以 CLI 生成结果 + 迁移对比为准。

**为什么 Submission 保留多版本**：长期游戏中“改主意”很常见，结算争议需要看到历史；删除旧记录会破坏可追溯性。当前提交 = `invalidatedAt IS NULL` 的最大 revision；回滚只软作废，不删除。

**为什么房间成员离开时删除行**：`(roomId, seat)` 需要唯一，若保留离开行会永久占用座位。房间未开局时成员关系不是关键历史，删除并记录日志即可；开局后参与者固化到 `GamePlayer`，不再依赖 `RoomMember`。

**为什么 GameAction 单独存在**：动作是输入、状态是结果。保留输入便于审计、复现 bug、未来做回放；幂等键也在这里。

**为什么不用 GameEvent 表**：公共日志由游戏状态派生（`project` 返回），SSE 只通知版本。这样少一张表、少一处泄密面。需要事件溯源时再引入。

**为什么把 SETTLING 落库**：结算可能耗时或失败。`SETTLING` 让玩家看到“结算中”，让管理员看到进度，让进程崩溃后能识别未完成结算并在启动时安全恢复为 `LOCKED`；不把状态只放在内存里。

**为什么暂停放在 GameDay**：长期游戏的推进单位是游戏日。暂停当前日即可阻止提交、锁定、预览、结算；Game 保持 ACTIVE，避免两套状态机。

**为什么结算尝试不单独建表**：`GameDay.settleAttemptId/settleStartedAt/settleError` 足够支持并发控制与失败重试；完整历史写入只追加的 `AdminAuditLog`，避免为低频操作增加一张表。

**为什么房间码与房间 ID 分离**：`id` 是内部稳定标识；`code` 是短、可输入、可更换的展示码。房间码 8 位 Crockford Base32（去掉 I/L/O/U），格式 `XXXX-XXXX`。

**为什么 JSON 状态不做查询**：平台不需要按状态内容检索；需要查询的字段（status、deadline、phase）已冗余成列。避免 SQLite JSON 查询的语义与迁移负担。

### 8.4 JSON 与 Prisma/SQLite 注意事项

- SQLite 的 `Json` 由 Prisma 映射为 JSONB（SQLite 3.45+ 内部格式）。**不要对 Json 列做等值过滤或排序**（Prisma 在 SQLite 上不支持）。
- `Json` 字段读出后仍是普通对象；写入前必须 `JSON.parse(JSON.stringify(value))` 或在引擎层断言可序列化，避免 Date/undefined 导致隐式转换。
- 若 Prisma 版本/adapter 组合导致 `Json` 不可用：把 `state/payload/detail` 改为 `String`，统一经 `serializeJson/parseJson` 工具读写，其余设计不变。
- 状态软上限 256 KB、动作 payload 上限 16 KB；超限返回 422 并记录日志（不记录内容）。
- 所有时间存 UTC；`DateTime` 由 Prisma 处理；不要存本地时间字符串。

### 8.5 SQLite 运行参数

在连接建立时设置（P0 验证 adapter 注入方式；WAL 是持久属性，其余是连接级）：

```sql
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA wal_autocheckpoint = 1000;
```

- 单进程 + 短事务；避免长事务阻塞写。
- 读多写少，WAL 允许读不阻塞写。
- 数据库文件与 `-wal`/`-shm` 必须在同一持久卷；备份用 SQLite 在线备份，不要直接复制正在写的文件。

### 8.6 并发与事务

- 每个动作/结算使用 Prisma 交互式事务。
- 写事务内先读后写；用 `revision` 条件更新检测异常并发；冲突时重试一次（重新加载并重新校验），仍失败返回 409 让客户端刷新。
- 不在事务内发布 SSE、写审计之外的日志、调用限流器（限流在事务前）。
- 管理结算事务包含快照写入，保证“有快照才推进”。

---

## 9. API 设计

### 9.1 通用约定

- 所有响应：`{ ok: true, data }` 或 `{ ok: false, error: { code, message, details? } }`。
- 所有请求体 ≤ 64 KB（结算/大 payload 单独限制仍 ≤ 256 KB）。
- 所有 mutation 要求 `Content-Type: application/json` 且校验 Origin。
- 响应头 `Cache-Control: no-store`（API 与对局页）。
- 错误码稳定、可编程；`message` 面向玩家，中文。
- 分页统一 `?cursor=&limit=`，默认 20，最大 50。

### 9.2 路由表

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/health` | 公开 | 进程 + DB 健康 |
| ANY | `/api/auth/[...all]` | 公开/登录 | Better Auth 内置：注册/登录/游客/登出/session |
| POST | `/api/auth/guest` | 公开 | 平台包装：匿名登录 + 设置昵称 |
| POST | `/api/auth/register` | 公开/邀请码 | 平台包装：校验并占用邀请码 + 调用 signUpEmail |
| GET | `/api/auth/me` | 登录 | 平台统一当前用户（含 role/status），供 UI 使用 |
| POST | `/api/auth/logout-all` | 登录 | 删除当前用户全部 Session |
| POST | `/api/rooms` | 登录（游客可） | 创建 LOBBY 房间 |
| GET | `/api/rooms/:code` | 登录 | 成员看到成员列表；非成员只看基础信息 |
| POST | `/api/rooms/:code/join` | 登录（游客可） | 加入；仅 LOBBY；幂等/满员/状态校验 |
| POST | `/api/rooms/:code/leave` | 成员 | 离开；LOBBY 房主转移；IN_GAME/FINISHED 拒绝 |
| POST | `/api/rooms/:code/close` | 房主 | LOBBY/FINISHED→CLOSED；IN_GAME 拒绝 |
| GET | `/api/rooms/:code/stream` | 成员 | 房间 SSE 信号 |
| GET | `/api/rooms/:code/messages` | 成员 | 最近消息，游标分页，最多 50 |
| POST | `/api/rooms/:code/messages` | 成员 | 纯文本；LOBBY/IN_GAME；≤500 字、5 条/10 秒 |
| POST | `/api/rooms/:code/start` | 房主 | LOBBY→IN_GAME；事务创建 Game/玩家快照；幂等 |
| GET | `/api/games` | 登录 | 可用快速游戏元数据（不含 internal 测试桩） |
| GET | `/api/games/:gameId` | 对局玩家 | 返回该玩家投影视图，不返回完整 state |
| POST | `/api/games/:gameId/actions` | 对局玩家 | Action 幂等/保序/乐观并发；结束后 409 |
| GET | `/api/games/:gameId/stream` | 对局玩家 | 对局 SSE 版本信号 |
| GET | `/api/islands` | 注册用户 | 我参与的长期游戏列表 |
| GET | `/api/islands/:gameId` | 参与者 | 长期游戏元数据 + 自己的投影（内部复用 view 投影） |
| POST | `/api/islands/:gameId/days/:dayNumber/submission` | 参与者 | 提交/修改当日行动（仅 OPEN） |
| POST | `/api/admin/islands` | ADMIN | 创建长期对局（指定玩家名单，4～20 人） |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/lock` | ADMIN | 锁定当日（OPEN→LOCKED） |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/preview` | ADMIN | 预览结算，返回 previewHash；不写状态 |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/settle` | ADMIN | 正式结算（LOCKED→SETTLING→SETTLED；失败回 LOCKED，可重试） |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/pause` | ADMIN | 暂停当前日（OPEN/LOCKED→PAUSED） |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/resume` | ADMIN | 恢复当前日（PAUSED→pausedFrom） |
| POST | `/api/admin/islands/:gameId/days/:dayNumber/rollback` | ADMIN | 回滚最近结算（SETTLED→LOCKED） |
| GET | `/api/admin/invites` | ADMIN | 邀请码列表（含使用统计，邮箱脱敏） |
| POST | `/api/admin/invites` | ADMIN | 生成邀请码（设置次数/过期/备注） |
| GET | `/api/admin/invites/:id` | ADMIN | 邀请码详情与使用记录 |
| POST | `/api/admin/invites/:id/revoke` | ADMIN | 撤销邀请码 |
| POST | `/api/admin/users/:id/sessions/revoke` | ADMIN | 撤销指定用户全部 Session + 审计 |
| POST | `/api/admin/security/revoke-all-sessions` | ADMIN | 全部 Session 失效（Secret 轮换应急）+ 审计 |
| POST | `/api/admin/messages/:id/delete` | ADMIN | 软删除聊天消息 + 审计 |
| POST | `/api/admin/users/:id/status` | ADMIN | 封禁/恢复用户（并删除其 session） |
| GET | `/api/admin/audit` | ADMIN | 审计日志 |

### 9.3 错误码

| code | HTTP | 含义 |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | 未登录/会话过期 |
| `FORBIDDEN` | 403 | 无权限/非成员 |
| `NOT_FOUND` | 404 | 资源不存在 |
| `VALIDATION_FAILED` | 400 | Zod 解析失败 |
| `INVALID_ACTION` | 422 | 当前规则不允许该动作 |
| `GAME_FINISHED` | 409 | 对局已结束 |
| `ROOM_FULL` | 409 | 房间满/已开局 |
| `ROOM_CLOSED` | 409 | 房间已关闭 |
| `ROOM_IN_GAME` | 409 | 对局进行中，不能加入/离开/关闭 |
| `ROOM_FINISHED` | 409 | 房间已结束，只读 |
| `REGISTRATION_CLOSED` | 403 | 未开放公开注册 |
| `INVITE_INVALID` | 422 | 邀请码无效/过期/已撤销 |
| `INVITE_EXHAUSTED` | 409 | 邀请码次数已用尽 |
| `REGISTERED_ONLY` | 403 | 该功能要求注册账号 |
| `CHAT_REJECTED` | 422 | 聊天内容为空/超长/非法 |
| `CONFLICT` | 409 | 并发冲突，可刷新重试 |
| `RATE_LIMITED` | 429 | 触发限流 |
| `PAYLOAD_TOO_LARGE` | 413 | 超过大小限制 |
| `INTERNAL` | 500 | 未预期错误（不返回堆栈） |

### 9.4 对局视图接口

`GET /api/games/:gameId`

```json
{
  "ok": true,
  "data": {
    "game": {
      "gameId": "...",
      "gameName": "暗牌竞速",
      "gameType": "demo-quick",
      "roomCode": "ABCDEFGH",
      "mode": "QUICK",
      "status": "ACTIVE",
      "revision": 17,
      "schemaVersion": 1,
      "phase": "playing",
      "deadlineAt": null,
      "finished": false,
      "selfSeat": 0,
      "players": [
        { "seat": 0, "displayName": "玩家A", "isAnonymous": true }
      ],
      "view": { "...": "..." },
      "outcome": null
    }
  }
}
```

- 身份来自 Session + `GamePlayer`；客户端传入的 seat/userId/actorId 不可信。
- 服务端调用 `def.project(state, { kind: "player", userId, seat })`，并再次校验 JSON 可序列化。
- 只返回该玩家的视图；不返回 `Game.state`、其他玩家私有字段或完整秘密。
- `revision` 单调递增；客户端以 revision 去重/刷新，断线后重新 GET。

---

## 10. 前端架构

### 10.1 页面与渲染边界

| 页面 | 渲染方式 | 数据 |
| --- | --- | --- |
| `/` 大厅 | RSC + 客户端交互 | 公开游戏列表、公开房间摘要 |
| `/rooms/[code]` | RSC 壳 + Client | 房间成员、准备状态（轮询/SSE 可后置） |
| `/games/[gameId]` | **Server 只做鉴权与解析 ID** | 游戏视图由 Client 通过 API 拉取 |
| `/islands/[gameId]` | RSC 壳 + Client | 投影视图通过 API |
| `/admin/*` | RSC + Client | 服务端再次校验 ADMIN |

**关键：对局页面不在 RSC 中加载原始游戏状态。** 避免服务端组件序列化数据时把秘密带进 RSC payload/HTML。服务端最多传 `gameId`、`gameType` 和用户基本信息。

### 10.2 客户端状态

- `useGameView(gameId)`：拉取视图、处理 loading/error/retry。
- `useGameStream(gameId, onUpdate)`：EventSource 生命周期、可见性恢复、重连。
- `useCountdown(deadlineAt)`：基于服务器时间偏移的展示倒计时。
- 提交动作：`useAction(gameId)`，同一时刻只允许一个在途请求；成功后等待 SSE/主动刷新。
- 不引入 Redux/Zustand；页面级状态足够。
- 所有 API 调用经过统一 `apiFetch`，自动处理 401 跳转、错误 toast、JSON 解析。

### 10.3 组件分层

- `components/ui`：无业务的基础组件，统一设计 token，支持键盘与焦点。
- `components/game`：GameShell（布局）、PlayerList、PhaseTimer、EventLog、ConnectionBadge、ActionBar。
- `games/*/ui`：游戏专属面板，只接收 `view` 与该游戏可用的动作回调。
- 管理组件单独放 `components/admin`，避免把管理逻辑打进玩家包。

### 10.4 游戏 UI 契约（建议）

```tsx
export interface GamePanelProps<TView> {
  view: TView;
  revision: number;
  pending: boolean;
  onAction(type: string, payload: JsonObject): Promise<void>;
}
```

平台壳负责：拉视图、SSE、倒计时、错误提示、移动端布局。游戏面板负责：身份卡、阶段操作、投票、地图等专属展示。

### 10.5 移动端与可访问性

- 移动优先布局；对局页全屏，操作区固定在底部安全区上方。
- 触控目标 ≥ 44×44 px；不依赖 hover。
- 键盘可达：焦点环、Esc 关闭对话框、表单 label。
- 颜色不是唯一信息载体（同时用图标/文字）。
- 尊重 `prefers-reduced-motion`。
- 深色主题下正文对比度至少 4.5:1。

---

## 11. UI 设计方向（深色大厅）

### 11.1 设计 token（Tailwind v4 `@theme`）

| Token | 建议值 | 用途 |
| --- | --- | --- |
| `--color-canvas` | `#0A0E13` | 页面底色 |
| `--color-surface` | `#111821` | 卡片/面板 |
| `--color-surface-raised` | `#17212C` | 悬浮/次级面板 |
| `--color-line` | `#243140` | 边框/分隔 |
| `--color-ink` | `#E6EDF3` | 主文字 |
| `--color-ink-muted` | `#8B9AAB` | 次要文字 |
| `--color-brand` | `#C9A46A` | 平台主色（暖铜金） |
| `--color-cipher` | `#C2544D` | 密令主题（暗红） |
| `--color-islands` | `#3FA6A0` | 群岛主题（海青） |
| `--color-danger` | `#E05B5B` | 危险/失败 |
| `--color-success` | `#4FAE86` | 成功 |

- 圆角 12～16px，卡片有轻微内发光/边框，不使用大面积渐变。
- 标题可用衬线字体营造“俱乐部/档案”气质；正文用系统中文字体栈，避免加载大字体。
- 动效克制：150～250ms，状态变化用淡入/位移，不用持续动画干扰阅读。
- 大厅首屏：平台标识 + 今日对局 + 两张游戏卡片（密令/群岛）+ 快速加入房间码输入。
- 空状态、加载骨架、错误状态都要设计，不允许“白屏”。

### 11.2 信息架构

```
顶部：游局 | 大厅 | 群岛 | 我的 | 管理（仅管理员）
大厅：游戏卡片 → 房间列表 → 创建/加入
对局：阶段条 | 玩家席位 | 主面板 | 日志抽屉
群岛：当前日 | 我的行动 | 结算报告 | 历史
管理：长期游戏 | 当日进度 | 预览/结算 | 审计
```

---

## 12. 质量保障

### 12.1 测试分层

| 类型 | 内容 | 要求 |
| --- | --- | --- |
| 纯单元 | 规则函数、投影、RNG、工具 | 快、无 DB；游戏规则分支覆盖 ≥ 90% |
| 集成 | 引擎、事务、幂等、权限、房间、结算 | 临时 SQLite 文件；关键路径全覆盖 |
| 泄漏 | 每个 viewer 的投影序列化 | 每次新增视图/游戏必须补 |
| 模拟 | 固定 seed 跑完整局/10 天结算 | 终止性、不变量、可重放 |
| E2E | 主流程 | P3 起可选 Playwright |
| 压测 | SSE 连接、并发动作 | P5 手工脚本 |

### 12.2 边界强制（ESLint）

```js
// eslint.config.mjs（示意）
{
  files: ["src/games/**/definition.ts", "src/games/**/rules/**", "src/games/**/projection.ts"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [
        { group: ["next/*", "react", "react-dom", "@prisma/*", "@/platform/*", "@/app/*"], message: "游戏逻辑必须保持纯领域，不依赖框架/平台/数据库。" }
      ]
    }]
  }
},
{
  files: ["src/platform/**", "src/app/api/**"],
  rules: {
    "no-restricted-imports": ["error", {
      patterns: [
        { group: ["@/games/cipher/*", "@/games/archipelago/*"], message: "平台只能通过 registry/contract 访问游戏。" }
      ]
    }]
  }
}
```

补充检查：

- `any` 禁止（确需时用 `unknown` + Zod）；`@ts-ignore` 必须注释理由并经评审。
- `Math.random()`、`Date.now()` 在 `src/games/**` 中禁止（ESLint `no-restricted-properties` / `no-restricted-globals`）。
- 服务端模块禁止被客户端组件 import（`server-only` 包或约定 + lint）。

### 12.3 测试数据库策略

- Vitest globalSetup 执行一次 `prisma migrate deploy` 到模板 DB（`.tmp/test-template.db`）。
- 每个测试文件复制模板到独立文件，避免串行/并行互相污染。
- 测试结束删除临时文件；CI 中同样流程。
- 不 mock Prisma：集成测试要覆盖真实 SQL 行为（唯一约束、事务）。

### 12.4 提交前验证

`npm run verify` = `lint` + `typecheck` + `test` + `build`。任何阶段交付前必须通过。CI（若配置）执行同一命令。

---

## 13. 安全威胁模型（STRIDE 摘要）

| 威胁 | 场景 | 控制 |
| --- | --- | --- |
| Spoofing | 伪造 session、冒充他人提交动作 | Better Auth 会话校验；actor 只从会话取；资源归属校验；token 存储方式 P1 确认 |
| Tampering | 客户端改 payload、伪造 seat/role | 服务端 Zod + 规则校验；客户端字段一律不可信 |
| Repudiation | 管理员否认结算操作 | AdminAuditLog 只追加；记录 actor、动作、目标、时间 |
| Information disclosure | 密令身份/夜间行动泄露 | 按玩家投影；RSC 不传原始 state；SSE 只发版本；日志脱敏；泄漏测试 |
| Denial of service | 刷登录、刷动作、占满 SSE | 限流、连接上限、请求体上限、反代层限流 |
| Elevation of privilege | 玩家调用管理接口、游客访问长期功能 | `requireAdmin`、`requireRegistered`、资源级校验、服务端状态检查 |
| CSRF | 跨站代发请求 | Better Auth Origin 校验 + 平台 mutation Origin 校验 + JSON content-type |
| XSS | 昵称/聊天注入脚本 | 纯文本渲染；不 dangerouslySetInnerHTML；CSP |
| 房间码枚举 | 暴力猜房间码 | 8 位高熵码 + 加入限流 + 私密房不列列表 |
| 结算误操作 | 点错结算/重复结算/结算中断 | 预览 + previewHash、SETTLING 落库、快照、幂等、启动恢复、回滚、审计 |
| 依赖供应链 | 恶意/被劫持包 | 锁文件、固定版本、`npm audit`、最少依赖、审查新增依赖 |

### 13.1 管理员安全

- 管理员由 CLI 提升已有账号（设置 `role=ADMIN`），不开放自助申请；创建后首次登录只能进入 `/admin/security` 绑定 TOTP。
- 管理员 TOTP 使用 Better Auth `twoFactor` 插件：`requireAdmin` 同时校验 `twoFactorEnabled` 与 verified 行；恢复码加密存储且一次性消费；`trustDevice` 被服务端丢弃。
- TOTP 重置只走受控终端 `npm run admin:reset-2fa -- <email>`，清除 TOTP 与全部 Session 并写 `ADMIN_TOTP_RESET` 审计；不提供公开重置或网页禁用入口。
- 管理后台不展示玩家秘密（密令身份、他人夜间行动、长期游戏他人提交内容），只展示进度与统计。需要排障时走数据库/受控脚本，并记录审计。
- 高风险操作（暂停、恢复、锁定、结算、回滚、封禁）需要确认对话框 + 输入目标名称或日期；全部写 `AdminAuditLog`。

### 13.2 日志与隐私

- 结构化日志字段：时间、级别、requestId、route、userId（可哈希）、错误码、耗时。
- 禁止记录：密码、token、Cookie、完整 state、动作 payload、聊天正文、邮箱明文（可哈希/掩码）。
- IP 仅以哈希形式存储（可选），用于风控；不长期保留原文。
- 对局/审计日志保留 180 天；聊天 30 天；游客 30 天无活动清理（策略可配置）。

---

## 14. 数据风险与备份恢复

### 14.1 备份策略

| 项目 | 策略 |
| --- | --- |
| 在线备份 | 每日 03:00（服务器时区）执行 `sqlite3 data/youju.db ".backup 'backups/youju-YYYYMMDD.db'"` |
| 压缩/保留 | gzip；本地保留 14 天；每周一份保留 8 周 |
| 异地 | 可选 rclone/对象存储；上线前至少确认有一份离开本机 |
| 迁移前 | 每次 `prisma migrate deploy` 前自动备份 |
| 结算前 | 每次长期结算在事务内写 `GameSnapshot`；数据库备份与快照是两层独立保障 |
| 恢复演练 | 每季度一次，恢复到临时目录并跑 smoke test |
| 监控 | 磁盘剩余 < 20% 告警；备份失败告警（脚本退出码 + webhook/邮件） |

### 14.2 恢复流程（必须写入 `docs/ops.md`）

1. 停止应用（避免继续写入）。
2. 保留损坏文件（改名，不删除）。
3. 解压最近备份到 `data/youju.db`。
4. 校验：`PRAGMA integrity_check;`。
5. 执行 `prisma migrate deploy`（若备份版本较旧）。
6. 启动应用：启动恢复逻辑会把任何遗留的 `SETTLING` 游戏日标记为 `LOCKED` 并写审计，不自动应用结算。
7. 验证：`/api/health` + 登录 + 打开一局历史 + 检查长期游戏当前日状态与提交。
8. 记录事故与数据丢失窗口；若回滚到结算前备份，管理员需重新预览/结算。

### 14.3 数据风险清单

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| SQLite 文件损坏 | 全站数据不可用 | WAL、定期 integrity_check、备份、恢复演练 |
| 误删/误迁移 | 数据丢失 | 迁移前备份、只前进迁移、生产前副本验证 |
| 手动结算错误 | 游戏状态错误 | 快照、预览 + previewHash、SETTLING 状态、回滚、审计 |
| 结算进程崩溃 | 卡在结算中/重复应用 | SETTLING 落库、apply 单事务、启动恢复为 LOCKED、幂等 attemptId |
| 玩家提交丢失 | 长期游戏不公平 | 提交即写库、锁定后只读、备份、恢复演练；禁止只在内存缓存提交 |
| JSON 状态结构演进 | 老对局无法加载 | schemaVersion + migrateState + 回归测试 |
| 游客数据膨胀 | 库变大、查询变慢 | 30 天无活动清理；索引 |
| 备份不可用 | 灾难时无法恢复 | 异地副本、定期恢复演练、备份失败告警 |

---

## 15. 技术风险

| 风险 | 说明 | 缓解 |
| --- | --- | --- |
| Prisma 7 生态变化 | v7 要求 driver adapter、Prisma config（7.10 为 `prisma7.config.ts`）、ESM、generator output；npm latest 指向 8 RC | 固定 7.10.1；P0 已做最小 CRUD 验证；锁文件 |
| Better Auth 集成 | CLI 改写 schema、SQLite/Prisma 7 adapter、游客升级迁移 | P1 先 spike；固定 1.7.27；审查 schema diff；失败回退自建薄层 |
| better-sqlite3 原生模块 | 部署环境需匹配 Node ABI；同步驱动阻塞事件循环 | Docker 内构建；查询保持毫秒级；`serverExternalPackages` |
| Next.js 缓存/流式行为 | Route Handler 缓存、代理缓冲、RSC 序列化 | `force-dynamic`、`no-store`、`X-Accel-Buffering: no`、不传原始 state |
| SQLite 写锁 | 长事务/并发写导致 busy | WAL、busy_timeout、短事务、乐观并发、单实例 |
| SSE 连接泄漏 | abort/cancel 未清理、dev 热重载多实例 | globalThis 单例、双路径清理、连接上限、压测 |
| 结算崩溃/卡住 | 进程在 SETTLING 中退出、锁残留 | SETTLING 落库、apply 单事务、启动恢复为 LOCKED、幂等 attemptId |
| 结算重试不幂等 | 重复点击/重试导致状态推进两次 | attemptId + previewHash + 状态机校验 + 审计 |
| 服务器重启丢提交 | 提交只在内存、SSE 队列丢失 | 提交即写库；SSE 只做通知；启动从 DB 恢复 |
| 时间/时区 | 截止时间、游戏日边界错误 | 服务器 UTC、注入时钟、绝对时间、手动推进、展示层格式化 |
| 进程重启 | 内存限流/连接状态丢失 | 可容忍限流重置；业务状态全部落库；启动恢复 |
| 单点故障 | 机器/进程挂掉 | systemd/Docker restart、健康检查、备份、状态页 |
| 测试脆弱 | 依赖真实时间/随机 | 注入 `now` 与 seed；固定样例 |
| 规则未定 | 返工/过度设计 | 先冻结契约；规则文档确认后实现；第一阶段只做示例游戏 |

---

## 16. 部署与运维

### 16.1 拓扑

```
Internet → Caddy（80/443，自动 HTTPS）→ app:3000（Next.js standalone，仅内部网络）
                                           └─ data/youju.db（命名卷 data）

tools（按需 one-shot）→ data + backups（命名卷）
  ├─ migrate：迁移前备份 + prisma migrate deploy
  └─ backup：SQLite 备份 + gzip + age
```

### 16.2 Next 配置要点

```ts
// next.config.ts（P4-4-1 已启用 standalone）
const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: [
    "better-sqlite3",
    "@prisma/adapter-better-sqlite3",
    // 仅自建认证回退方案需要：
    // "@node-rs/argon2",
  ],
};
```

- `postinstall: prisma generate`，构建前确保生成。
- **Prisma 7 工程约束**：`package.json` 设 `"type": "module"`；Prisma Client 从 `src/generated/prisma` 导入；Prisma 7.10 使用 `prisma7.config.ts`（更早的 7.x 可能叫 `prisma.config.ts`，以 `prisma init` 生成结果为准），显式 `import "dotenv/config"`（v7 CLI 不再自动加载 `.env`）；SQLite 必须使用 `@prisma/adapter-better-sqlite3` 创建 Client；`migrate dev` 不再自动 `generate`，脚本中显式调用。
- **Better Auth**：挂载 `/api/auth/[...all]`；`BETTER_AUTH_SECRET` 至少 32 字节；`baseURL` 与 `APP_URL` 一致；Prisma adapter 使用同一个 Client 实例；升级前审查 CLI 生成的 schema diff。
- 构建阶段与运行阶段 Node 大版本一致。
- `DATABASE_URL` 使用绝对路径或容器内固定路径，避免 CLI 与运行时解析差异；P0 已验证 `file:./data/youju.db` 在项目根目录解析一致。
- Tailwind 4 只选一种集成方式：Next 16.4 模板默认的 `@tailwindcss/turbopack` loader（本项目采用），或 PostCSS 插件（`@tailwindcss/postcss`，兼容 webpack）；不要同时启用。
- **Cache Components**：P0 验证发现 `cacheComponents` 与 SSE/健康检查所需的 `runtime`/`dynamic` segment config 冲突，已关闭；若 P4 要启用，必须重新设计 SSE 的动态标记方式。

### 16.3 反向代理要点（Caddy 示例）

```caddyfile
{$YOUJU_DOMAIN} {
  @health path /api/health
  respond @health 404

  reverse_proxy app:3000 {
    header_up X-Real-IP {remote_host}
  }
}

{$YOUJU_WWW_DOMAIN} {
  redir https://{$YOUJU_DOMAIN}{uri} permanent
}
```

- SSE 响应带 `Content-Type: text/event-stream` 且无 `Content-Length`，Caddy 会自动立即刷出；不设置 `flush_interval -1`，以保留客户端断开时取消上游请求的行为。
- 请求体大小由应用层限制；不要依赖 Caddy 放宽。
- Caddy 默认忽略客户端传入的 `X-Forwarded-*`，只信任自身写入的值；`TRUST_PROXY=true` 仅用于 app 只在 Caddy 之后的部署。
- HTTP/2 对外，规避 HTTP/1.1 的 6 连接限制。

### 16.4 进程与数据库

- 启动顺序：卷挂载 → 手动运行 `migrate` 服务完成 `prisma migrate deploy` → 启动 app（instrumentation 恢复 SETTLING）→ Next 监听。**app 容器不自动执行迁移。**
- 单实例，迁移不带并发保护；不要同时启动两个容器执行迁移。
- 优雅关闭：停止接收新请求 → 关闭 SSE → 等待在途事务与结算计算完成 → 退出。若结算进行中，优先让它完成 apply；超时则保持 SETTLING，下次启动恢复为 LOCKED。
- 启动时不自动应用任何未完成结算；只做恢复与审计。
- 健康检查：`GET /api/health`（DB `SELECT 1`、构建版本、运行时长）；不暴露敏感配置；Caddy 对公网返回 404。
- 日志：stdout JSON；Docker `json-file` 轮转（compose 配置 10 MB × 3）。
- 监控最小集：可用性、5xx 率、DB 大小、磁盘、备份成功、SSE 连接数、SETTLING 停留时间。

### 16.5 环境变量

```dotenv
# 本地开发；生产容器使用 file:/app/data/youju.db
DATABASE_URL="file:./data/youju.db"
APP_URL="http://localhost:3000"
BETTER_AUTH_SECRET="<openssl rand -base64 32>"
NODE_ENV="development"
TRUST_PROXY="false"
TRUSTED_ORIGINS=""
# 游客始终可用；公开注册关闭，注册仅接受邀请码。
LOG_LEVEL="info"
```

- 启动时用 Zod 校验，缺失/非法即失败（fail fast）。
- `BETTER_AUTH_SECRET` 绝不能提交；生产环境用密钥管理或部署平台注入。
- 管理员通过 CLI 提升已有账号（`role=ADMIN`），不通过环境变量传密码。
- `.env` 永不提交。

---

## 17. 可扩展性路径

### 17.1 新增游戏（目标：只加目录与注册）

1. `src/games/<id>/` 实现 `defineGame`。
2. 在 `registry.ts` 与 `ui-registry.tsx` 注册。
3. 写 `docs/rules/<id>.md`。
4. 写规则单测、投影泄漏测试、完整局模拟。
5. 如有人数/配置差异，通过 `meta` 与 `configSchema` 表达，不改平台。

平台不应出现 `if (gameType === "cipher")`。若出现，说明抽象漏了，先补契约。

### 17.2 多实例演进（仅在有真实压力时）

| 当前 | 演进 | 触发条件 |
| --- | --- | --- |
| 进程内 Hub | Redis Pub/Sub 或 Postgres LISTEN/NOTIFY | 需要 2+ 实例 |
| 内存限流 | Redis 限流 | 需要跨实例一致 |
| SQLite | Postgres | 写并发持续冲突/数据量增长 |
| 进程内调度 | 独立 worker + 数据库锁 | 需要高可用/多实例 |
| JSON 全量状态 | 增量事件/对象存储 | 状态 > 1 MB 或频繁写入 |

这些替换点已通过窄接口（`RealtimeHub`、限流器、`GameDefinition`）预留，但**现在不实现**。

### 17.3 游戏状态增长的应对

- 密令状态：几 KB。
- 群岛：初期预计几十 KB～几百 KB；每日一次读写，可接受。
- 若单局状态超过 1 MB：先把历史日志从 state 中剥离到单独表，再考虑增量存储。不要提前做。

---

## 18. 架构决策记录（ADR）索引

以下决策已在本文件论证，落地时补 ADR 文件（`docs/decisions/`）：

| ADR | 决策 | 状态 |
| --- | --- | --- |
| ADR-001 | 单实例自托管 + SQLite + SSE | 已确认方向 |
| ADR-002 | 平台/游戏通过 `GameDefinition` 契约分离 | 已确认方向 |
| ADR-003 | 游戏状态用 JSON + schemaVersion，不拆表 | 已确认方向 |
| ADR-004 | 动作为意图，服务端按最新状态应用 | 待实现验证 |
| ADR-005 | SSE 只发版本信号，视图走 HTTP 拉取 | 已确认方向 |
| ADR-006 | 长期结算使用锁定 seed，预览即结果 | 已确认方向 |
| ADR-007 | 采用 Better Auth，不自建完整认证栈 | 待 P1 spike 验证 |
| ADR-008 | Submission 保留多版本，当前取最大 revision | 已确认方向 |
| ADR-009 | 长期游戏日状态机：OPEN/LOCKED/SETTLING/SETTLED/PAUSED | 已确认方向 |
| ADR-010 | 长期游戏只由管理员手动推进，不按现实时间自动结算 | 已确认方向 |

---

## 19. P0 技术验证清单与结果

这些不是设计假设，而是实现前必须用最小代码验证的事实。结果记录在 `docs/verification/p0.md`：

| 检查 | 结果 |
| --- | --- |
| 1. Next.js 16.4.6 + Node 26 开发/构建/启动 | ✅ 通过 |
| 2. Prisma 7.10.1 + adapter 生成/迁移/CRUD | ✅ 通过 |
| 3. SQLite `Json` 字段 | ✅ 通过（JSONB，读写一致） |
| 4. Prisma 7 config 与 `.env` | ✅ 7.10 使用 `prisma7.config.ts`；显式 dotenv |
| 5. PRAGMA（WAL/foreign_keys/busy_timeout） | ✅ 通过 |
| 6. SSE Route Handler | ✅ 开发环境 5 个事件流式输出；standalone 延后 P4 |
| 7. dev 热重载下 `globalThis` 单例 | ⚠️ dev 已运行；正式 Hub 在 P2 验证 |
| 8. TypeScript 5.9.3 + Next 16 + Vitest 5 | ✅ 通过 |
| 9. Vitest 配置 | ✅ 3 文件 / 8 测试；独立临时库方案延后 |
| 10. Better Auth + Prisma 7 + SQLite + anonymous | ⏳ P1 第一项 |

**结论：P0 通过。** 详细命令、输出与风险见 `docs/verification/p0.md`。P0 已发现并修正：Cache Components 与 SSE 动态配置冲突（已关闭）、`output: standalone` 与 `next start` 冲突（P4 再启用）、Prisma 7.10 config 文件名、npm install-scripts 原生依赖批准、Prisma CLI 的 `effect` ReDoS 审计告警（仅构建期，不自动降级修复）。

验证结果不通过就调整设计，不带病进入业务开发。

---

## 20. P1 Better Auth Spike 与正式认证结果

详细结果见 `docs/verification/p1-better-auth-spike.md` 与 `docs/verification/p1-acceptance.md`。已实际启动 Next 并发真实 HTTP 请求，不以文档判断兼容性。

| 检查 | 结果 |
| --- | --- |
| 版本兼容 | ✅ Better Auth 1.7.27 + Next 16.4.6 + React 19.3.1 + Prisma 7.10.1 + SQLite |
| 邮箱密码 | ✅ 注册/登录/登出/错误密码（401） |
| Session | ✅ 7 天；数据库持久化；进程重启后旧 Cookie 仍返回原用户 |
| Cookie | ✅ HttpOnly / SameSite=Lax / Path=/ / Max-Age=604800；Secure 在本地 HTTP 未出现，P4 HTTPS 验证 |
| Anonymous | ✅ 游客创建、昵称、升级注册、`onLinkAccount` 执行、匿名用户清理 |
| Origin/CSRF | ✅ 非法 Origin 403 `INVALID_ORIGIN` |
| 限流 | ✅ 连续错误登录第 5 次返回 429 |
| Prisma schema | ✅ Better Auth 四表；`role/status` 非空默认；InviteCode/InviteRedemption/AdminAuditLog/GuestLink 迁移成功 |
| App Router | ✅ 认证/管理 Route Handler 实际运行；生产构建通过 |
| 扩展字段 | ✅ 客户端注册/update-user 注入 role/status 被忽略；普通用户不能修改 |
| 邀请码 | ✅ 生成/撤销/次数/过期/使用情况；预占-消费-释放；并发不超额；失败回滚 |
| Session 策略 | ✅ 方案 A 已确认；7 天；全量撤销端点与 CLI；Secret 轮换文档 |
| 游客迁移 | ✅ 单事务 + GuestLink 幂等；合成失败步骤回滚测试；P2-A 已补房间/游戏/聊天/行动外键迁移与冲突回滚 |
| 自动测试 | ✅ Vitest 43/43；认证 HTTP 25/25；房间 HTTP 42/42 |
| 房间子阶段 | ✅ LOBBY/CLOSED；随机码/人数/房主转移/关闭/聊天/SSE/最小 UI |

**结论：P1 认证与房间子阶段完成；P2-A 引擎与 P2-B 示例游戏已完成并等待负责人审查。** 未实现密令/群岛玩法，未进入 P3。房间/对局 UI 的浏览器人工检查、P4 安全项仍待后续；游客游戏表迁移已在 P2-A 补齐。
