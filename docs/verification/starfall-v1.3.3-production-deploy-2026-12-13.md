# 星渡 v1.3.3 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.3` / commit `217f5fafea63e516de7a724d67114514cc0919cf`
> 发布包 SHA-256：`ff87b627aabb0cd3f1eb344b3878e16a347b2f383ecbc8d2c68f6a8e7c9f1f1e`
> dist 包 SHA-256：`CA6B582BA42F4B750041AC14ABC540C0F4469695424C90B254011645F4BE7339`
> 范围：frontend-only；server 保持 1.3.1

## 1. 部署前状态

- 生产 `release-state.json`：`starfall-v1.3.2` / `deploy_scope: server` / frontend 1.3.1 / server 1.3.1。
- 线上静态入口：`assets/index-BuqSSo3n.js`（v1.3.1）。
- `starfall-web`、`starfall-api`：Up。

## 2. 部署

1. 只停 `starfall-web`，`starfall-api` 保持运行。
2. 归档当前 `/opt/starfall/dist` 到 `/opt/starfall/archive/v-pre-v1.3.3/dist`。
3. 清空 `/opt/starfall/dist` 内容，复制 `app/dist/.` 进去；目录 inode 保留。
4. 启动 `starfall-web`。

部署命令使用 `trap` 保证复制失败时也会重新启动 `starfall-web`；未改 server、数据库、存档、Caddy 或其他容器。

## 3. 生产 smoke

| 检查 | 结果 |
|---|---|
| 容器 | `starfall-api` Up，`starfall-web` Up |
| 公网静态入口 | `assets/index-_y85nyf7.js` |
| 公网 JS / CSS | 200 / 200 |
| 公网 `/api/health` | 200 |
| 公网旧 `/api/leaderboard` | 410 |
| `starfall-web` 日志 | 启动正常，无错误 |
| 真实浏览器 | 限定池 → 星织角色剧情 → 第一幕，章首彩页 + 连续阅读正文正常 |

## 4. release-state

`/opt/starfall/release-state.json`：

- `release`：`starfall-v1.3.3`
- `git_tag`：`starfall-release-v1.3.3`
- `git_commit`：`217f5fa...`
- `status`：`DEPLOYED`
- `deploy_scope`：`frontend`
- `frontend_version`：`1.3.3`
- `server_version`：`1.3.1`
- `archive_dir`：`/opt/starfall/archive/v-pre-v1.3.3`
- `frontend_asset`：`assets/index-_y85nyf7.js`
- 原文件备份：`release-state.json.bak-20261213-v1.3.3`

## 5. 回滚

恢复 `/opt/starfall/archive/v-pre-v1.3.3/dist` 内容到 `/opt/starfall/dist`，重启 `starfall-web`。不影响 server、数据库、存档或其他容器。

## 6. 未验证

- 真机 iPhone/Safari 的软键盘与动态视口。
- 生产真实账号下的完整五幕阅读与重看（本次生产只 smoke 了第一幕试读）。
- 活动剧情入口当前未挂载。
- 不同角色 `stage` 图在章首统一裁切下的构图。
