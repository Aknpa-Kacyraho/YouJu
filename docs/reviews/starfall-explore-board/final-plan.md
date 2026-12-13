# 星渡全服探索榜 · 最终实施方案

> 来源：与 ChatGPT 的两轮讨论（`discussion-round1.md` / `discussion-round2.md`）。
> 状态：待用户确认后实施。
> 边界：只做 S1 探索榜可信化与上线，不包含工作区未提交的卡池调整。

## 1. 最终决策

| 项目 | 决定 |
|---|---|
| 旧 `POST /api/leaderboard/submit` | 固定 410 |
| 旧 `GET /api/leaderboard` | 固定 410 |
| 旧 `leaderboard.json` | 为空；不迁移，部署前备份 |
| 新榜读取 | `/api/game/v1/leaderboard`；游客可匿名只读，`me=null` |
| 匿名限流 | 60 次/小时/IP |
| 登录限流 | 120 次/小时/用户 |
| S1 全服目标 | 300 / 700 / 1,200（星火/星潮/星海） |
| 个人目标 | 300 / 900 / 1,800（保持不变） |
| 全服奖励资格 | 本周个人积分 ≥ 1 且全服达标 |
| 个人奖励资格 | 个人本周积分达到档位 |
| 奖励记录 | 继续使用存档 `weeklyGoal.claimed`，不新增表 |
| 排名 | 同分同名次（1,2,2,4）；显示顺序按 `player_id` 稳定 |
| 个人排名 | Top50 之外仍返回准确排名 |
| 历史周 | 允许公开查询已存在的周；未来周返回空榜；非法格式 400 |
| 赛季 | API 返回 `season: "S1"`；UI 标明赛季总榜与新赛季重置 |
| 刷新 | 可见 60 秒；隐藏停止；恢复可见立即刷新；领取后立即刷新 |
| ETag | 本轮不做 |
| 昵称 | 账号模式显示服务器昵称；补轻量 `profile.rename` 入口；历史榜显示当前昵称 |
| 游客 | 可看公开榜；不能提交、不能领奖；本地昵称不进正式榜 |
| 卡池调整 | 完全隔离，不进入本次提交、dist、部署 |
| 回滚 | 准备“安全回滚版本”：旧读写 410、新 API 保持 Session 保护、不覆盖新积分 |

## 2. 服务端实现

### `apps/starfall-server/server.mjs`

- 删除旧排行榜路由逻辑，`GET /api/leaderboard` 与 `POST /api/leaderboard/submit` 直接返回 410。
- 删除/停用旧 `leaderboard()`、`submit()`、`rankPlayers()` 与 `leaderboard.json` 写入路径。
- 启动日志不再打印旧榜数据文件。
- 将 `getClientIp` 传入游戏 API，供匿名排行榜限流使用。

### `apps/starfall-server/game-api.mjs`

- 只对精确匹配的 `GET /api/game/v1/leaderboard` 放行匿名；其他 `/api/game/*` 仍然 401。
- 排行榜响应：
  - `week`：请求周（缺省当前 UTC 周）
  - `season`：`"S1"`
  - `target`：1200
  - `progress`：该周全服进度；无记录视为 0
  - `weekly` / `overall`：Top50
  - `me`：登录时为当前周个人信息（昵称、本周分、赛季总分、周排名、总排名）；匿名为 `null`
- 周参数校验：`YYYY-MM-DD` 且必须是 UTC 周一；非法 400；未来周返回空榜。
- 排名：
  - 同分同名次，显示顺序 `score DESC, player_id ASC`。
  - `me.weeklyRank` / `me.overallRank` 用全量 SQL 计算，不依赖 Top50。
- 限流：匿名按 IP 60/小时；登录按 userId 120/小时；先限流后查询。
- 响应 `Cache-Control: private, no-store`（含 `me`）。

### `apps/starfall-server/game-store.mjs`

- 初始化时增加索引：
  - `idx_leaderboard_week_rank(season_id, week, week_score DESC, player_id)`
  - `idx_leaderboard_total_rank(season_id, total DESC, player_id)`
- 新增按周/总榜计算玩家名次的方法，避免 Top50 截断。
- 保持 `addLeaderboardScore` 与存档动作同一事务。

### `apps/starfall-game-core/src/content.ts`

- `WEEKLY_GOAL_TIERS` 阈值改为 300 / 700 / 1,200。
- 个人档位不变。

### `apps/starfall-game-core/src/actions.ts` / `game-core`

- `weekly.claim`：
  - 全服阶段：`personal >= 1 && progress >= tier.threshold`。
  - 个人阶段：`personal >= tier.threshold`。
  - 忽略客户端传入的 week/progress/score/claimed。
  - 保持 `operationId` 幂等 + `weeklyGoal.claimed` 状态检查。
