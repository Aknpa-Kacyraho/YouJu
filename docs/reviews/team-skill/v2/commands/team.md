---
description: 团队状态检查（只读，不唤醒下属）
---

使用 skill 工具加载 `team-orchestrator`，先读当前项目 `docs/team/PROTOCOL.md`，然后执行默认状态检查：

1. 读 `BOARD.md`、各角色 `STATUS.md` 固定头、`sessions.json`、`ARCHITECT.md` / `HANDOFF.md`（如有）。
2. 用 skill 提供的 `scripts/team-check.mjs` 检查当前项目（`--json` 可选），只报告，不自动修复。
3. 汇报：活跃任务、阻塞、状态冲突、在线风险、需要用户决策的事项。

本命令不 ping 下属、不改文件、不跑测试、不 commit。汇报末尾固定加一句：

> 本次为只读检查，未唤醒或联系任何下属。如需检查下属会话并尝试续接，请使用 `/team-recover`。
