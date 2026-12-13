# 星渡公会 v1.3.5 发布基线（2026-12-13）

> 状态：P2 遗留修复（server + game-core + 前端展示），已于 2026-12-13 部署生产
> 基于 v1.3.4（server patch）与前端 1.3.3
> 部署记录：`docs/verification/starfall-v1.3.5-production-deploy-2026-12-13.md`

## 1. 修复

### 1.1 周榜历史归档

- 跨周写入分数前，把上一周正分榜归档到 `leaderboard_archive`，并重置当前周指针与周分；赛季 `total` 保留。
- `GET /api/game/v1/leaderboard?week=` 的历史周优先读归档；尚未触发归档的周仍回退 `leaderboard_scores`。
- 归档按 `week < 当前周` 触发，避免历史回填把当前周数据错误归档。
- 复用既有 `leaderboard_archive` 表，无数据库迁移。

### 1.2 auth.json 双损坏

- 主文件与 `.bak` 同时不可读时不再静默从空数据开始：坏档重命名为 `.corrupt-<timestamp>` 保留现场，记录 `console.error`，并在 `/api/health` 的 `auth.degraded` 暴露。
- 主文件损坏但 `.bak` 可用时，先把坏主文件隔离，再从备份恢复主文件。
- 服务仍可启动并写入新数据；坏档保留供人工恢复。

### 1.3 导入后云档清理

- 导入、重试、`cleanup-ack` 统一通过同一清理函数删除账号旧云档；云档存储未初始化视为无残留。
- `cleanup-ack` 在云档仍可读时不再标记 `COMPLETED`，返回 `cloudCleanupPending: true`，由客户端重试。
- 服务启动时扫描 `IMPORTED` / `CLEANUP_PENDING` 迁移记录并重试删除云档；只更新服务端清理状态，不代替客户端 ack。
- 清理失败不再被静默吞掉，响应暴露待清理状态。

### 1.4 gacha 保底展示与时间注入

- 抽卡结果面板仅在 `banner.allowUR` 时显示 UR 保底；常驻池不再展示不存在的 UR 保底，列数同步调整。
- `pull` 写回 `lastSettledAt` 改用注入的 `now`，移除共享规则包内直接调用 `Date.now()`。

### 1.5 `session.enter` 幂等

- `session.enter` 写入 `operations` 作为幂等记录（不写永久 `action_receipts`，避免每次进入永久增行）。
- 相同 `operationId` 重试返回原结果，不重复推进 revision；不同 `operationId` 的进入仍按时间正常结算。
- 重放响应返回当前权威 `state`，前端不会再因缺 `state` 覆盖存档。
- 客户端缺失 `operationId` 时由服务端生成随机 ID，替换秒级兜底。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.4 |
| `starfall-server` | 1.3.2 |
| `starfall-game-core` | 1.3.2（`RULES_VERSION` 3.0.0 不变） |
| 部署整体 | `starfall-release-v1.3.5` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- `starfall-game-core`：35 tests 通过；build 生成 `game-core.mjs`。
- `starfall-server`：全部 mjs 套件通过（auth、cloud-save、game-store、game-api、leaderboard、claim、migration、cleanup、backup、export、kill-recovery）。
- `starfall-guild`：70 tests 通过；build 成功（1.3.4）。
- 新增覆盖：跨周归档/历史周查询、auth 双损坏隔离、清理失败不完成、启动对账、session.enter 重放、抽卡注入时间。
- 未执行：真实浏览器端到端、生产真实账号的迁移/清理故障注入。

## 4. 部署

- 替换 `/opt/starfall/server/`（新增/更新的 server 文件与 `game-core.mjs`），重启 `starfall-api`。
- 替换 `/opt/starfall/dist` 内容，重启 `starfall-web`；不得替换目录本身（bind mount inode）。
- 部署前备份 `starfall.db`、`auth.json`、`cloud-saves.json` 及 release-state。
- 回滚：恢复 `/opt/starfall/archive/v-pre-v1.3.5/{server,dist}` 与对应数据备份，重启两个容器。
