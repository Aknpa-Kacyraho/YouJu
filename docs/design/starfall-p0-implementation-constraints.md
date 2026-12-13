# 星渡公会：P0 实施补充约束 v1

> 状态：冻结候选 v1（2026-12-13）
> 依据：Round 2 外部评审结论「需修正后再进入 P0」
> 效力：本文件覆盖四份设计中的冲突段落；四份设计继续有效，冲突以本文为准。
> 关联：`starfall-authoritative-architecture.md`、`starfall-save-v3.md`、`starfall-sqlite-migration.md`、`starfall-game-core.md`

## 0. 结论

架构方向不变：SQLite 单一权威、服务端执行规则、客户端提交意图、game-core 共享规则。

进入 P0 前必须钉死四件事：

1. 迁移状态机与重复请求恢复协议。
2. 操作幂等（账号作用域 + 请求摘要）。
3. 身份映射（`playerId` 永久稳定）。
4. 数据库事务、崩溃恢复、备份恢复的真实测试。

其余问题不扩张成新一轮架构重构。

## 1. 迁移状态机（覆盖架构第 4.3、10 节；save-v3 第 5、6 节）

### 1.1 问题

「SQLite 提交成功」「响应到达客户端」「客户端删除本地档」「服务端删除旧云档」是四个不同事件。当前设计把「导入成功」当成一个瞬间，网络中断/进程崩溃会产生双事实来源或客户端误判。

### 1.2 表

```sql
CREATE TABLE IF NOT EXISTS migration_jobs (
  user_id TEXT PRIMARY KEY,
  migration_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,              -- account-cloud | guest-local | new
  source_fingerprint TEXT,          -- 源存档 sha256 + 来源标识
  status TEXT NOT NULL,             -- PENDING | IMPORTED | CLEANUP_PENDING | COMPLETED | FAILED
  imported_revision INTEGER,
  started_at INTEGER NOT NULL,
  committed_at INTEGER,
  cleanup_completed_at INTEGER,
  last_error TEXT
);
```

### 1.3 状态流转

```text
PENDING
  ├─ 导入失败 → FAILED（原始数据不动）
  └─ SQLite 事务提交成功 → IMPORTED
        └─ 服务端旧数据清理完成 → CLEANUP_PENDING
              └─ 客户端确认本地清理完成 → COMPLETED
```

- `IMPORTED`：SQLite 已是权威；旧在线数据还没删。
- `CLEANUP_PENDING`：服务端旧数据已删；等客户端清理本地。
- `COMPLETED`：客户端也确认清理完成。
- 任一步失败写 `last_error`，不倒退状态；`IMPORTED` 不会回到 `PENDING`。

### 1.4 API 语义

`POST /api/game/v1/import` 返回：

```json
{
  "ok": true,
  "data": {
    "migrationStatus": "IMPORTED",
    "cleanupRequired": true,
    "importedRevision": 7,
    "state": { "...": "..." }
  }
}
```

- `PENDING` / `FAILED`：返回错误，不创建空档覆盖候选数据。
- `IMPORTED` / `CLEANUP_PENDING`：返回现有权威档 + `cleanupRequired`，客户端继续清理本地，不重新导入。
- `COMPLETED`：返回现有权威档，`cleanupRequired=false`。

新增 `POST /api/game/v1/import/cleanup-ack`：客户端本地清理完成后调用，服务器把状态推进到 `COMPLETED`。调用幂等。

### 1.5 清理顺序

1. SQLite 提交成功。
2. 确认迁移冷备可读（含原始数据、映射、哈希）。
3. 更新 `migration_jobs.status=IMPORTED`。
4. 删除服务端旧在线数据；成功 → `CLEANUP_PENDING`。
5. 返回权威档 + `cleanupRequired=true`。
6. 客户端删除本地主档和备份；失败则下次登录重试，不重新导入。
7. 客户端 `cleanup-ack`；服务器 → `COMPLETED`。

