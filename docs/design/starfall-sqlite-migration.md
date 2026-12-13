# 星渡公会：SQLite 迁移与运维

> 状态：冻结候选 v1（2026-12-13）
> 关联：`starfall-authoritative-architecture.md`、`starfall-save-v3.md`、`starfall-p0-implementation-constraints.md`
> 冲突时以补充约束为准。

## 1. 为什么迁 SQLite

现状 `cloud-saves.json` 是「所有账户一个文件、每次写入全量重写 + fsync + .bak」。它适合低频手动云存档，不适合服务器权威：

- 每个玩家每次购买/抽卡/领奖都会写库；全量重写 5000 账户的文件不可接受。
- 需要事务：扣费、发奖、幂等记录必须原子提交。
- 需要按 `userId` 查档、按 `operationId` 去重、按周聚合排行榜。

候选对比：

| 方案 | 结论 |
|---|---|
| 继续单 JSON | 否决：写放大、并发困难 |
| 每账户一个 JSON | 否决：文件管理、事务、备份复杂 |
| SQLite（`node:sqlite`） | 采用：Node 26 内置、单文件、事务、索引 |

不引入 PostgreSQL、Redis、消息队列、连接池。

## 2. 数据库

- 文件：`/opt/starfall/data/starfall.db`
- 引擎：Node 内置 `node:sqlite` 的 `DatabaseSync`
- 单实例、短事务、同步 API；禁止在事务内做网络/文件 IO/长计算。

### 2.1 PRAGMA

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;
PRAGMA synchronous = NORMAL;
```

### 2.2 Schema v1

```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  user_id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  revision INTEGER NOT NULL,
  save_json TEXT NOT NULL,
  save_version INTEGER NOT NULL,
  rules_version TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_settled_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS operations (
  user_id TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  result_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, operation_id)
);
CREATE INDEX IF NOT EXISTS idx_operations_user_time
  ON operations(user_id, created_at);

