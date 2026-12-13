# 星渡公会：game-core 共享规则包

> 状态：冻结候选 v1（2026-12-13）
> 关联：`starfall-authoritative-architecture.md`、`starfall-save-v3.md`、`starfall-p0-implementation-constraints.md`
> 冲突时以补充约束为准。

## 1. 目标

- 同一套游戏规则同时服务前端展示和 Node 权威执行，禁止维护两份实现。
- 规则包只做纯计算：无浏览器 API、无 IO、无 React、无 `Date.now()`、无 `Math.random()`、无 `localStorage`。
- 服务端是唯一权威执行者；前端可以用同一套规则做展示预测，但结果以服务端返回为准。

## 2. 目录

```text
apps/
├── starfall-game-core/          # 新增：纯 TypeScript 规则包
│   ├── package.json             # type: module；devDependency: esbuild（固定版本）
│   ├── tsconfig.json
│   ├── src/
│   │   ├── index.ts             # 导出 API
│   │   ├── types.ts             # SaveStateV3、Action、Result
│   │   ├── rules/
│   │   │   ├── economy.ts       # 金币、建筑、点击、离线
│   │   │   ├── gacha.ts         # 抽卡、保底、卡池
│   │   │   ├── characters.ts    # 角色、升星、上阵
│   │   │   ├── expeditions.ts   # 远征、商店
│   │   │   ├── missions.ts      # 每日/周任务
│   │   │   ├── progression.ts   # 好感、魔兽、图鉴、剧情
│   │   │   └── settlement.ts    # lazy settlement、时间边界
│   │   ├── content-data.ts      # 纯数据：角色、卡池、道具、数值、剧情
│   │   └── migrate.ts           # v2 → v3
│   └── test/
│       ├── rules.test.ts
│       ├── gacha.test.ts
│       ├── migration.test.ts
│       └── simulation.test.ts
├── starfall-guild/              # 前端：import game-core 源码
└── starfall-server/             # 服务端：import 构建产物 game-core.mjs
```

- `content-data.ts` 只放规则需要的数据；`art`/`voice` 资源路径放前端 `content-art.ts`，不进规则包。
- 规则包不使用相对路径访问前端目录，不 import React。

## 3. API

```ts
export const RULES_VERSION: string; // "3.0.0"

export interface RuleContext {
  now: number;                  // 服务器毫秒时间戳
  random: () => number;         // [0, 1)，由调用方注入
  rulesVersion: string;
}

export function createInitialState(ctx: {
  now: number;
  playerName?: string;
}): SaveStateV3;

export function settle(
  state: SaveStateV3,
  now: number,
): { state: SaveStateV3; report: OfflineReport | null };

export type Action =
  | { type: "click.batch"; count: number }
  | { type: "item.buy"; itemId: string }
  | { type: "item.upgrade"; itemId: string }
  | { type: "gacha.pull"; bannerId: BannerId; count: 1 | 10 }
  | { type: "character.equip"; characterId: string }
  | { type: "character.starUp"; characterId: string }
  | { type: "daily.claim" }
  | { type: "dailyTask.claim"; taskId: string }
  | { type: "weekly.claim"; tierId: string }
  | { type: "monster.milestone"; threshold: number }
  | { type: "monster.evolve"; characterId: string }
  | { type: "affection.claim"; characterId: string; threshold: number }
  | { type: "story.complete"; storyId: string; chapterId: string }
  | { type: "story.claim"; storyId: string }
  | { type: "expedition.start"; locationId: string; characterId: string; monsterIds: string[] }
  | { type: "expedition.claim" }
  | { type: "expedition.exchange"; kind: string }
  | { type: "shop.exchange"; itemId: string }
  | { type: "onboarding.claim" }
  | { type: "profile.rename"; name: string };

export type ActionResult =
  | {
      ok: true;
      state: SaveStateV3;
      result: unknown;       // 动作结果：抽卡结果、奖励明细等
      settledAt: number;
      ratePerSecond: number;
    }
  | {
      ok: false;
      code: "ACTION_REJECTED" | "INVALID_ACTION" | "UNKNOWN_ACTION";
      message: string;
    };

export function applyAction(
  state: SaveStateV3,
  action: Action,
  ctx: RuleContext,
): ActionResult;

export function migrateState(raw: unknown, ctx: RuleContext): SaveStateV3;

export function ratePerSecond(state: SaveStateV3): number;
export function view(state: SaveStateV3, now: number): {
  gold: number;
  ratePerSecond: number;
  settledAt: number;
};
```

### 3.1 约束

- 非法操作返回 `{ ok: false, code, message }`，不抛异常。
- 所有随机数通过 `ctx.random()`；测试注入 seeded PRNG。
- 所有时间通过 `ctx.now`；规则包不调用 `Date.now()`。
- 不修改入参；返回新对象。
- 状态 JSON 可序列化。

## 4. 内容拆分