- 重建 `apps/starfall-server/game-core.mjs`（在隔离 worktree 中，避免带入卡池改动）。

## 3. 前端实现

### `apps/starfall-guild/src/game/leaderboard.ts`

- 只访问 `/api/game/v1/leaderboard`，删除旧 GET 回退。
- 删除 `submitExploreScore`。
- `fetchLeaderboard` 返回结构化结果：成功数据 / 401 / 429（含 Retry-After）/ 5xx / 网络错误。
- 保留 `currentWeekKey`。
- 移除本地昵称作为榜单身份；保留 guest 本地 profileId。

### `apps/starfall-guild/src/components/LeaderboardPanel.tsx`

- 账号模式：
  - 显示 `me.name`，隐藏 localStorage 昵称编辑。
  - 提供轻量改名输入/按钮，调用 `profile.rename`，成功后刷新。
- 游客：
  - 展示公开周榜/总榜/全服进度。
  - 显示“登录游局账号后可参与探索榜与领取奖励”。
  - 不显示个人排名、领取按钮。
- 状态：loading / empty / loaded / stale / rate-limited / error / guest 明确区分。
- 全服阶段按钮四态：未达标 / 达标但个人未参与 / 可领取 / 已领取。
- 进度条阶段百分比按 actual thresholds 计算，不硬编码 25/60/100。
- 显示 `S1 赛季总榜`、当前周、赛季重置说明。
- 刷新：可见 60 秒；隐藏停止；恢复可见立即刷新；`starfall:leaderboard-refresh` 立即刷新。

### `apps/starfall-guild/src/App.tsx`

- 移除 guest 远征领取后的 `submitExploreScore`。
- 移除 localStorage 昵称编辑入口。
- 新增账号模式 `profile.rename` dispatch，成功后刷新排行榜。
- 保留 `getPlayerId` 用于 guest profileId。
- 玩家领取远征后继续触发 `starfall:leaderboard-refresh`。

## 4. 测试清单

### 服务端 API

- 游客 GET 新榜 200，`me=null`。
- 登录 GET 新榜 200，含 `me`。
- 游客/登录 GET、POST 旧榜均 410。
- 游客 GET/POST 其他 `/api/game/*` 仍 401。
- 排名：900/700/700 → 1/2/2，下一名 4。
- Top50 外玩家返回准确排名。
- 周榜/总榜字段隔离；未来周空榜；历史周可查；非法周 400。
- 历史周查询不改变当前周个人奖励状态。
- 全服进度无记录时为 0。

### 奖励与事务

- 全服 299 不能领星火；300 且个人 ≥1 可领。
- 个人 0 分不能领全服奖励；个人 1 分可领。
- 个人 299 不能领个人星火；300 可领。
- 同 operationId 重试不重复发奖。
- 不同 operationId 并发领取同一档只成功一次。
- 同一远征不同 operationId 并发领取只成功一次。
- 奖励/积分/全服进度写入失败时事务整体回滚。
- 跨周：UTC 周日 23:59:59 / 周一 00:00:00 / 00:00:01；跨周领取归入新周。

### 前端

- 60 秒刷新、隐藏停止、恢复可见立即刷新、事件刷新。
- 429 显示 Retry-After，不回退旧榜。
- 5xx 保留上次数据并提示。
- 空榜与加载失败区分。
- 游客/登录/改名后榜单刷新。

## 5. 上线步骤

1. 隔离 worktree，基于 `main`，不包含未提交卡池/美术改动。
2. 完成代码、测试、构建；`game-core`、`guild`、`server` 全部通过。
3. 提交到独立分支并合并 `main`；准备同批部署文件清单。
4. 生产备份：
   - SQLite 一致性备份（`backup-db.mjs`）。
   - 当前 `server` / `dist`。
   - 旧 `leaderboard.json`（若存在）。
   - 准备“安全回滚版本”。
5. 部署服务端：替换 `.mjs`，重启 `starfall-api`；验证旧接口 410、新 API 游客/登录、其他 API 401。
6. 部署前端：替换 `dist` 内容；验证榜单、昵称、刷新、空状态。
7. 生产 smoke：游客、账号 A、账号 B；真实远征领取；奖励领取；并发/重复领取检查。
8. 记录部署与回滚文档；观察日志与积分。

## 6. 风险与未决

- 工作区有未提交卡池改动，必须隔离；否则会误上线。
- 回滚服务端到旧版本会恢复旧写接口，必须使用预先准备的安全回滚版本。
- 匿名 IP 限流依赖 Caddy `X-Forwarded-For` 最后一跳；需确认生产代理链。
- 生产只有 2 个账号，榜单真实并发/跨周场景有限；测试需本地模拟。
- 本次不新增数据库迁移；索引通过 `CREATE INDEX IF NOT EXISTS` 启动时创建。
- 目标数值 300/700/1200 是 S1 初期值，玩家增长后另行评审。
