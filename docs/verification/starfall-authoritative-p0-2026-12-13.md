# 星渡服务器权威存档 P0 实现记录（2026-12-13）

> 状态：本地实现完成，未部署生产
> 设计依据：`docs/design/starfall-authoritative-architecture.md` 等五份冻结文档
> 外部讨论：`docs/reviews/starfall-authoritative-save/`

## 1. 本次完成

### 1.1 规则与内容

- 新增 `apps/starfall-game-core`：`content.ts`、`types.ts`、`economy.ts` 从前端迁出，前端三个文件改为 re-export。
- 新增 `actions.ts`：统一 `applyAction(state, action, ctx)`；服务端注入 `now`、`random`、`weeklyProgress`。
- 抽卡 `pull` 支持注入随机源；每日/周边界统一 UTC。
- 新增加速结算参数：动作间隔 ≤120 秒按 100% 效率，超过按离线效率。

### 1.2 服务端

- 新增 `game-store.mjs`：SQLite schema（players / operations / migration_jobs / player_identities / leaderboard_*）、事务、幂等、revision、迁移状态机。
- 新增 `game-api.mjs`：`state`、`session.enter`、`action`、`import`、`cleanup-ack`、`leaderboard`。
- `server.mjs` 接入 `/api/game/*`；启动时创建 `data/starfall.db`。
- 新增 `migration-preflight.mjs`、`migrate-to-sqlite.mjs`、`backup-db.mjs`、`migrate-to-sqlite.test.mjs`、`backup-db.test.mjs`。
- 新增 `game-store.test.mjs`、`game-api.test.mjs`、`game-api.http.test.mjs`。

### 1.3 前端

- 新增 `src/game/game-api.ts`。
- 登录游局账号后自动读取服务器 state；首次登录自动 import（账号云存档优先，其次本地游客档），成功后清本地主档与备份并 ack。
- 所有主要写操作改为 `dispatchAction`：购买、升级、点击、抽卡、上阵、升星、每日、每日任务、周目标、图鉴、进化、好感、剧情、远征、兑换、新手奖励、改名。
- 未登录继续本地游客档；account 模式不写 `localStorage` 主存档。
- 存档面板改为「服务器存档」说明；同步码云存档入口下线，提示使用游局账号。
- 未拥有角色详情隐藏语音/招募动画入口，显示「招募后解锁」；不生成资源 URL。
- 十连改为 100 契约；保留十连至少 1 SR、新手首十连 SSR。

## 2. 验证命令与结果

```powershell
# 前端
cd apps/starfall-guild
npm.cmd run test      # 2 files, 57 tests passed
npm.cmd run build     # tsc --noEmit + vite build passed

# 共享规则
cd apps/starfall-game-core
npm.cmd run typecheck # passed
npm.cmd test          # 1 file, 5 tests passed
npm.cmd run build     # game-core.mjs 102.5kb

# 服务端
cd apps/starfall-server
npm.cmd test          # auth / cloud / auth-api / cloud-api / game-store / game-api / HTTP / migration / backup 全通过
```

HTTP 集成测试实际启动 `server.mjs`，用真实 `AuthStore` Session Cookie 验证：
- 未初始化 state 404；
- import 后积分清零；
- action revision +1；
- leaderboard 200；
- cleanup-ack 200。

### 2.1 浏览器端到端（本地测试 Session）

用真实 `AuthStore` 创建一个本地 Session，浏览器手动写入 `sg_session` Cookie，启动本地 `server.mjs`（临时 data 目录）+ Vite dev server：

- 页面显示已登录；`/api/auth/me` 返回 `loggedIn: true`；
- 首次加载自动 import 本地游客档；`localStorage` 主存档被清除；
- `/api/game/v1/state` 返回导入后的权威 state，`explorePoints = 0`；
- 点击「整理委托」后 action 成功，revision 1 → 2，金币 +5，本地主档仍为空；
- 存档面板显示「服务器存档 / 已连接 / 每次操作成功后立即保存」，同步码入口显示已停用；
- 未拥有角色（伊芙琳）详情没有语音/招募动画按钮，显示「招募后解锁角色语音与招募动画」；
- 招募面板十连显示「100 招募契约 · 至少 1 名 SR」。

仍未验证：真实游局 OAuth 回调、VPS 部署、跨设备真实并发。

## 3. 未验证 / 已知偏差

### 3.1 未验证

- 真实浏览器 + 游局 OAuth 端到端（本地没有生产 `STARFALL_CLIENT_SECRET`）。
- VPS 生产部署、Caddy 反代、systemd/容器重启。
- 真实进程 kill 的 SQLite 崩溃恢复测试（设计已写，测试只覆盖事务/幂等）。
- 旧客户端 426 行为。
- 同步码云存档 API 关闭后的旧客户端回归。
- 多设备真实并发浏览器测试。
- 375px/键盘/减少动效的 account 模式回归（仅 build 通过）。

### 3.2 偏差

- 存档已升级到 v3：`version = 3`、`lastSettledAt`、`rulesVersion`；v2 localStorage 与服务端导入都会迁移。
- 每日/周重置改为 UTC（中国玩家每日重置在 UTC 0 点，即北京时间 8 点）。
- 点击批次上限 10，按服务器冷却计算合法次数。
- 同步码云存档 UI 已下线，旧 `/api/cloud/v1/*` 写接口默认 `410`（`STARFALL_LEGACY_CLOUD_WRITE=1` 仅用于旧接口测试）；旧账号云存档 `PUT` 后门已关闭。
- 角色剧情浏览 `viewedStories` 在 account 模式仍是本地 UI 状态，未持久化到服务器；不影响奖励。
- 在线心跳每 90 秒；动作间隔 ≤180 秒按在线效率，超过按离线效率。
- 旧客户端没有调用 `/api/game`，不做 426；旧前端云存档写入已由 410 阻止。
- 历史快照/恢复尚未实现。

## 4. 部署前必须完成

1. 关闭 `/api/cloud/v1/register`、账号云存档 `PUT`/`DELETE`/`rotate`；只保留旧同步码只读或全部 410。**已完成：默认 410，测试开关仅本地。**
2. 旧客户端 `GET /api/game/v1/state` 返回 426；或确认旧前端已全部刷新。
3. 生产预检、备份 JSON、迁移、`integrity_check`、smoke。
4. 真实浏览器 account 登录/自动保存/换设备回归。
5. SQLite kill 进程恢复演练。
6. 更新 `AGENTS.md` 星渡段落（服务器权威存档、SQLite、同步码下线）与 `docs/design/starfall-cloud-save.md` 状态。

## 5. 风险

- `game-core.mjs` 是构建产物，前端与 server 必须同批部署；`RULES_VERSION` 当前是 `3.0.0`，但存档结构仍是 v2，版本语义需要 P1 统一。
- `game-api` 的读接口没有校验 Origin（写接口也没校验）；生产同源 + Cookie SameSite=Lax，但应补 Origin 校验。
- `leaderboard_scores` 的 `total` 在跨周时累加，`week_score` 在周变化时重置；需要真实数据验证。
- 迁移脚本依赖 `cloud.secret`；密钥丢失会导致账号云存档无法反查。
- 旧排行榜 JSON 归档后新赛季从零开始，玩家会看到榜重置。