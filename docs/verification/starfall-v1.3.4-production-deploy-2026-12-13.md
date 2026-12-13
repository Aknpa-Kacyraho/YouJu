# 星渡 v1.3.4 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.4` / commit `8f25c2c`
> 范围：server-only；前端保持 v1.3.3（`assets/index-_y85nyf7.js`）
> 基线文档：`docs/verification/starfall-release-v1.3.4.md`

## 1. 部署前

- 生产 release-state 原为 `starfall-v1.3.3` / frontend-only / server 1.3.1。
- 旧文件归档：`/opt/starfall/archive/v-pre-v1.3.4-server/`
  - `server.mjs`、`cloud-save.mjs`、`game-core.mjs`、`release-state.json.bak`
- SQLite 一致性备份：`/opt/starfall/backups/pre-v1.3.4-server/`
- 发布文件来自 commit `8f25c2c`：
  - `server.mjs`（固定 URL 基址 + 顶层错误边界 + restore 410）
  - `cloud-save.mjs`（存档校验）
  - `game-core.mjs`（原型键/数组/岗位角色校验；238.4 KB）

## 2. 部署

- 停 `starfall-api`，备份后覆盖 `/opt/starfall/server/` 三个文件。
- 启动 `starfall-api`。
- 未改数据库、未迁移、未重新构建前端；`starfall-web` 不重启。

## 3. 生产 smoke

| 检查 | 结果 |
|---|---|
| `starfall-api` / `starfall-web` | Up；`starfall-api` 已重启，`starfall-web` 未动 |
| 容器内 `GET /api/health` | 200（部署前用容器网络验证） |
| 公网 `/api/health` | 200 |
| 公网旧 `GET /api/leaderboard` | 410 `LEADERBOARD_RETIRED` |
| 公网未登录 `GET /api/game/v1/state` | 401 |
| 公网 `POST /api/cloud/v1/restore`（无凭据） | 410 `CLOUD_SAVE_DISABLED`（新门禁生效） |
| 公网静态入口 | `assets/index-_y85nyf7.js`（v1.3.3） |
| release-state | `starfall-v1.3.4` / server 1.3.1 / scope server |

## 4. 未验证

- 真实浏览器端到端。
- 真实 Host 头攻击预演（代码已改为固定基址）。
- 周榜历史、导入清理等独立 P2 问题未纳入本补丁。

## 5. 回滚

- 恢复 `/opt/starfall/archive/v-pre-v1.3.4-server/` 三个文件后重启 `starfall-api`。
- 不影响前端、数据库与存档；若需回滚 spec，恢复 `release-state.json.bak`。
