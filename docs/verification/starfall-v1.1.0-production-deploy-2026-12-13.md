# 星渡 v1.1.0 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.1.0` / commit `8c5461c`
> 发布包 SHA-256：`46ef7b5234767b6e5f466b87ec509201ecf1f531672af486c1ce28378561cf47`
> 内容：S1 全服探索榜 + 角色剧情/Build/付费远征集成

## 1. 部署前

- 生产 release-state 原为 v1.0.1 / `26f7fb6`。
- 生产 `dist` 已含并行窗口的角色剧情/Build 前端（`index-nbAmT2aJ.js`），但服务端仍为 v1.0.1。
- 主工作区未提交的角色剧情/Build 代码已由集成分支 `feat/starfall-integration` 接管：
  - 基线快照提交 `9dcb696`。
  - 合并探索榜提交 `1de7980`。
  - 发布说明提交 `8c5461c`。
- 发布包上传后容器内 `verify-release.mjs`：`ok: true`，118 个文件。

## 2. 备份与回滚资产

- 停 `starfall-api` / `starfall-web`。
- SQLite 一致性备份：
  - `/opt/starfall/backups/pre-v1.1.0/starfall-2026-12-13T09-08-56-690Z.db`
  - `bytes=462848`，`players=2`，`integrity=ok`
- 同时备份 `cloud-saves.json`、`auth.json`、`leaderboard.json` 及 `.bak`，生成 `SHA256SUMS`。
- 旧 `server` / `dist` 归档：`/opt/starfall/archive/v-pre-v1.1.0/`。
- 安全回滚版本：`/opt/starfall/archive/v-pre-v1.1.0/safe-server`（旧 server + 新 `server.mjs`，旧榜读写保持 410）。
- `container.json` 因归档目录权限未写入，不影响回滚；已记录为部署小问题。

## 3. 部署

- 保留 `/opt/starfall/server` 与 `/opt/starfall/dist` 目录 inode。
- 复制 `app/server/.` 到 `/opt/starfall/server/`。
- 清空并复制 `app/dist/.` 到 `/opt/starfall/dist/`。
- 启动 `starfall-api` / `starfall-web`。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| 容器内 `/api/health` | 200 |
| 公网 `/api/health` | 200 |
| 公网旧 `GET /api/leaderboard` | 410 `LEADERBOARD_RETIRED` |
| 公网旧 `POST /api/leaderboard/submit` | 410 `LEADERBOARD_RETIRED` |
| 公网匿名 `/api/game/v1/leaderboard` | 200；`season=S1`、`target=1200`、`me=null` |
| 匿名 `/api/game/v1/state` | 401 |
| 公网 `/api/game/v1/build` | 200，星桥修复项目 |
| 未登录 `POST /api/game/v1/build/contribute` | 401 |
| 静态入口 | `assets/index-WXWyZGYY.js` |
| 生产已有排行榜数据 | `九羽` 70 分，周榜/总榜 #1 |
| 浏览器账号态探索榜 | 显示昵称 `Kacyraho`、目标 70/1200、我的排名未上榜、阶段未达成 |
| SQLite 新表 | `build_projects` / `build_contributions` / `build_rewards` 已创建 |
| `starfall-api` / `starfall-web` | Up |
| 旧数据 | 未 cleanup，`cloud-saves.json` / `auth.json` 保留 |

## 5. 回滚

- 前端问题：恢复 `/opt/starfall/archive/v-pre-v1.1.0/dist` 内容；**保留新 server**，旧榜不会重新开放。
- 服务端问题：使用 `safe-server` 恢复旧运行代码；旧榜读写保持 410。
- 不覆盖部署后新产生的 SQLite 积分/建造数据；如需回滚数据库，先保留当前库副本并单独评估。
- 旧 `container.json` 缺失不影响文件恢复。

## 6. 待完成

- 真实账号完整远征领取与周目标奖励领取（本次只验证了读取、已有榜单、建造读取与未登录写入拒绝）。
- 第二设备并发、真实 iPhone/Safari、匿名限流长时间观察。
- `release-state.json` 已更新为 v1.1.0；`main` 已合并并推送到 `abfa01f`；`feat/starfall-integration` 与 `starfall-release-v1.1.0` tag 已推送远端。
- 建造/付费远征的补充部署记录见 `docs/verification/starfall-retention-deploy-2026-12-13.md`。
