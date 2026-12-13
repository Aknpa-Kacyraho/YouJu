# 星渡 v1.0.0 生产部署记录（2026-12-13）

> 状态：已部署生产，旧数据保留，未执行 cleanup
> 发布：`starfall-release-v1.0.0` / commit `b401f4c`
> 发布包 SHA-256：`e549ef416357e8bf1418a3c238700f52dfaf80ca08577a2d9acdfb7fac9888af`

## 1. 部署前

- 生产：`starfall-api`（youju:0.9.19，bind `/opt/starfall/server` → `/app`，`/opt/starfall/data` → `/data`），`starfall-web`（caddy:2.11.9-alpine）。
- 生产数据：`cloud-saves.json` 2 个账户，`auth.json` 2 个账户，无 `leaderboard.json`，无 `starfall.db`。
- 发布包在 VPS 上通过 `verify-release.mjs`：`ok: true`，120 个文件哈希一致。
- 生产 preflight：`ready: true`；仅 docker CLI 与预期人工项为 WARN。
- 生产数据隔离演练：`ok: true`；2 个账号全部 seeded，0 missing，0 invalid，`integrity_check=ok`，导出回灌一致。
- 备份：`/opt/starfall/backups/pre-v1.0.0`（auth/cloud 及 `.bak`，`SHA256SUMS`）。
- 旧版本归档：`/opt/starfall/archive/v-pre-v1.0.0`（旧 server、dist、容器挂载摘要）。

## 2. 维护窗口

1. `docker stop starfall-api starfall-web`，确认停止。
2. 备份旧 JSON 与旧 server/dist（见上）。
3. `migration-preflight.mjs`：2 accounts，2 cloud found，0 missing，0 errors。
4. `migrate-to-sqlite.mjs`：seeded 2，failed 0；`integrity_check=ok`；`leaderboardArchive=false`。
5. 回灌验证：`verify-export` 通过，`integrity=ok`，`foreign_key_check=0`，无哈希差异。
6. 替换 `/opt/starfall/server` 与 `/opt/starfall/dist` 内容；目录 inode 保留。
7. `docker start starfall-api starfall-web`。

## 3. 部署后 smoke

| 检查 | 结果 |
|---|---|
| `https://starfall.kacyraho.site/api/health` | 200 |
| 首页 | 200；引用 `assets/index-RmTd4hoS.js` |
| 新 JS 资源 | 200 |
| `/api/auth/me` | 200，`configured: true`，未带 Cookie 时 `loggedIn: false` |
| `/api/auth/youju/start` | 302 |
| `/api/game/v1/state` 未登录 | 401（正确） |
| 现有所有者浏览器 Session | `loggedIn: true`；state `version: 3`，revision 4，`explorePoints: 0` |
| `starfall-api` / `starfall-web` | Up |
| 服务日志 | 无持续错误 |

现有所有者 Session 已通过新服务验证；**全新游局 OAuth 登录、双设备并发**尚未执行，`release-state.json` 中 `fresh_oauth_verified=false`、`cross_device_verified=false`。

## 3.1 后续验证

- 真实点击「整理委托」：revision 8 → 9，金币 +87；刷新后读取 revision 11，`lastClickAt` 不变，数据从 SQLite 恢复。
- 新 SQLite 备份：`/opt/starfall/backups/post-v1.0.0`；`integrity_check=ok`，`players=2`。
- 健康检查 cron：`*/5 * * * * /opt/starfall/health-check.sh`，日志 `/opt/starfall/logs/health.log`。
- 旧云存档写接口：`register=410`、`legacy_put=410`。
- 仍未验证：全新 OAuth 登录、第二设备并发。

## 4. 旧数据与回滚

- `cloud-saves.json`、`auth.json` 原样保留在 `/opt/starfall/data`；未执行 `cleanup-legacy.mjs`。
- 新库：`/opt/starfall/data/starfall.db`（约 96 KB，2 players）。
- 回滚：
  - 停 `starfall-api`/`starfall-web`；
  - 恢复 `/opt/starfall/archive/v-pre-v1.0.0/server` 与 `dist`；
  - 旧 JSON 未被修改，可继续使用；
  - 新 `starfall.db` 保留用于排查，不覆盖旧数据。
- 旧 `leaderboard.json` 不存在，因此没有旧排行榜文件可归档；新排行榜在 SQLite `S1`，当前为空。

## 5. 已知问题

- 在 `/opt/starfall/releases/...` 下直接执行 `node verify-export.mjs` 在容器内出现 Node 路径解析异常；复制脚本到 `/tmp` 后执行正常。部署时改用动态 import 验证，不影响迁移与线上服务。
- 发布包内的 `RUNBOOK.md` 已给出标准命令；后续操作者如遇同样问题，把 `app/server` 复制到 `/tmp` 后执行。
- 生产 host 无 Node，所有迁移/验证都通过 `youju:0.9.19` 容器执行。
- 旧排行榜缺失属于部署前现状，不是本次迁移删除。

## 6. 后续

1. 用全新浏览器完成一次真实游局 OAuth 登录。
2. 第二台设备登录，验证读取与写入顺序。
3. 观察 7 天；旧数据至少保留 30 天。
4. 30 天后另行评审 `cleanup-legacy.mjs --apply`，本次不执行。
