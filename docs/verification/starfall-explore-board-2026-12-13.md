# 星渡全服探索榜 S1 · 本地验证记录（2026-12-13）

> 状态：本地实现、测试、构建和浏览器 QA 完成；生产部署暂停。
> 基线：`b70466d`（v1.0.1 生产版本 + cleanup 修复）+ 探索榜改动。
> 外部讨论：`docs/reviews/starfall-explore-board/`。
>
> 2026-12-13 16:25 部署暂停：生产 `dist` 被另一个窗口替换为包含「角色专属剧情」/Build 的前端构建（`index-nbAmT2aJ.js`），`release-state.json` 仍为 v1.0.1。主工作区仍有 9 个修改文件与 `BuildPanel`、`CharacterStoryModal`、`story-arcs.ts`、`story/`、`build.ts` 等未提交文件；生产前端包含 `characterStory.completeAct`，但生产 server 没有该 action。为避免回退或替对方验收未完成功能，等待该窗口提交代码并补齐服务端后，再合并同一基线、重构建包含探索榜与角色剧情的 `dist` 上线。

## 1. 上线范围

- 旧匿名排行榜 `GET/POST /api/leaderboard` 固定 410；前端删除旧提交和旧榜回退。
- 新榜 `GET /api/game/v1/leaderboard` 允许匿名只读；登录额外返回 `me`。
- S1 全服目标 300 / 700 / 1,200；个人目标 300 / 900 / 1,800。
- 全服阶段奖励要求本周个人积分 ≥1；服务器按 `tierId` 判断全服/个人，忽略客户端 kind。
- 个人分数、全服进度与领取资格都从 SQLite 权威表读取；`weekly.claim` 在事务内重新读取进度。
- 同分同名次；Top50 外返回准确个人排名；历史周公开可查，非法周 400，未来周空榜。
- 账号模式显示服务器昵称并可改名；游客只读，不显示领取/个人排名。
- 前端可见时 60 秒刷新、隐藏停止、恢复可见/远征领取后立即刷新；429 不回退旧榜。
- SQLite 增加周榜/总榜索引；无数据迁移。

## 2. 代码

### 服务端

- `apps/starfall-server/server.mjs`：旧榜退役；移除旧 JSON 榜读写；启动日志改 SQLite。
- `apps/starfall-server/game-api.mjs`：匿名榜放行；周参数校验；同分排名；个人排名；限流 60/h/IP、120/h/用户；`Retry-After`。
- `apps/starfall-server/game-store.mjs`：索引；`getPlayerRank`；事务内读取个人分/全服进度。
- `apps/starfall-game-core/src/content.ts`：S1 目标 300/700/1200。
- `apps/starfall-game-core/src/actions.ts`：全服奖励参与资格；服务端个人分/进度优先。

### 前端

- `apps/starfall-guild/src/game/leaderboard.ts`：只走新 API；结构化错误；删除旧提交/回退。
- `apps/starfall-guild/src/components/LeaderboardPanel.tsx`：游客只读、账号改名、四态领取、空/错误/限流/过期状态、60 秒刷新、S1 标识、同分排名。
- `apps/starfall-guild/src/App.tsx`：移除游客提交；账号改名接线；领取只走服务器。

### 测试

- `apps/starfall-server/leaderboard.api.test.mjs`：匿名/登录、排名、Top50 外、历史周、非法周、限流。
- `apps/starfall-server/claim.concurrency.test.mjs`：远征/周目标并发只成功一次；客户端伪造 week/progress 无效。
- `apps/starfall-server/claim.rollback.test.mjs`：排行榜写入失败时存档奖励/进度整体回滚。
- `apps/starfall-guild/src/game/__tests__/leaderboard.test.ts`：成功/429/5xx/network。
- `apps/starfall-game-core/test/actions.test.ts`：全服奖励参与资格、个人档位、服务端个人分优先。

## 3. 验证结果

```powershell
cd apps/starfall-game-core
npm.cmd test        # 2 files, 16 tests passed
npm.cmd run build   # game-core.mjs 104.1kb

cd apps/starfall-guild
npm.cmd run test    # 3 files, 62 tests passed
npm.cmd run build   # tsc + vite build passed

cd apps/starfall-server
npm.cmd test        # auth/cloud/game/leaderboard/concurrency/rollback/http/migration/cleanup/backup/export/kill 全通过
```

浏览器 QA（本地 5173 + 8787）：

- 游客桌面/375px：公开榜可见，个人排名/领取隐藏，登录提示正常。
- 账号桌面/375px：`me` 排名、全服/个人四态、改名、星火领取成功并显示「已领取」。
- 排名并列：900/700/700 → #1/#2/#2/#4/#5。
- 改名后榜单和 `me.name` 同步更新。
- 领取后 toast 与状态更新正常。

## 4. 未验证 / 已知边界

- 生产真实 OAuth 登录、第二设备并发、真实玩家远征领取未在本次本地 QA 中执行；部署后 smoke 覆盖。
- 生产 Caddy `X-Forwarded-For` 最后一跳与匿名限流需部署后验证。
- 真实断电/文件系统故障注入未执行；事务回滚通过 SQLite trigger 模拟。
- 未做 ETag/If-None-Match；60 秒刷新与限流足够当前规模。
- 目标 300/700/1,200 是 S1 初期值，活跃玩家增长后另行评审。
- 工作区 `apps/starfall-guild/src/game/__tests__/systems.test.ts` 有另一个卡池任务的未提交修复；本次本地构建使用了该文件，但**不纳入本次提交**。

## 5. 生产部署步骤（待授权）

1. 备份 `/opt/starfall/data/starfall.db`（一致性备份）、当前 `server`、当前 `dist`。
2. 准备安全回滚版本：旧读写 410、新 API 保持 Session 保护、不覆盖新积分。
3. 部署服务端 `.mjs` 与 `game-core.mjs`，重启 `starfall-api`。
4. 验证：旧接口 410、匿名新榜 200、其他 `/api/game/*` 未登录 401、health 200。
5. 替换 `dist` 内容（保留目录 inode），重启/重载 `starfall-web`。
6. 生产 smoke：游客看榜、账号 A 远征领取、进度变化、账号 B 刷新可见、领取一次、重复领取拒绝、改名同步、连续 10 分钟不 429。
7. 记录部署/回滚文档，观察日志与积分。

## 6. 回滚

- 前端：恢复上一版 `dist`；服务端保持旧接口 410，不回退到可写旧榜。
- 服务端：恢复预先准备的安全回滚版本；不要直接恢复 v1.0.1 原始 `server` 后重新开放旧写接口。
- 不覆盖上线后产生的 SQLite 新积分；如必须回滚数据库，先保留当前库副本并单独评估。