当前 `content.ts` 同时包含规则数据、美术路径、语音路径。拆分：

| 文件 | 内容 | 归属 |
|---|---|---|
| `content-data.ts` | 角色属性、卡池、道具、数值、剧情文本 | game-core |
| `content-art.ts` | `art.*`、`voice.*` 资源路径 | starfall-guild |

- `content-data.ts` 不出现 `/art/...`、`/audio/...`。
- 前端通过 `characterId` 关联两边的数据。
- 语音/动画锁定在 UI 层：未拥有角色不渲染入口，也不请求资源。

## 5. 构建

### 5.1 game-core

```json
{
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "node ../../node_modules/vitest/vitest.mjs run",
    "build": "tsc --noEmit && esbuild src/index.ts --bundle --format=esm --platform=node --outfile=../starfall-server/game-core.mjs"
  }
}
```

- `esbuild` 只是构建工具，固定版本；不进入运行时。
- 产物 `apps/starfall-server/game-core.mjs` 随 server 一起部署。
- 产物导出 `RULES_VERSION`、`BUILD_ID`、`CONTENT_HASH`；部署脚本校验前端/服务端 hash 一致。

### 5.2 前端

- `starfall-guild` 直接 import `../starfall-game-core/src/index.ts`；Vite 打包。
- `tsconfig.json` 的 `include` 加 `../starfall-game-core/src`；不设 `rootDir`。
- 前端不 import `game-core.mjs` 产物，避免类型丢失。

### 5.3 服务端

- `server.mjs` / `game-api.mjs` `import { applyAction, ... } from "./game-core.mjs"`。
- 部署时 `game-core.mjs` 与 `server.mjs` 同目录；缺失则启动失败，不降级到客户端规则。

## 6. 版本兼容

- `RULES_VERSION` 随规则语义变更递增；存档 `rulesVersion` 记录创建/迁移版本。
- `BUILD_ID` / `CONTENT_HASH` 标识构建身份；任何代码或数据改动都会变化，但不一定改变 `RULES_VERSION`。
- 部署脚本校验 server `game-core.mjs` 的 `CONTENT_HASH` 与前端 `dist` 构建记录一致；不一致拒绝启动/部署。
- 动作请求可以带 `clientRulesVersion`，服务器**不信任**，只用于日志和提示。
- 服务器始终用自己的规则执行；客户端版本旧不影响权威结果。
- 客户端收到响应中的 `rulesVersion` 与本地不一致时提示「游戏已更新，请刷新」。
- 未知 action 返回 `422 UNKNOWN_ACTION`；已废弃 action 保留一个版本的兼容处理，再删除。
- 存档结构变更走 `migrateState`；规则数值变更不要求迁移存档，但要记录 `rulesVersion`。

## 7. 测试

必须覆盖：

1. 现有 `systems.test.ts` 全部迁移到 game-core，行为不变。
2. 固定 seed 完整局模拟 ≥100 局；每局结束状态可序列化、无负数、无 NaN。
3. 抽卡：单抽/十连、保底、十连至少 1 SR、新手首十连 SSR、限定池独立保底。
4. 十连价格 100；余额不足整单失败；重复 `operationId` 不重复抽（API 层）。
5. lazy settlement：时间前进、时间倒退、未来时间戳、离线上限。
6. 点击批次：服务器时间计算合法次数，超额部分拒绝。
7. 迁移：v2→v3 固定样例、缺字段、未知 ID、危险键。
8. 前后端一致性（可选）：同一 state + action + seed，前端预测与服务器结果一致；不一致只影响展示，不影响权威。
9. 规则包静态检查：禁止 `Date.now`、`Math.random`、`window`、`document`、`localStorage`、`fetch`。

## 8. 迁移步骤

1. 新建 `apps/starfall-game-core`，搬运 `types.ts`、`economy.ts`、`content.ts` 的纯逻辑与数据。
2. 拆分 `content-art.ts`，前端改为从两边取数据。
3. 把现有 `systems.test.ts` 迁到 game-core，全部通过。
4. 前端改为 import game-core，行为不变；跑 `npm run build`。
5. 服务端引入 `game-core.mjs`，实现 `/api/game/v1/*`。
6. 删除前端重复规则，只保留展示辅助函数。
7. 更新文档与部署脚本。

## 9. 风险

- 规则包混入浏览器 API：用 ESLint/静态测试拦截。
- 前端/服务端构建产物版本不一致：部署脚本校验 `game-core.mjs` 的 `RULES_VERSION` 与前端 `dist` 构建版本一致；不一致拒绝启动或提示刷新。
- 规则包变大导致前端包体增加：`content-data` 只保留规则必需数据；美术路径不进入。
- 现有测试覆盖不足：迁移前先补测试，再搬代码。
- `esbuild` 新增 devDependency：固定版本，不进入运行时；若不想新增依赖，可改用 TypeScript 多文件输出 + 显式 `.js` 扩展名，但复杂度更高。
