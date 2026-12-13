# 星渡 v1.3.2 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.2` / commit `f537773`
> 范围：server-only；补齐 v1.3.1 的整理委托冷却修复
> 前端：保持 v1.3.1（`assets/index-BuqSSo3n.js`）

## 1. 起因

- v1.3.1 的「整理委托防刷」只替换了前端 `dist`，`starfall-api` 仍运行 v1.2.0 的 `game-core.mjs`。
- 旧逻辑 `lastClickAt: last <= 0 ? now : last + accepted * CLICK_COOLDOWN_MS` 只把冷却往前推 30 秒，积压冷却可以被连续点击补领；前端按钮又按服务端返回的 `lastClickAt` 判断，因此一直显示可点。
- 本地用 v1.2.0 构建产物复现：模拟挂机 30 分钟后，同一时刻连续点击 40 次全部成功，金币 +200。生产另有 click 类动作 10 次/分钟限流兜底。

## 2. 部署前

- 生产 release-state 原为 v1.3.1 / frontend-only / server 1.2.0。
- 旧文件归档：`/opt/starfall/archive/v-pre-v1.3.2-server/`
  - `game-core.mjs` sha256 `07d443ee...f88ae7c`
  - `package.json` sha256 `9103db9a...a064c1`
  - `SHA256SUMS` 已生成。
- SQLite 一致性备份：`/opt/starfall/backups/pre-v1.3.2-server/starfall-2026-12-13T11-03-21-124Z.db`
  - `bytes=1060864`，`players=2`，`integrity=ok`
- 发布文件来自 `starfall-release-v1.3.1` tag 的 `apps/starfall-server/`：
  - `game-core.mjs` 239077 bytes，sha256 `bd7eff18...dcc2d22`
  - `package.json` 1307 bytes，version 1.3.1
  - 与 v1.2.0 的差异只有版本号和 `lastClickAt: now` 一行；`RULES_VERSION` 保持 `3.0.0`，无存档结构变化。

## 3. 部署

- 停 `starfall-api`，完成备份后覆盖 `/opt/starfall/server/game-core.mjs` 与 `package.json`（保留 inode）。
- 启动 `starfall-api`。
- 未改数据库、未迁移、未重新构建前端；`starfall-web` 未重启。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| `starfall-api` / `starfall-web` | Up |
| 容器内 `GET /api/health` | 200 |
| 容器内规则验证（生产 `/app/game-core.mjs`） | 挂机 30 分钟后第 1 次成功，`lastClickAt=now`，同刻第 2 次被拒；30s 后恢复 |
| 公网 `/api/health` | 200 |
| 公网旧 `GET /api/leaderboard` | 410 `LEADERBOARD_RETIRED` |
| 公网未登录 `GET /api/game/v1/state` | 401 |
| 公网静态入口 | `assets/index-BuqSSo3n.js`（v1.3.1） |
| release-state | `starfall-v1.3.2` / server 1.3.1 / scope server |

## 5. 未验证

- 真实登录账号连续点击的 30 秒冷却观察（规则层已在生产容器内验证；前端 v1.3.1 会按 `lastClickAt` 禁用按钮）。
- 第二设备并发点击（服务器事务与限流未改动）。

## 6. 回滚

- 恢复 `/opt/starfall/archive/v-pre-v1.3.2-server/game-core.mjs` 与 `package.json`，重启 `starfall-api`。
- 不影响前端、数据库与存档；若需回滚 spec，恢复 `release-state.json.bak-20261213-v1.3.2`。
- 发布文件：`/tmp/starfall-v1.3.2-server/`。
