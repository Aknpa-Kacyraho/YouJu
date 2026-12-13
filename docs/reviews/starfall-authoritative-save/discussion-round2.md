# 星渡公会：服务器权威存档 · 设计评审（Round 2）

## 0. 你的角色

你是独立架构评审者。Round 1 你建议先冻结四份设计再做 P0；现在四份设计已成稿（摘要如下）。请评审这些设计能否进入实现，重点找结构性漏洞、迁移/回滚风险、P0 范围问题。不要复述已同意的内容，只输出新增/反对/修正意见。

用户已拍板的决策（不要重新讨论）：

- 未登录保留游客本地档。
- 老玩家迁移时系统自动选最新存档；迁移后清空探索积分重新计榜；迁移成功后立即删除旧存档副本，统一为服务器权威档。
- 同步码云存档直接下线。
- 先冻结四份设计，再进入 P0。

## 1. 设计摘要

### 1.1 架构

- 登录后 SQLite 是唯一权威；客户端只提交意图，不提交完整 SaveState。
- 三层边界：
  - 服务端权威：金币/契约、抽卡随机与保底、角色/信物、建筑、远征、任务、好感/魔兽/图鉴、剧情奖励、排行榜。
  - 服务端算、客户端展示：每秒金币（lazy settlement + 客户端插值）、离线收益、产出预览、倒计时。
  - 客户端：页签、弹窗、音量、动画、滚动。
- 身份：游局授权码 → 星渡独立 Session（30 天 HttpOnly）；`userId` 是权威档主键，`playerId` 是排行榜身份。
- 模式：guest（localStorage，可玩，不进排行榜） / account（SQLite，跨设备）。
- API：
  - `GET /api/game/v1/state` 返回完整 state + revision + settledAt + ratePerSecond + rulesVersion。
  - `POST /api/game/v1/action`：`{ operationId, type, payload, expectedRevision? }`，一次动作一个事务。
  - `POST /api/game/v1/import`：一次性迁移，服务端自动选来源。
  - `POST /api/leaderboard/submit` 下线；积分只在 `expedition.claim` 由服务器累加。
- 幂等：`operations(operation_id PK, user_id, action_type, result_json, created_at)`，保留 30 天。
- 并发：多设备允许；无前置确认的动作在最新 state 上重新验证；抽卡/兑换带 expectedRevision，409 返回最新 state。
- 时间：UTC；服务器 now 注入；时间倒退不产生负收益；未来时间戳按 now 处理。
- 随机：服务端 `crypto.randomInt` 注入；抽卡审计保留结果、前后保底、rulesVersion、operationId。
- 限流：IP 120/分钟；抽卡 30/分钟；点击批次 10/分钟；普通动作 60/分钟；导入 5/小时。

### 1.2 存档 v3

- `version: 3`；`lastTickAt` → `lastSettledAt`；新增 `rulesVersion`、`importedFrom`、`importedAt`、`leaderboardResetAt`。
- 迁移 v2→v3：重命名时间字段、补默认值、`explorePoints=0`、`exploreWeek=null`、`weeklyGoal=null`；不修复经济数值。
- 来源选择：
  1. 账号已有 v3 权威档 → 直接用。
  2. 账号云存档 vs 同步码云存档，比较服务器 `updatedAt`，取较新。
  3. 没有服务器档 → 导入本地游客档。
  4. 都没有 → 新建。
- 本地档不参与“最新”比较：本地 `lastTickAt`/文件时间可伪造；只有服务器 `updatedAt` 才可信。
- 导入校验：≤256 KiB、深度 ≤40、危险键拒绝、已知角色/道具 ID 白名单、数值上限、时间戳 ≤ now+60s。
- 导入一次性、原子、幂等；`account_imports(user_id PK, source, source_updated_at, imported_at)`。
- 删除：导入成功后前端删本地主档+3 份备份；服务器删账号云存档和历史；同步码全表下线删除；排行榜归档清空；迁移前写 `migration-archive-<ts>/` 冷备保留 30 天。
- 旧客户端：`GET /api/game/v1/state` 返回 426 `CLIENT_UPGRADE_REQUIRED`；拒绝 v2 PUT。

### 1.3 SQLite

```sql
players(user_id PK, player_id UNIQUE, display_name,
        revision, save_json, save_version, rules_version,
        created_at, updated_at, last_settled_at)

operations(operation_id PK, user_id, action_type, result_json, created_at)
account_imports(user_id PK, source, source_updated_at, imported_at)
leaderboard(player_id PK, display_name, week, week_score, total, updated_at)
leaderboard_weeks(week PK, progress)
schema_migrations(version PK, applied_at)
```

