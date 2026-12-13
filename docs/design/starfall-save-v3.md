# 星渡公会：存档 v3 与迁移

> 状态：v3 已实现（2026-12-13），本地测试通过，未部署生产
> 关联：`starfall-authoritative-architecture.md`、`starfall-sqlite-migration.md`、`starfall-p0-implementation-constraints.md`
> 冲突时以补充约束为准。

## 1. 目标

- 把 `SaveState` 从 v2 升级到 v3，作为服务器权威存档的结构。
- 定义旧本地档 / 旧账号云存档 / 旧同步码云存档的一次性迁移规则。
- 迁移后清空探索积分、重新计榜，删除旧存档副本。
- 保证旧客户端只能读、不能写；服务器拒绝 v2 上传。

## 2. 结构变更

### 2.1 版本与元数据

```ts
interface SaveStateV3 {
  version: 3;
  rulesVersion: string;          // 创建/最后迁移时的规则版本，审计用
  importedFrom?: "local" | "sync-code" | "account-cloud";
  importedAt?: number;
  leaderboardResetAt?: number;   // 迁移时积分清零时间
  // ...其余业务字段
}
```

- `version: 3` 是结构版本；`rulesVersion` 是经济/抽卡规则版本，不要求每次动作更新。
- `importedFrom` / `importedAt` 只用于审计，不参与奖励。
- `leaderboardResetAt` 记录积分清零时间，便于客服解释。

### 2.2 字段变更

| v2 | v3 | 处理 |
|---|---|---|
| `lastTickAt` | `lastSettledAt` | 重命名；语义变为「最后一次服务器结算时间」 |
| `lastClickAt` | 保留 | 点击冷却 |
| `lastDailyAt` | 保留 | 每日奖励 |
| `profileId` | 保留 | 游戏内展示身份，不替代 `userId` |
| `explorePoints` | 保留但清零 | 迁移时置 0 |
| `exploreWeek` | 保留但重建 | 迁移时置 `null`，下次远征重新累计 |
| `weeklyGoal` | 保留但重建 | 迁移时置 `null` |
| 其余字段 | 保留 | 不改语义 |

- `userId`、`playerId`、`accountMode` 不放进 `SaveState`，它们是 SQLite 行字段。
- `SaveState` 仍然 JSON 可序列化（string/number/boolean/null/array/plain object）。

### 2.3 迁移函数

```ts
function migrateV2ToV3(save: unknown, ctx: { now: number; rulesVersion: string }): SaveStateV3
```

规则：

1. 校验 v2 结构（复用 `isSaveState` + 服务端 `validateSave` 的 v2 规则）。
2. `lastSettledAt = lastTickAt`；`lastTickAt` 删除。
3. `version = 3`；写入 `rulesVersion`。
4. `explorePoints = 0`；`exploreWeek = null`；`weeklyGoal = null`；`leaderboardResetAt = now`。
5. 缺省字段补默认值（`starlightContracts`、`banners`、`expedition`、`dailyTasks`、`stats` 等）。
6. 不修复经济数值（金币、契约、角色、保底）；无法通过结构校验的存档拒绝导入，不静默改值。
7. 迁移是纯函数，不改原对象；同一输入输出确定。

## 3. 迁移来源选择

### 3.1 选择顺序

`POST /api/game/v1/import` 由服务器执行：

1. 账号已有 v3 权威档 → 返回现有档，不导入。
2. 账号云存档存在（`deriveCloudKey(CLOUD_SECRET, userId)` 对应的 `cloud-saves.json` 记录）→ 导入账号云存档。
3. 没有服务器存档 → 导入本地游客档。
4. 都没有 → 新建 v3 初始档。

同步码云存档不参与自动候选：它没有可信 `userId` 归属，只进冷备（补充约束第 2 节）。

### 3.2 为什么本地档不参与「最新」比较

- 本地 `lastTickAt`、文件修改时间都由客户端控制，可以伪造到未来。
- 若让本地档和服务器档比时间，作弊者可以永远让本地档"最新"，从而覆盖服务器进度。
- 因此：**只有服务器记录的 `updatedAt` 之间才比较新旧；本地档只在服务器没有任何存档时作为唯一来源。**

### 3.3 旧同步码的处理

- 同步码功能下线：不再创建新码、不再接受新上传。
- 同步码云存档**不参与账号自动迁移**，只进 `migration-archive/` 冷备。
- 旧码在过渡期只读；如未来需要迁移同步码玩家，单独设计所有权确认流程，不进 P0。
- 迁移成功后旧码失去访问能力，对应云端记录删除。

### 3.4 账号云存档自动匹配

- `auth.json` 的 `accounts[userId]` 有 `playerId`、`displayName`。
- `cloud-saves.json` 只有 `sha256(syncKey)`，账号云存档的 key 由 `deriveCloudKey(CLOUD_SECRET, userId)` 派生。
- 迁移脚本遍历 `auth.json` 账号，计算 key/hash，查找 `cloud-saves.json`；不能靠猜或遍历所有 hash。
- 找到后把 `save` 作为候选，`updatedAt` 作为服务器时间。

