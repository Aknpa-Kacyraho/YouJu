# 星渡 v1.0.0 后续四项：426 / operations 清理 / viewedStories / cleanup 14 天闸门（Round 6）

## 0. 你的角色

你是独立评审者。生产已部署 v1.0.0，用户只要求做以下四项，其他不做。请给出最小、可上线、可回滚的设计与验收，不要扩大范围。

## 1. 当前事实

- 前端：新 bundle 已上线；account 模式每个动作走 `/api/game/v1/action`。
- 服务端：`starfall-api`，SQLite `starfall.db`；`operations` 表记录除 `session.enter` 外的动作。
- 旧接口：`/api/cloud/v1/register`、`PUT` 等默认 410；旧前端仍可本地玩，但云存档写入被拒绝。
- 线上已有 94 条 operations（真实玩家点击/升级/任务/远征）。
- account 模式的 `viewedStories`（角色剧情已读）目前只写本地 `save`，刷新/换设备后不持久化。
- 旧数据 `cloud-saves.json`/`auth.json` 保留；cleanup 未执行。
- 用户明确：cleanup 本次不删，按 GPT 建议至少 14 天后评审。

## 2. 四项需求

### A. 旧客户端 426

用户认为旧客户端写接口 410 不够，希望明确 426。
需要解决：
- 什么请求返回 426？
- 新客户端如何标识版本？
- 旧客户端/旧缓存脚本如何被识别，而不误伤 curl、健康检查、正常新前端？
- 426 与 410 的边界：旧 `/api/cloud` 写接口继续 410，还是改 426？
- 是否需要 `X-Starfall-Client` / `clientBuild` / `apiVersion`？如何避免客户端伪造导致误判？
- 前端收到 426 如何提示刷新？

### B. operations 自动清理

- 线上每次真实点击/升级/任务/远征都会写 operations。
- 需要保留幂等，不能因为清理导致不可重复动作被重放。
- 请给出保留策略（按 action_type / 时间 / 数量）和清理频率。
- 清理必须只读/受控，失败不能影响服务；是否放进每日备份脚本或独立 cron？
- 清理后 SQLite 体积、WAL、备份大小如何控制？是否需要 VACUUM？

### C. viewedStories 持久化

- 角色剧情浏览（`viewedStories`）目前是 account 模式本地 UI 状态。
- 希望服务端持久化，刷新/换设备保留。
- 需要新增 action 类型还是并入现有 `story.complete`？`story.complete` 是活动剧情章节，不是角色剧情。
- 读剧情不发奖励，是否需要 revision/幂等？是否要防伪造大量 ID？
- 旧存档没有该字段，默认空数组；前端如何迁移？

### D. cleanup 14 天闸门

- 本次不删除旧数据。
- 需要 14 天后评审的最小检查清单和记录方式；是否用 cron/提醒或 release-state 状态。
- 旧 `cloud-saves.json`/`auth.json` 仍保留；如何证明没有被新服务写入？
- 14 天评审通过后，清理命令是否需要 dry-run + 明确确认？

## 3. 输出要求

1. 四项的最终设计（最小实现）
2. API/数据/前端改动点
3. 测试与验收
4. 上线顺序与回滚
5. 明确不做项
6. 一句话判断