**禁止**在 SQLite 提交后、冷备确认前删除唯一旧副本。**禁止**导入失败时自动新建空档覆盖候选数据。

### 1.6 恢复

- 服务启动扫描 `IMPORTED` / `CLEANUP_PENDING`，重试清理；清理幂等。
- `PENDING` 超过 10 分钟视为异常，标记 `FAILED` 并保留原数据，等待人工处理。
- `FAILED` 不自动重试；玩家可重新发起 import（新的 `migration_id`），候选数据仍可用。

## 2. 同步码退出自动迁移候选（覆盖架构第 4.3 节；save-v3 第 3.1、3.4 节）

自动来源规则简化为：

| 情况 | 处理 |
|---|---|
| 已有 SQLite 权威档 | 直接使用 |
| 无 SQLite 档，有账号云存档 | 导入账号云存档 |
| 无 SQLite 档、无账号云存档，有游客本地档 | 导入游客本地档 |
| 三者都没有 | 新建初始档 |
| 只有同步码云存档 | 不自动导入，只进冷备 |

理由：

- 同步码没有可信 `userId` 归属，可能被多人使用或转移。
- `updatedAt` 只能说明写入时间，不能证明所有权，也不能证明进度更新。
- 同步码已决定下线，不再扩大迁移范围。

- 账号云存档和游客本地档同时存在：选账号云存档，不合并。
- 同步码旧数据只进 `migration-archive/`，不参与账号候选。
- 如未来需要同步码迁移，单独设计所有权确认流程，不进 P0。

## 3. 操作幂等（覆盖架构第 5.2、7 节；sqlite 第 2.2 节）

### 3.1 表

```sql
CREATE TABLE IF NOT EXISTS operations (
  user_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, operation_id)
);
```

- 复合主键：不同账号可以复用同一个 UUID，不冲突。
- `request_hash = sha256(action_type + canonical(payload))`。
- 同 `user_id + operation_id`：
  - `request_hash` 相同 → 返回原 `result_json`；
  - `request_hash` 不同 → `409 OPERATION_CONFLICT`，不执行。
- `result_json` 必须能原样恢复结果（抽卡结果、奖励明细、revision），不能只存成功标记。

### 3.2 保留策略

| 动作 | 保留 |
|---|---|
| 抽卡、兑换、远征领取、剧情/任务奖励、导入 | 长期（≥180 天，成本低，建议永久） |
| 普通可重试动作（购买、升级、上阵、改名） | 30 天 |

- 清理只针对普通动作；不可重复动作不因记录过期而重新执行。
- 过期请求：客户端 `operationId` 使用 UUID，服务端拒绝 `createdAt` 早于当前 Session 创建时间的不可重复动作（见 3.3）。

### 3.3 请求时效

- 动作请求带 `clientTime` 只用于日志，不参与判断。
- 服务器记录 `operation_created_at`；不可重复动作若 `now - created_at > 24h`，拒绝 `STALE_OPERATION`。
- 同一 `operationId` 在保留期内永远返回原结果。

## 4. 事务语义（覆盖架构第 7 节；sqlite 第 2.3 节）

### 4.1 标准顺序

```text
BEGIN IMMEDIATE
  SELECT operation WHERE user_id=? AND operation_id=?
    └─ 存在：校验 request_hash → 返回原结果 → COMMIT
  SELECT state WHERE user_id=?
  lazy settlement（内存）
  校验 expectedRevision（如提供）
  执行规则（内存）
  业务失败 → ROLLBACK，返回错误，不写 operation
  UPDATE players
    SET save_json=?, revision=revision+1, updated_at=?, last_settled_at=?
    WHERE user_id=? AND revision=?
    └─ changes != 1 → ROLLBACK，409 STATE_CONFLICT
  INSERT operation（成功结果）
  UPSERT leaderboard（如远征领取）
COMMIT
```

### 4.2 失败分类