## 4. 导入校验

服务端在事务内执行：

1. 大小 ≤ 256 KiB。
2. JSON 深度 ≤ 40；禁止 `__proto__` / `prototype` / `constructor`。
3. `version` 必须是 2（先迁移）或 3。
4. 字段白名单与类型校验（沿用 `cloud-save.mjs` 的 `validateSave`，扩展 v3）。
5. 角色/道具/卡池 ID：
   - 已知 ID：接受；
   - 未知 ID：记录 `unknownCharacterIds`/`unknownItemIds` 告警并丢弃，不授予；
   - 不允许通过未知 ID 注入新角色。
6. 数值范围：
   - 金币/契约/信物/积分 ≤ 1e15；
   - 保底计数 ≤ 1e6；
   - 时间戳 ≤ `now + 60s`，超过按 `now` 处理。
7. 迁移后再次校验 v3 结构。

**导入档不保证未被修改。** 这是「以最新存档为主」的代价；因此：

- 导入时清空探索积分和排行榜记录；
- 导入后所有经济计算由服务器接管；
- 导入来源写入 `account_imports`，便于审计。

## 5. 导入流程

```text
玩家登录
  → GET /api/game/v1/state
      ├─ 已有权威档 → 直接进入
      └─ 无 → 前端显示「正在迁移进度」
  → POST /api/game/v1/import { operationId }
      服务器：
        1. 幂等检查 account_imports
        2. 选择来源（账号云 / 同步码 / 本地）
        3. 迁移 v2 → v3
        4. 清零探索积分、周目标
        5. 写 players + account_imports（同一事务）
        6. 提交
  → 返回权威 state
  → 前端清除 localStorage 主存档和备份
  → 服务器删除旧云端记录（异步/同事务后立即）
```

- `account_imports(user_id PK, source, source_updated_at, imported_at)` 扩展为 `migration_jobs` 状态机（PENDING / IMPORTED / CLEANUP_PENDING / COMPLETED / FAILED），见补充约束第 1 节。
- 重复调用返回第一次结果；不重复导入。
- 导入失败（存档损坏/不兼容）时不删除旧数据，返回可读错误，让玩家导出/联系维护者；不自动创建空档覆盖候选数据。

## 6. 删除策略

用户决策：迁移成功后立即删除旧存档副本，统一为服务器权威档。

| 数据 | 处理 |
|---|---|
| 本地 `starfall-guild.save.v2` | 导入成功后前端立即删除 |
| 本地 3 份备份 | 导入成功后立即删除 |
| 本地 `player-id`/`player-name` | 保留（排行榜身份）或改为账号 `playerId` |
| 账号云存档 `save` + `history` | 导入事务成功后删除 |
| 同步码云存档全表 | 功能下线后删除 |
| 排行榜旧积分 | 归档后清空，新赛季重新计 |
| `auth.json` | 保留（Session 仍需要） |
| `cloud-saves.json` | 迁移完成后删除，冷备保留 30 天 |

- 删除前写入 `migration-archive-<timestamp>.json`（权限 600），包含被删的账号云存档、同步码账户、排行榜旧数据。
- 冷备保留 30 天，只用于事故恢复；到期由备份脚本清理。
- 删除操作必须幂等：重复执行不报错。

## 7. 兼容与降级

- 旧前端（v2）只能读旧云存档；服务器拒绝 v2 `PUT /api/cloud/v1/save`。
- 新前端遇到 `rulesVersion` 不一致：服务器以自己为准，返回 `state` + `rulesVersion`；客户端提示「游戏已更新，请刷新」。
- 旧客户端打开新档：`GET /api/game/v1/state` 返回 426 `CLIENT_UPGRADE_REQUIRED`；旧云存档接口只读。
- 存档导出：account 模式允许导出只读存档码用于客服诊断；导入只能走服务器迁移接口，不能直接用存档码覆盖。

## 8. 测试

必须覆盖：

1. v2 → v3 固定样例迁移：字段、时间戳、积分清零。
2. 缺省字段补默认值；未知角色/道具丢弃并告警。
3. 危险键、超大、非法 JSON 拒绝。
4. 导入幂等：同一 `operationId` / 同一用户重复调用只导入一次。
5. 来源选择：账号云 vs 同步码云按服务器 `updatedAt`；本地档只在无服务器档时使用。
6. 导入失败不删除旧数据。
7. 导入成功后旧数据删除；冷备存在且可读。
8. 旧客户端 v2 上传被拒绝（400/426）。
9. 迁移后 `explorePoints=0`、`weeklyGoal=null`，排行榜从零开始。
10. 存档大小、深度、数值边界。

## 9. 风险

- 「自动选最新」仍可能选中被修改的服务器云存档（旧账号云存档没有防篡改）；导入后清零积分是唯一补偿。
- 立即删除不可逆；依赖迁移前备份和 30 天冷备。
- 旧同步码玩家如果丢失同步码，无法迁移；只能重开，需在公告中说明。
- v3 结构变更后，所有历史 v2 云存档必须经过迁移函数，不能直接读。
