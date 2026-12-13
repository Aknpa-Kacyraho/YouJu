# 星渡 v1.3.5 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.5` / commit `485387dde2f93694a3329925577b246b44e43449`
> 发布包 SHA-256：`e8e361df37f63c6fcc3008b93fe57f620d246ee905051ec1f9f18cf407549d5b`
> 范围：full（server 1.3.2 + game-core 1.3.2 + 前端 1.3.4）
> 基线文档：`docs/verification/starfall-release-v1.3.5.md`

## 1. 部署前

- 生产 `release-state.json`：`starfall-v1.3.4` / server 1.3.1 / frontend 1.3.3 / 2 名玩家。
- 容器：`starfall-api`、`starfall-web` 均为 Up；API 镜像 `youju:0.9.19`。
- 线上静态入口：`assets/index-_y85nyf7.js`。

## 2. 备份与回滚资产

- server/dist/release-state 归档：`/opt/starfall/archive/v-pre-v1.3.5/`。
- 数据备份：`/opt/starfall/backups/pre-v1.3.5/`。
  - `starfall-2026-12-13T13-28-03-322Z.db`：`players=2`、`integrity_check=ok`。
  - `auth.json`、`auth.json.bak`、`cloud-saves.json`、`cloud-saves.json.bak` 副本与 `SHA256SUMS`。
- release-state 原文件备份：`/opt/starfall/release-state.json.bak-20261213-v1.3.5`。

## 3. 部署

1. 停止 `starfall-api` 与 `starfall-web`。
2. 完成最终冷备（SQLite `VACUUM INTO` + integrity_check）。
3. 覆盖 `/opt/starfall/server/` 为发布包 `app/server/` 内容。
4. 清空 `/opt/starfall/dist` 内容后复制 `app/dist/.`，保留 bind mount 目录 inode。
5. 启动 `starfall-api` 与 `starfall-web`。
6. 更新 `/opt/starfall/release-state.json`。

发布包解压后先在容器内执行 `verify-release.mjs`，结果 `ok: true`。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| `starfall-api` / `starfall-web` | Up |
| 公网 `/api/health` | 200；`auth.degraded=false` |
| 公网静态入口 | `assets/index-BnhjbNbQ.js` / `index-BnZqZSRV.css` |
| 公网 JS / CSS | 200 / 200 |
| 公网旧 `GET /api/leaderboard` | 410 |
| 公网 `POST /api/cloud/v1/restore`（无凭据） | 410 |
| 公网未登录 `GET /api/game/v1/state` | 401 |
| 公网未登录 `POST /api/game/v1/session.enter` | 401 |
| 公网 `GET /api/game/v1/leaderboard?week=2026-12-07` | 200 |
| `starfall-api` 日志 | 启动正常，无未预期错误 |
| 真实浏览器页面 | 首页加载成功；新 JS `index-BnhjbNbQ.js`；console 无错误 |
| `release-state` | `starfall-v1.3.5` / full / server 1.3.2 / frontend 1.3.4 |

## 5. 未验证

- 生产真实账号的 `session.enter` 重试幂等（代码与测试覆盖，未用生产账号构造重放）。
- 生产真实故障注入（auth 双损坏、云档删除失败、启动对账）。
- 真实浏览器抽卡结果页的常驻池 UR 保底隐藏（已完成首页真实加载与 console 检查，未在生产账号抽卡）。
- 工作区未提交的“活动中心”改动未纳入本次发布，仍保留在本地工作区。

## 6. 回滚

1. 停止 `starfall-api` 与 `starfall-web`。
2. 恢复 `/opt/starfall/archive/v-pre-v1.3.5/server/.` 与 `dist/`。
3. 如需回滚数据，使用 `/opt/starfall/backups/pre-v1.3.5/` 的 DB/JSON 备份；先核对 SHA256SUMS 与 integrity_check。
4. 启动两个容器，验证 health、静态入口、登录与读档。
5. 恢复 `release-state.json` 或写回 `starfall-v1.3.4` 状态。