| 情况 | 写 operation | 事务 |
|---|---|---|
| 成功 | 是 | 提交 |
| 余额不足/已领取/条件不满足 | 否 | 回滚 |
| revision 冲突 | 否 | 回滚 |
| 非法 payload | 否 | 不进入事务 |
| 内部异常 | 否 | 回滚 |
| 同 operationId 重放 | 返回原结果 | 只读 |

- 结算与动作同一事务；业务失败不留下 revision 变化。
- `UPDATE ... WHERE revision=?` 必须检查 affected rows。
- 幂等检查必须在事务内，不能事务外先查。

### 4.3 崩溃与响应丢失

必须用真实测试验证：

1. `COMMIT` 返回后强制 kill 进程 → 重启后数据保留。
2. `COMMIT` 前 kill → 重启后回滚。
3. 响应丢失后客户端重试 → 返回原结果，不重复执行。
4. `-wal` / `-shm` 未被 checkpoint 时，备份仍完整。

## 5. playerId 永久身份（覆盖架构第 4.1 节；sqlite 第 2.2 节）

```sql
CREATE TABLE IF NOT EXISTS player_identities (
  player_id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'  -- active | deleted
);
```

规则：

- `playerId` 一旦分配永久稳定；退出重登不变。
- `userId` 与 `playerId` 一对一；不允许重新分配历史 `playerId`。
- 账号删除不自动删除排行榜历史身份；标记 `status=deleted`，保留历史。
- 游客 `playerId` 只存在 localStorage，不进入 `player_identities`，不进排行榜。
- 登录时创建/绑定账号 `playerId`，不继承游客排行榜积分。
- `players.player_id` 外键引用 `player_identities.player_id`。
- 排行榜记录引用 `player_id`，不引用 `user_id`。

## 6. 排行榜赛季与归档（覆盖架构第 5.6 节；sqlite 第 2.2 节）

```sql
CREATE TABLE IF NOT EXISTS leaderboard_seasons (
  season_id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  status TEXT NOT NULL              -- active | archived
);

CREATE TABLE IF NOT EXISTS leaderboard_scores (
  season_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  week TEXT NOT NULL,
  week_score INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_id)
);

CREATE TABLE IF NOT EXISTS leaderboard_archive (
  season_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  week TEXT NOT NULL,
  week_score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  weekly_rank INTEGER,
  overall_rank INTEGER,
  archived_at INTEGER NOT NULL,
  PRIMARY KEY (season_id, player_id, week)
);
```

- 上线创建 `season_id = "S1"`（或日期），旧 `leaderboard.json` 归档后新表为空。
- 清空积分不等于删除身份；`player_identities` 保留。
- 远征领取和排行榜更新同一事务：

```text
验证远征归属 → 验证未领取 → 结算奖励 → 标记已领取
→ 增加 explorePoints → UPSERT leaderboard_scores
→ UPSERT leaderboard_weeks → INSERT operation → COMMIT
```

- 不先写游戏档再异步写榜。
- `leaderboard_weeks` 只保留当前赛季周进度；历史赛季归档到 `leaderboard_archive`。

## 7. 迁移预检与密钥（覆盖 sqlite 第 3 节）

### 7.1 预检

新增 `migration-preflight.mjs`，只读，不修改任何数据。输出：

- `auth.json` 账号数；
- 找到账号云存档数；
- 缺失账号云存档数；
- 同步码账户数；
- 重复映射/重复 playerId 数；
- JSON 解析失败数；
- 存档 schema 校验失败数；
- `CLOUD_SECRET` 是否存在、长度是否 ≥32；
- 抽样校验：随机 3 个账号，用 `deriveCloudKey` 计算 hash，确认能在 `cloud-saves.json` 找到（或明确说明没有云档）。

存在任何无法解释的缺失 → 禁止正式迁移。

### 7.2 密钥

