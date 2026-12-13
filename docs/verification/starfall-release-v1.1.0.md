# 星渡公会 v1.1.0 发布基线（2026-12-13）

> 状态：Release Candidate，全服探索榜 S1 + 角色剧情/Build 集成
> 基于 v1.0.1

## 0. 同批集成

生产 `dist` 已包含并行窗口的角色剧情/Build 前端，但对应服务端与代码提交未落地。本次集成分支统一纳入：

- 星织角色专属剧情（5 幕）、剧情选择与首通奖励。
- 建造项目、捐献、阶段进度与纪念领取。
- 付费远征与 1% 彩蛋、相关 SQLite 表/收据。
- 角色美术、Evelyn 语音、UR 招募影片等资源更新。
- 上述代码来自主工作区未提交快照，已在本分支补齐测试并通过构建。

## 1. 变更

- 全服探索榜改为服务器权威：积分只由 `expedition.claim` 在 SQLite 事务内写入。
- 旧匿名 `GET/POST /api/leaderboard` 固定 410；前端删除旧提交和旧榜回退。
- 新榜 `GET /api/game/v1/leaderboard` 允许匿名只读；登录返回当前周个人排名。
- S1 全服目标 300 / 700 / 1,200；个人 300 / 900 / 1,800。
- 全服阶段奖励要求本周个人积分 ≥1；服务器按 `tierId` 判断全服/个人。
- 同分同名次；Top50 外仍返回准确排名；历史周可查，非法周 400。
- 匿名 60 次/小时/IP；登录 120 次/小时/用户；429 带 `Retry-After`。
- 账号模式显示服务器昵称并支持改名；游客只读。
- 前端 60 秒可见刷新、隐藏停止、恢复可见/远征领取后立即刷新。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.1.0 |
| `starfall-server` | 1.1.0 |
| `starfall-game-core` | 1.1.0 |
| 部署整体 | `starfall-release-v1.1.0` |
| SQLite schema | 1（仅新增排行榜索引，启动时自动创建） |
| 存档结构 | v3 |

## 3. 数据兼容

- 无存档迁移；`leaderboard_scores` / `leaderboard_weeks` 结构不变。
- `CREATE INDEX IF NOT EXISTS` 在启动时执行，不阻塞现有数据。
- 旧 `leaderboard.json` 为空；不再读写，部署前随备份保留。
- S1 现有积分不清空；目标下调只影响新领取。

## 4. 验证

- game-core：16 tests / typecheck / build。
- guild：62 tests / typecheck / vite build。
- server：auth、cloud、game-store、game-api、leaderboard API、并发领取、事务回滚、HTTP、迁移、rehearsal、cleanup、operations、backup、export、kill-recovery 全通过。
- 本地浏览器：游客/账号桌面与 375px、并列排名、改名、星火领取、已领取状态。

## 5. 部署

- 备份 `/opt/starfall/data/starfall.db`、当前 `server`、当前 `dist`。
- 准备安全回滚版本（旧读写 410、新 API 保持 Session 保护）。
- 替换 `/opt/starfall/server`、`/opt/starfall/dist` 内容，重启/重载 `starfall-api` / `starfall-web`。
- 部署后 smoke：旧接口 410、匿名新榜、登录个人排名、其他 game API 401、远征领取、进度变化、重复领取拒绝、改名同步、10 分钟不 429。
- 不执行旧数据 cleanup。
