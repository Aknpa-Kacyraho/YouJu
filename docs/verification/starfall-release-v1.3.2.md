# 星渡公会 v1.3.2 发布基线（2026-12-13）

> 状态：已部署生产（2026-12-13，server-only）
> 基于 v1.3.1
> 部署记录：`docs/verification/starfall-v1.3.2-production-deploy-2026-12-13.md`

## 1. 修复

- **整理委托冷却服务端未生效**：v1.3.1 只部署了前端，`starfall-api` 仍运行 v1.2.0 的 `game-core.mjs`。旧逻辑允许把挂机积累的冷却连续点完，前端按 `lastClickAt` 判断按钮，因此「整理委托」一直可点。
- 本次把 v1.3.1 的 `game-core.mjs`（`lastClickAt: now`）部署到 `starfall-api`：一次领取后从当前时刻重新计时，冷却 30 秒。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.1 |
| `starfall-server` | 1.3.1 |
| `starfall-game-core` | 1.3.1 |
| 部署整体 | `starfall-release-v1.3.2` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- 本地 `starfall-game-core`：35 tests 通过；`starfall-server` `test:game` 通过。
- 本地发布产物规则验证：挂机 30 分钟后第 1 次成功、同刻第 2 次拒绝、30 秒后恢复；`count=10` 批次结算后同样进入冷却。
- 生产容器内用 `/app/game-core.mjs` 复跑同一验证通过；公网 health 200、旧榜 410、未登录 state 401；静态入口仍为 v1.3.1。

## 4. 部署

- server-only：替换 `/opt/starfall/server/game-core.mjs` 与 `package.json`，重启 `starfall-api`。
- 前端 `dist` 未改动；无数据库迁移。
- 回滚：恢复 `/opt/starfall/archive/v-pre-v1.3.2-server/` 后重启 `starfall-api`。