- 迁移前确认 `CLOUD_SECRET` 正确，并在密码管理流程中保留快照；**不写入 SQLite、不写入冷备、不提交仓库**。
- 记录 `cloudKeyAlgorithm = "hmac-sha256-starfall-cloud-v1"`。
- 未来轮换密钥时增加 `keyVersion`，保留旧算法和旧密钥，不做原地覆盖。
- 冷备包含：原始 `cloud-saves.json`、`auth.json`、`leaderboard.json`、映射清单、每账号来源/结果、文件 sha256、脚本版本、DB schema 版本、迁移时间、`integrity_check` 结果。
- 冷备目录权限 600，不被常规清理任务删除；30 天后由显式脚本清理并记录清单。

## 8. validateState 跨字段校验（覆盖 save-v3 第 4 节）

分四层：

1. 结构校验：字段类型、对象/数组长度、大小、深度、危险键。
2. ID 白名单：角色/道具/卡池/剧情/章节/远征地点/商店条目必须是已知 ID；未知 ID 告警并丢弃（不授予）。
3. 数值边界：金币/契约/信物/积分 ≤1e15；保底计数 0..1e6；时间戳 ≤ now+60s。
4. 跨字段不变量：
   - `characters.owned=false` 时 `stars=0`；`stars` 0..3；`shards≥0`；`affection` 0..100。
   - `activeCharacter` 必须已拥有或为 null。
   - `gacha` / `banners` pity 非负；`banners` 的 bannerId 已知。
   - `expedition.active.characterId` 必须已拥有；`monsterIds` 必须是已知魔兽且数量为 2。
   - `items` 的 itemId 已知；等级在 0..max。
   - `exploreWeek.week` / `weeklyGoal.week` 格式有效；`weeklyGoal.claimed` 是已知 tier。
   - `viewedStories` 是已知 story；`eventStoriesViewed` 是已知章节。
   - `createdAt <= lastSettledAt`；`lastSettledAt >= 0`。
   - `onboardingRewarded`、`firstTenDone` 为布尔。

拒绝结构上不可能成立的存档；不自动修复经济数值。失败时保留原始冷备和明确原因。

## 9. game-core 构建身份（覆盖 game-core 第 6 节）

### 9.1 两个版本概念

- `RULES_VERSION`：游戏规则语义版本（抽卡概率、经济公式、保底规则）。
- `BUILD_ID` / `CONTENT_HASH`：构建身份，任何代码/数据改动都变化。

构建产物导出：

```ts
export const RULES_VERSION = "3.0.0";
export const BUILD_ID = "2026-12-13T12:00:00Z-abc123";
export const CONTENT_HASH = "sha256:...";
```

- 存档 `rulesVersion` 只记录 `RULES_VERSION`。
- 部署脚本校验：server `game-core.mjs` 的 `CONTENT_HASH` 必须等于前端 `dist` 构建时记录的 hash；不一致拒绝启动/部署。
- 构建顺序：`typecheck → game-core tests → build game-core → verify content hash → build frontend → build server → integration tests`。
- 前端独立部署但服务端仍是旧规则 → 部署检查失败；不允许。

### 9.2 随机源

- 生产：`crypto.randomInt` / `randomBytes`；注入 `ctx.random`。
- 测试：seeded PRNG。
- 客户端不能控制随机源；抽卡结果只在事务提交成功后生效。
- 不为“前端预览一致”把权威随机结果提前发给客户端。

### 9.3 测试补充

除固定种子 100 局外，增加：

- 余额最低、刚好足够、余额不足；
- 保底临界点（硬保底前 1 抽、十连跨保底）；
- 连续十连；
- 最大离线时长、时间回退、未来时间戳；
- 重复 operationId；
- 多设备不同 revision；
- 规则版本升级后的旧存档读取；
- 随机数边界（0、接近 1）。

## 10. GET 结算语义（覆盖架构第 5.1、6 节）

