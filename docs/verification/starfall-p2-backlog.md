# 星渡公会 P2 遗留清单（2026-12-13）

> 状态：**已修复并部署（v1.3.5，2026-12-13）**。以下保留原始问题描述、影响与验收点；修复实现见 `starfall-release-v1.3.5.md`，部署见 `starfall-v1.3.5-production-deploy-2026-12-13.md`。
> 来源：`docs/reviews/full-debug-2026-12-13/README.md` 第 4 轮评审记录。
> 范围：只记录问题、影响与候选修复路径；未修改代码，未安排实施。

## 背景

v1.3.4 补丁处理的是可被远程触发或导致卡局的问题（非法 Host 崩溃、原型键注入、restore 门禁、存档校验）。以下五项均为独立的一致性、可观测性或可维护性问题，不影响本次发布结论，因此单独立项。

## 1. 周榜历史归档

**现状**

- `leaderboard_scores` 以 `(season_id, player_id)` 为唯一行；跨周时 `week_score` 被新周分数覆盖（`apps/starfall-server/game-store.mjs` 的 `addLeaderboardScore`）。
- 只有 `leaderboard_weeks.progress` 保留每周全服进度；玩家维度的历史周榜没有归档。
- `GET /api/game/v1/leaderboard?week=` 接受任意合法周标识，但查询只命中当前仍存续的 `leaderboard_scores.week`；旧周返回空周榜，总榜仍是赛季累计。

**影响**：周切换后无法回看上一周排名；接口形似支持历史周，实际只对当前周有效。

**候选修复**

- 新增按周归档表（`season_id + week + player_id`），周切换或首次写入时快照上一周；
- 或明确接口只支持当前周，拒绝 `week` 参数并对旧周返回明确的错误码/空态说明。

**验收**

- 固定时钟跨周后能读取上一周完整前 50 名与分数；或旧周参数有明确错误码/空态文案，并有测试覆盖；
- 归档逻辑幂等，重复触发不重复计分。

## 2. auth.json 双损坏静默恢复

**现状**

- `apps/starfall-server/auth.mjs` 的 `AuthStore.load()` 依次尝试 `auth.json` 与 `auth.json.bak`；两者都不存在/解析失败时返回 `emptyData()`。
- 空数据随后会被正常写入流程持久化，原损坏文件不被保留或告警；账号、Session、星渡绑定关系会一起消失。
- 单文件损坏有 `.bak` 回退与主文件重写；双损坏路径没有任何可观测信号。

**影响**：磁盘故障或半写导致双档损坏时，服务“看起来正常”但所有玩家被登出，且丢失现场。

**候选修复**

- 双损坏时不静默初始化：将坏档重命名为 `.corrupt-<timestamp>` 保留证据，记录错误日志/健康状态，由运维决定是否从备份恢复；
- 或启动失败并要求显式重置（需评估可用性）；
- 至少增加启动/健康告警与恢复文档。

**验收**

- 双损坏 fixture 下不覆盖原始字节，能观察到明确错误状态；
- 单损坏仍能从 `.bak` 自动恢复；
- 恢复流程有测试与运维步骤。

## 3. 导入后云档清理原子性

**现状**

- `POST /api/game/v1/import` 先 `store.commitImport()`（SQLite 事务），再 `cloudSaves.remove()`（另一存储），最后 `store.markCleanupPending()`；三步跨存储，没有统一事务。
- 云档删除失败会被吞掉，留给下次 import 的 `IMPORTED/CLEANUP_PENDING` 分支重试；进程在 `commitImport` 后、状态更新前退出时，依赖重试路径兜底。
- `cleanup-ack` 只更新 `migration_jobs`，不校验云档是否真的删除。

**影响**：失败窗口内可能出现“权威档已导入、旧云档仍可读”或“云档已删、状态仍 PENDING”的双源/残留状态；当前靠重试收敛，缺少显式测试。

**候选修复**

- 把“待清理”作为持久状态写入同一事务，清理任务独立、幂等、可重放（启动扫描 + 定时重试）；
- `cleanup-ack` 前校验云档不存在，或以服务端清理结果为准，不依赖客户端；
- 明确失败时的返回语义（导入成功但清理待完成）。

**验收**

- 注入 `cloudSaves.remove` 抛错、进程中断两种故障，重启/重试后最终一致；
- 不出现可读的旧云档残留；
- 并发重复 import 不产生双份权威档。

## 4. gacha 保底展示与 `Date.now` 注入

**现状**

- 抽卡结果面板（`apps/starfall-guild/src/App.tsx`）无条件显示“距离 UR 保底”，但常驻池在 `apps/starfall-game-core/src/content.ts` 中 `allowUR: false`；同为展示层的 `GachaPanel` 已按 `banner.allowUR` 隐藏 UR 信息，两处不一致。
- `apps/starfall-game-core/src/economy.ts` 的 `pullGacha` 在写回存档时直接使用 `lastSettledAt: Date.now()`，绕过 `applyAction` 注入的 `now`；共享规则包头部契约明确禁止依赖 `Date.now()`。
- 其余 pity 计算按注入的 `random`/`now` 执行，硬保底判断在自增后比较，未发现 off-by-one。

**影响**：常驻池展示不存在的 UR 保底，误导玩家；权威结算的时间戳来源不一致，固定时钟测试与回放无法完全确定。

**候选修复**

- 结果面板复用 `banner.allowUR` 条件；
- `pullGacha` 接受 `now` 参数并由 `applyAction` 传入，移除函数内 `Date.now()`；
- 补固定 `now`/`random` 的保底与展示测试。

**验收**

- 常驻池结果面板不出现 UR 保底文案；
- `starfall-game-core` 内 `pullGacha` 无直接 `Date.now()`；
- 固定 `now` 下抽卡结果与 `lastSettledAt` 可重复。

## 5. `session.enter` 幂等

**现状**

- `apps/starfall-server/game-store.mjs` 的 `applyGameAction` 只对非 `session.enter` 动作写 `action_receipts`/`operations`；`session.enter` 每次都会执行 `settleForAction` 并 `revision + 1`。
- 前端每次进入生成新 `operationId`；网络超时重试会重新结算，返回新的 revision 与 report，而不是重放上一次结果。
- 服务端兜底 `operationId` 为 `session-${userId}-${秒}`，同秒并发请求会得到相同 ID，但因不写 receipt，实际不会触发幂等分支。

**影响**：进入游戏的重试会推进 revision、重复写入 `lastSettledAt`；对依赖 revision 的客户端是噪声，也让“操作幂等”语义只覆盖普通动作。

**候选修复**

- `session.enter` 同样写入 receipt，重放返回首次结果；
- 或把 enter 视为只读（不落库、不推进 revision），仅在需要结算时走显式动作；
- 兜底 ID 增加随机/高精度因子，避免同秒碰撞。

**验收**

- 相同 `operationId` 连续两次 enter 返回相同 revision，状态只推进一次；
- 不同 `operationId` 连续 enter 不重复发放离线收益/每日奖励；
- 并发同 ID 请求只有一个成功写入。

## 排期建议

- 五项互不依赖，可单独提交；1、3 涉及数据模型/迁移，优先做设计再实施。
- 2、4、5 改动小、风险低，适合作为下一批 server-only 补丁。
- 任何一项实施前先确认是否改变对外行为（尤其 1 的历史周接口与 5 的 revision 语义）。

## 未验证

- 未在真实生产数据上验证跨周归档与双损坏恢复；
- 未复现双源残留（仅代码路径分析）；
- 未运行固定时钟/故障注入测试（尚未实施修复）。
