# 星渡服务器权威存档 P1 实现记录（2026-12-13）

> 状态：本地实现完成，未部署生产
> 前置：`starfall-authoritative-p0-2026-12-13.md`

## 1. 本次完成

### 1.1 存档 v3

- `SaveState.version = 3`；`lastTickAt` 改为 `lastSettledAt`。
- 新增 `rulesVersion`、`importedFrom`、`importedAt`、`leaderboardResetAt`。
- 新增 `migrateSave(raw, now)`：v2 → v3，只改结构，不修复经济数值；v3 原样返回，未知版本拒绝。
- 前端 `save.ts`：
  - localStorage 主存档 key 改为 `starfall-guild.save.v3`；
  - 读取旧 `v2` key 自动迁移并删除旧 key；
  - v1 旧档、v2 备份、`SG2.` 导出码均可迁移；
  - 导出码前缀改为 `SG3.`。
- 服务端 `cloud-save.mjs` 同时接受 v2/v3；v3 校验 `lastSettledAt`、`rulesVersion`、导入来源。
- `game-api` 的 import 先把 v2 迁移到 v3，再清零探索积分并写库。
- `migrate-to-sqlite` 对旧账号云存档执行 v2 → v3。

### 1.2 在线心跳

- account 模式每 90 秒调用 `session.enter` 结算；页面恢复可见时立即结算。
- `session.enter` 不写 `operations`，避免每分钟一条操作记录；仍更新 state/revision。
- 在线窗口从 120 秒放宽到 180 秒，覆盖 90 秒心跳。
- 页面隐藏时停止心跳；超过窗口按离线效率结算。

### 1.3 收尾

- 旧云存档写接口默认 `410`；旧接口测试用 `STARFALL_LEGACY_CLOUD_WRITE=1`。
- `cleanup-legacy.mjs`：迁移验证后清空旧云存档活动数据，先写冷备，再原子重写 `.json` 和 `.bak`。
- 旧客户端没有调用 `/api/game`，因此不做 426；旧前端云存档写入已由 410 阻止。

## 2. 验证

```powershell
cd apps/starfall-game-core
npm.cmd run typecheck
npm.cmd test          # 2 files, 8 tests
npm.cmd run build     # game-core.mjs 103.3kb

cd apps/starfall-guild
npm.cmd test          # 2 files, 58 tests
npm.cmd run build     # passed

cd apps/starfall-server
npm.cmd test          # auth / cloud / game / HTTP / migration / cleanup / backup 全通过
```

新增/更新的关键测试：

- `game-core/test/migration.test.ts`：v2 → v3、v3 原样、未知版本拒绝。
- `guild/src/game/__tests__/cloud-save.test.ts`：v3 兼容、v2 localStorage 迁移并删除旧 key。
- `game-api.test.mjs`：v2 本地档 import 后变 v3，`lastSettledAt` 保留，探索积分清零。
- `game-store.test.mjs`：v3 初始档、事务、幂等、迁移状态机。
- `migrate-to-sqlite.test.mjs` / `cleanup-legacy.test.mjs` / `backup-db.test.mjs`。

浏览器端到端（本地测试 Session，v3）：

- `/api/game/v1/state` 返回 `version: 3`、`lastSettledAt`、revision；
- 页面加载后 `localStorage` 只剩 `player-name`/`player-id`，没有 v2 或 v3 主存档；
- 点击「整理委托」后金币 +5、revision 增加，服务器状态生效；
- 初始化自动 import、`session.enter` 结算、每日领取均成功。

## 3. 未完成 / 未验证

- 历史快照/恢复（`player_snapshots`、`/history`、`/restore`）未实现。
- 真实游局 OAuth 回调、VPS 部署、SQLite 强制 kill 恢复、跨设备真实并发未验证。
- 语音/动画资源门禁未做，仍只有 UI 锁。
- 角色剧情 `viewedStories` 在 account 模式未持久化。
- 生产 host Node 版本需 ≥22.5（`node:sqlite`）；备份/迁移脚本依赖这一点。

## 4. 风险

- `game-core.mjs` 构建产物必须与前端同批部署；`RULES_VERSION` 当前 `3.0.0`。
- 心跳每 90 秒写一次 state；大规模玩家数下需要观察 SQLite 写入 p95。
- v2 云存档迁移只发生在 import/migrate 脚本；旧 `GET /api/cloud` 仍可能返回 v2，旧客户端不能直接当 v3 用。
- `cleanup-legacy` 会删除所有旧云存档账户（含同步码）；必须在迁移成功、冷备可读后执行，且需要单独授权。