CREATE TABLE IF NOT EXISTS account_imports (
  user_id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  source_updated_at INTEGER,
  imported_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS migration_jobs (
  user_id TEXT PRIMARY KEY,
  migration_id TEXT NOT NULL UNIQUE,
  source TEXT NOT NULL,
  source_fingerprint TEXT,
  status TEXT NOT NULL,
  imported_revision INTEGER,
  started_at INTEGER NOT NULL,
  committed_at INTEGER,
  cleanup_completed_at INTEGER,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS player_identities (
  player_id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS leaderboard_seasons (
  season_id TEXT PRIMARY KEY,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  status TEXT NOT NULL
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

CREATE TABLE IF NOT EXISTS leaderboard_weeks (
  week TEXT PRIMARY KEY,
  progress INTEGER NOT NULL DEFAULT 0
);
```

- `players.save_json` 是完整 v3 `SaveState`；`last_settled_at` 冗余存一份，便于对账和查询。
- `operations.result_json` 只存返回给客户端的动作结果，不存请求正文和存档正文；`request_hash` 防止同一 operationId 对应不同请求（补充约束第 3 节）。
- `player_identities.player_id` 永久稳定；`players.player_id` 外键引用它；排行榜引用 `player_id`。
- `migration_jobs` 是迁移状态机；`account_imports` 保留为兼容/审计，P0 以 `migration_jobs` 为准。
- 历史快照 P1 再加 `player_snapshots(user_id, revision, save_json, created_at)`，最多 5 份；P0 不做。

### 2.3 事务边界

每个动作：

```text
BEGIN IMMEDIATE
  SELECT players WHERE user_id = ?
  幂等检查：SELECT operations WHERE operation_id = ?
  如果存在 → 返回 result_json，ROLLBACK/COMMIT
  Lazy settlement（按 now - last_settled_at）
  执行规则
  UPDATE players（state, revision+1, updated_at, last_settled_at）
  INSERT operations
  （如果是远征领取）UPDATE leaderboard / leaderboard_weeks
COMMIT
```

- 事务内不调用网络、不写日志文件、不发 SSE。
- 失败回滚，返回 5xx；不部分提交。

## 3. 迁移脚本

`apps/starfall-server/migrate-to-sqlite.mjs`

### 3.1 前置

1. 停 `starfall-api`。
2. 备份 `cloud-saves.json`、`auth.json`、`leaderboard.json`，验证可读。
3. 运行 `migration-preflight.mjs` 只读预检：账号数、找到的账号云档数、缺失数、同步码账户数、解析失败数、`CLOUD_SECRET` 可用性；存在无法解释的缺失则禁止迁移。
4. 确认 `STARFALL_CLOUD_SECRET` 可用（用于反算账号云存档 key）。
5. 目标目录可写；磁盘剩余空间 ≥ 3 倍当前 JSON 大小。

### 3.2 步骤

1. 创建 `starfall.db`，执行 schema，写入 `schema_migrations(1)`。
2. 读 `auth.json` 的 `accounts`。
3. 对每个 `userId`：
   - `key = deriveCloudKey(CLOUD_SECRET, userId)`；`hash = sha256(key)`；
   - 在 `cloud-saves.json` 查 `accounts[hash]`；
   - 有存档：取 `save`，执行 v2→v3 迁移，清零探索积分/周目标，插入 `players`；
   - 无存档：插入 v3 初始档；
   - 写 `account_imports(source='account-cloud' | 'none', source_updated_at)`；
   - `player_id` 取 `auth.json` 账号的 `playerId`；`display_name` 取账号昵称。
4. 同步码账户不导入：没有 `userId`，无法归属；写入冷备，不参与账号自动候选。
5. 排行榜按用户决策**不导入旧积分**：`leaderboard.json` 归档为 `leaderboard-archive-<timestamp>.json`，创建 `season_id="S1"`，新表为空，进入新赛季；`player_identities` 保留历史身份。
6. 对账：
   - 账号数 = `players` 行数；
   - 每个账号的 `revision`、`checksum`、关键字段哈希与源一致（迁移函数只改版本/时间戳/积分）；
   - 失败账号写入 `migration-report-<timestamp>.json`，不阻塞其他账号。
7. `PRAGMA integrity_check` 必须返回 `ok`。
8. 关闭 DB，退出码非 0 表示有失败账号。

### 3.3 幂等

- 脚本检测 `schema_migrations` 是否已有版本 1；已有则默认跳过，`--force` 才重建（会拒绝覆盖非空 `players`）。
- 单账号导入使用 `INSERT OR IGNORE`；重复执行不重复插入。
- 迁移脚本只读源 JSON，不修改、不删除。

### 3.4 冷备

- 迁移前把 `cloud-saves.json`、`auth.json`、`leaderboard.json` 复制到 `migration-archive-<timestamp>/`，权限 600。
- 迁移后旧数据删除流程见第 5 节；冷备保留 30 天。

## 4. 备份与恢复

### 4.1 备份

新增 `apps/starfall-server/backup-db.mjs`：

1. 打开 DB（只读）。
2. `PRAGMA wal_checkpoint(TRUNCATE)`。
3. `VACUUM INTO '<backup>/starfall-<date>.db'`。
4. 打开备份，`PRAGMA integrity_check`。
5. 输出文件大小、schema 版本、`players` 行数。
6. 同时复制 `auth.json`、`migration-archive/`（如有）。
7. 保留 30 天；`leaderboard` 相关旧 JSON 保留 14 天。

`deploy/starfall/backup-leaderboard.sh` 改为调用 `backup-db.mjs`，不再只复制 JSON。

### 4.2 恢复

1. 停 `starfall-api`。
2. 备份当前 `starfall.db`（即使损坏也保留现场）。
3. 用备份快照替换 `starfall.db`；删除残留 `-wal`/`-shm`。
4. `PRAGMA integrity_check`。
5. 启动 `starfall-api`。
6. 验证：账号数、随机账号 state、排行榜、登录、抽卡、购买、多设备。
7. 恢复完成后再开放流量。

### 4.3 回滚

- **代码回滚 ≠ 数据回滚。**
- 迁移前：可直接回旧版 + 旧 JSON。
- 迁移后未产生新数据：可回旧版 + 旧 JSON（旧 JSON 仍在冷备）。
- 迁移后已产生新数据：不能直接回旧 JSON，否则丢失新进度。
  - 优先回滚应用代码，保留 SQLite 数据访问层；
  - 如必须退回旧存储，先运行 `sqlite-to-json.mjs` 导出，再人工核对；
  - 导出工具必须在迁移前写好并演练，不能出事故后临时写。

## 5. 删除旧数据

用户决策：迁移成功后立即删除活动数据，冷备保留 30 天。

| 数据 | 时机 | 方式 |
|---|---|---|
| `cloud-saves.json` 账号记录 | 该账号导入成功后 | 从 JSON 删除并原子重写；全量迁移完成后可整体归档删除 |
| `cloud-saves.json` 同步码账户 | 同步码功能下线后 | 冷备后删除整个文件 |
| `leaderboard.json` | 上线时 | 归档为 `leaderboard-archive-<timestamp>.json`，清空 |
| 本地主存档/备份 | 前端导入成功后 | `clearSave()` + 清备份 key |
| `auth.json` | 保留 | Session 仍需要 |

- 删除前写冷备；删除操作幂等。
- `migration-archive/` 权限 600，不进静态目录。
- 30 天后由备份脚本清理；清理前输出清单。

## 6. 2 GB VPS 与性能

- 预计数据量：5000 账号 × 约 5 KB ≈ 25 MB；加索引、WAL、operations 记录，通常 <100 MB。
- 正常负载：几十活跃玩家 × 每天 100–200 次动作 ≈ 每秒 <1 次事务，SQLite 足够。
- 需要防的是：恶意高频请求、长事务、operations 无限增长。
- 措施：
  - 限流（见架构文档第 8 节）；
  - `operations` 保留 30 天，每日清理；
  - 事务内只做内存计算 + 单行更新；
  - `busy_timeout=5000`；
  - 不做连接池、不做后台队列。
- 触发再评估的阈值：`starfall.db` > 500 MB、写入 p95 > 200 ms、`integrity_check` 频繁失败、活跃玩家 > 500。

## 7. 部署顺序

1. 本地构建 game-core，跑规则/API/迁移测试。
2. 上传 `server/*.mjs`、`game-core.mjs`、迁移脚本。
3. 停 `starfall-api`。
4. 备份 JSON。
5. 运行 `migrate-to-sqlite.mjs`，检查报告与 `integrity_check`。
6. 启动新版 `starfall-api`。
7. smoke：健康检查、登录、读档、抽卡、购买、远征领取、排行榜。
8. 部署新前端 `dist`。
9. 关闭旧云存档写接口（`PUT /api/cloud/v1/save` 返回 410）。
10. 观察 24 小时；清理旧 JSON 活动数据（冷备保留）。

回滚窗口：第 5 步之前可回旧版；第 6 步之后产生新数据，只能按第 4.3 节处理。

## 8. 测试

- `migrate-to-sqlite.test.mjs`：临时目录 + fixture `auth.json`/`cloud-saves.json`；断言账号导入、v3 迁移、积分清零、幂等、对账、失败隔离。
- `backup-db.test.mjs`：`VACUUM INTO` 快照可打开、`integrity_check` 通过、行数一致。
- `sqlite-to-json.test.mjs`：导出可解析、字段完整、v3 降级 v2 的已知损失。
- 并发测试：两个动作同时提交，revision 单调，无丢失更新。
- 崩溃恢复：事务中途 kill，重启后 `integrity_check` 通过。
- 恢复演练：在临时目录完整走一遍恢复流程。

## 9. 风险

- `node:sqlite` 的 API 在 Node 版本升级时可能变化；部署镜像必须固定 Node 26.7.0。
- WAL 模式下只复制 `starfall.db` 不是一致备份；必须用 `VACUUM INTO` 或 checkpoint。
- 立即删除旧数据不可逆；依赖冷备和迁移前备份。
- 迁移脚本依赖 `CLOUD_SECRET`；密钥丢失会导致账号云存档无法反查，迁移前必须确认密钥可用并备份。
- 单实例假设不变；多实例需要重新设计。
