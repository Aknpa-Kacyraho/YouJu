# 星渡服务器权威存档 · 外部讨论记录

## Round 1

- 时间：2026-12-13
- 评审者：ChatGPT 网页（独立新会话）
- 会话：https://chatgpt.com/c/6b1e33fd-c8fc-83ee-88c6-07f3e6cef47c
- 讨论包：`discussion-round1.md`
- 原始回复：`round-1-response.md`
- 执行记录：`round-1-run.json`（runId `ARL-bc579a58-4507-417d-b504-a697c0a8247b`，COMPLETED）

### 结论摘要

- 渐进式服务器权威；经济结果必须服务端，展示留在客户端。
- 游客本地档保留，首次登录一次性导入，之后服务器权威。
- SQLite + 独立 game-core 规则包 + 客户端只提交意图。
- Lazy settlement；点击 P0 低频批量提交。
- 同步码冻结/下线；语音动画先 UI 锁；十连 100。

## Round 2

- 时间：2026-12-13
- 会话：https://chatgpt.com/c/6b1e3653-8980-83ee-99f1-ffdfbffdb02a
- 讨论包：`discussion-round2.md`
- 原始回复：`round-2-response.md`
- 执行记录：`round-2-run.json`（runId `ARL-5e4989ab-850c-46c8-84df-6050baa473ab`，COMPLETED）
- 结论：**需修正后再进入 P0**。

### 必须修正项（已写入补充约束）

1. 迁移状态机（`migration_jobs`：PENDING → IMPORTED → CLEANUP_PENDING → COMPLETED）。
2. 同步码退出自动迁移候选，只进冷备。
3. `operationId` 账号作用域复合主键 + `request_hash` + 长期保留不可重复动作。
4. 事务顺序、失败分类、`UPDATE ... WHERE revision=?` 检查 affected rows。
5. `playerId` 永久身份表 `player_identities`。
6. 排行榜 `season_id` 与 `leaderboard_archive`。
7. 迁移预检与 `CLOUD_SECRET` 恢复策略。
8. `validateState` 四层校验（结构/ID/数值/跨字段）。
9. game-core `RULES_VERSION` 与 `BUILD_ID`/`CONTENT_HASH` 分离。
10. `GET /state` 只读；`session.enter` 负责结算与离线报告。
11. 授权码一次性消费与 Session 原子性验证。
12. P0 不做「半权威上线」：account 模式一次性切换。

## 用户决策

- 未登录：保留游客本地档，可玩，不进排行榜。
- 老玩家：系统自动选最新存档；迁移后清空探索积分重新计榜；立即删除旧存档副本，统一为服务器权威档。
- 同步码云存档：直接下线。
- 先冻结设计，再进入 P0。

## 冻结包

- `docs/design/starfall-authoritative-architecture.md`
- `docs/design/starfall-save-v3.md`
- `docs/design/starfall-sqlite-migration.md`
- `docs/design/starfall-game-core.md`
- `docs/design/starfall-p0-implementation-constraints.md`（冲突时以此为准）

## Round 3

- 时间：2026-12-13
- 会话：https://chatgpt.com/c/6b1e441b-2770-83ee-9835-0c2082b1e32a
- 讨论包：`discussion-round3.md`
- 原始回复：`round-3-response.md`
- 执行记录：`round-3-run.json`
- 结论：**有条件通过，暂缓生产变更**。

必须前置：

1. SQLite → JSON 导出、回灌、再导出，业务数据哈希一致。
2. 隔离环境完整迁移演练（含中断迁移）。
3. 隔离环境 SQLite 强制 kill 恢复测试。
4. 生产配置/版本冻结；独立 `starfall-release-v1.0.0`。
5. 生产备份、维护窗口、外部冷备。
6. 旧数据 cleanup 延后至少 30 天，默认 dry-run。

已执行：commit C1–C5、tag `starfall-release-v1.0.0`、导出回灌验证、kill 恢复测试、24 账号迁移演练、cleanup dry-run。未执行生产切换。

## P0 实现进度

- 2026-12-13：本地实现完成（game-core、SQLite、game API、前端 account 模式、迁移/预检/备份）。
- 验证记录：`docs/verification/starfall-authoritative-p0-2026-12-13.md`。
- 未部署生产；部署前需关闭旧云存档写接口、完成真实浏览器回归与 SQLite 崩溃恢复演练。

## 待确认

- 用户确认冻结后，进入 P0 实现。
- 语音/动画只做 UI 锁，资源直链作为已知限制。
- 十连 100 可直接随小改动先做，不阻塞 P0。
