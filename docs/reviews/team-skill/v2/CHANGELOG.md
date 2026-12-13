# Changelog

## 2.0.1 — 2026-12-02

- 检查器误报治理：BLOCKED 任务的未完成依赖降为 INFO；STATUS 指向 TODO/DONE 降为 INFO。
- 新增角色双布局检测（`roles/<role>/` 与 `<role>/` 同时存在 → ERROR）。
- 新增 HANDOFF 最小字段检查（更新时间/当前目标/下一步）。
- `/team` 固定说明只读、未唤醒下属；`/team-check` 明确不保证 STATUS 一致性。
- SKILL 精简，详细格式/规则/迁移步骤移入 `references/OPERATIONS.md`。
- 测试补充：INFO、Owner 不匹配、双布局、HANDOFF 字段。

## 2.0.0 — 2026-12-02

- 确立单一任务真相：`BOARD.md` 只放活跃任务，DONE/CANCELLED 归档到 `archive/YYYY-MM.md`。
- `STATUS.md` 改为固定头汇报快照，不再拥有任务状态；新增 `HANDOFF.md`、`RECOVERY.log.md`。
- `sessions.json` 升级为 v2（`version` + `roles`），不再存 `currentTask`。
- `team-check.mjs` 重写：校验任务状态、Owner、证据、依赖、STATUS 一致性、容量与旧格式。
- `/team` 默认只读状态检查；新增 `/team-check`、`/team-recover`。
- 恢复流程区分 `UNRESPONSIVE` 与 `SUSPECTED_LOST`，不因一次 ping 失败丢弃 sessionID。
- 收工从「三写」改为「两项必做 + MEMORY 条件触发」。
- 新增迁移章节与 fixture 测试。

## 1.0.0 — 2026-11-30

- 初始版本：1+N 协议、模板、`/team` 命令与只读检查脚本。