- `PRAGMA journal_mode=WAL; foreign_keys=ON; busy_timeout=5000; synchronous=NORMAL`。
- 每个动作 `BEGIN IMMEDIATE`：幂等检查 → 读 state → lazy settlement → 规则 → UPDATE players + revision + last_settled_at → INSERT operations → 排行榜（如远征领取）→ COMMIT。
- 迁移脚本遍历 `auth.json` 账号，用 `deriveCloudKey(CLOUD_SECRET, userId)` 反算 `cloud-saves.json` 的 hash；同步码账户无 userId，不导入，写冷备。
- 排行榜按用户决策不导入旧积分：归档 `leaderboard.json`，新表为空。
- 备份：`wal_checkpoint(TRUNCATE)` + `VACUUM INTO` + `integrity_check`；恢复停 API、替换、校验、启动。
- 回滚：迁移前可回旧版；迁移后产生新数据不能直接回旧 JSON；需 `sqlite-to-json.mjs`，迁移前演练。
- 预计 5000 账号 × 5 KB ≈ 25 MB；正常 <1 事务/秒。

### 1.4 game-core

- 新增 `apps/starfall-game-core`：纯 TypeScript，无浏览器 API、无 IO、无 React、无 Date.now/Math.random。
- API：`createInitialState`、`settle`、`applyAction(state, action, ctx)`、`migrateState`、`ratePerSecond`、`view`。
- `RuleContext { now, random, rulesVersion }`。
- 内容拆分：`content-data.ts`（规则数据）进 game-core；`content-art.ts`（art/voice 路径）留前端。
- 构建：esbuild 打包 `src/index.ts` → `apps/starfall-server/game-core.mjs`；前端直接 import 源码。
- 服务端是唯一权威执行者；客户端规则版本只用于提示刷新，不影响权威结果。
- 测试：现有 systems 测试迁移、固定种子 100 局、抽卡/保底/十连 100、迁移、lazy settlement、点击批次、静态检查禁止浏览器 API。

### 1.5 UI 规则

- 未拥有角色详情：隐藏语音和招募动画入口，显示“招募后解锁”；不请求资源 URL。
- 资源仍是静态文件，可直接访问；作为已知限制记录，不做资源门禁。
- 十连 100，保留十连至少 1 SR、新手首十连 SSR；余额不足整单失败；重复 operationId 不重复抽。

## 2. 请重点评审

1. **自动选最新**：只在服务器 `updatedAt` 之间比较，本地档只在无服务器档时导入。这个规则是否足够防止“改本地时间覆盖服务器”？有没有遗漏的来源（例如同步码账户没有 userId）？
2. **立即删除 + 30 天冷备**：是否足够安全？删除顺序、失败恢复、幂等性有没有漏洞？
3. **SQLite 事务边界**：`BEGIN IMMEDIATE` + 单行 UPDATE + operations 是否足够？多设备并发、进程崩溃、响应丢失时会不会重复执行或丢进度？
4. **P0 范围**：四份设计里的 P0 是否仍然过大？如果必须再砍，先砍什么、绝不能砍什么？
5. **排行榜新赛季**：归档旧榜、清空、从 SQLite 重新聚合，会不会丢失玩家身份或历史？`playerId` 与 `userId` 的映射有没有坑？
6. **game-core 构建**：`apps/starfall-game-core` + esbuild 单文件产物是否可行？前端 import 跨目录源码、服务端 import 产物，版本不一致怎么处理？
7. **迁移脚本反查**：`deriveCloudKey(CLOUD_SECRET, userId)` 反算账号云存档，依赖密钥可用；密钥丢失/轮换时怎么办？
8. **UI 锁**：未拥有角色隐藏入口但不做资源门禁，是否满足“不允许查看”的产品语义？需要补什么提示？
9. **十连 100**：保留保底规则后，经济上还有什么需要注意的？
10. **有没有你认为必须在写代码前补进设计的东西？**

## 3. 输出要求

请输出：

1. 结论：可以进入 P0 / 需修正后再进入 / 不建议进入
2. 必须修正项（按 P0 阻塞排序）
3. 可以推迟项
4. 新增风险
5. 对四份设计的逐份意见（只写有问题的部分）
6. 一句话最终判断

不要复述设计摘要，不要泛泛而谈“要注意安全”。