- `GET /api/game/v1/state` **只读**，不写库、不增加 revision。
- 返回 `state`、`revision`、`settledAt`、`ratePerSecond`、`rulesVersion`、`serverNow`。
- 客户端展示：`gold + ratePerSecond × max(0, serverNow - settledAt)/1000`，只用于显示，不参与任何计算。
- 新增 `POST /api/game/v1/session.enter`：结算并写库，返回 `OfflineReport`；首次打开、换设备、页面恢复可见时调用（客户端节流 ≥30 秒）。
- 每次动作前服务器结算；结算与动作同一事务。
- 结算上限：`effectiveMs = min(max(0, now - lastSettledAt), capMs)`；`now < lastSettledAt` 时 `effectiveMs=0`，`lastSettledAt=max(lastSettledAt, now)`。
- 时间统一毫秒、UTC；`lastSettledAt` 单调递增。
- 服务器时间跳变：单次结算收益不超过离线上限；记录告警。

## 11. Session 与授权码（补充架构第 4.1 节）

P0 必须验证现有实现满足：

- 游局授权码一次性消费、有有效期、并发兑换只能成功一次。
- 星渡 callback 对同一 code 幂等；失败不创建 Session。
- Session 过期（30 天）和登出撤销；`sg_session` 为 HttpOnly、Secure（生产）、SameSite=Lax。
- 写操作校验 `Origin`；跨站 POST 不带 Cookie。
- 不在日志记录 code、Session、Cookie。
- 若现有游局授权码消费不是原子，P0 阻塞，先修。

## 12. P0 / P1 / P2 范围

### P0（上线阻塞，必须全部完成）

- SQLite schema、备份、恢复、`integrity_check`。
- Session 身份与账号初始化。
- `GET /state`、`session.enter`、`action`、`import`、`cleanup-ack`。
- 事务、幂等、revision、operation 记录。
- 全部经济动作服务端化（开发可分核心链/其余两批，但 account 模式必须一次性切换，不做半权威上线）。
- 游客档/账号云档导入、迁移状态机、冷备。
- 排行榜新赛季、远征积分同事务。
- 崩溃/响应丢失/恢复演练。
- 十连 100、十连保底、新手首十连。
- 未拥有角色语音/动画 UI 锁。

### P1

- 其余系统逐步迁 game-core（如果 P0 未一次迁完）。
- 旧客户端 426、旧云存档写接口关闭。
- 旧在线数据清理、冷备 30 天后清理。
- 前端全部切 account API 后的回归。

### P2

- 抽卡审计查询 UI、历史赛季展示、监控、复杂规则版本兼容、资源门禁。

### 绝不能砍

- 服务端权威验证与事务原子性。
- 迁移前可恢复备份、迁移后故障恢复演练。
- 迁移状态机、幂等、身份映射。

## 13. 验收清单

进入 P0 前：

- [ ] 迁移状态机表与 API 语义确认。
- [ ] 同步码退出自动候选确认。
- [ ] operationId 复合主键 + request_hash + 保留策略确认。
- [ ] 事务顺序、失败分类、affected rows 检查确认。
- [ ] playerId 永久身份规则确认。
- [ ] 排行榜 season 与归档表确认。
- [ ] 迁移预检与密钥策略确认。
- [ ] validateState 四层校验确认。
- [ ] game-core BUILD_ID/CONTENT_HASH 与部署检查确认。
- [ ] GET 只读 + session.enter 语义确认。
- [ ] Session/授权码原子性验证。
- [ ] P0 范围与「不做半权威上线」确认。

P0 完成后：

- [ ] 真实 kill 进程恢复测试通过。
- [ ] 备份/恢复演练通过。
- [ ] 重复 operationId 不重复执行。
- [ ] 两个设备并发不丢进度。
- [ ] 游客导入后积分归零、旧数据删除、冷备可读。
- [ ] 十连 100 与保底测试通过。
- [ ] 未拥有角色无语音/动画入口。
