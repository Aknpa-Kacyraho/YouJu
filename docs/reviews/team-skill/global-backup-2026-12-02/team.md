---
description: 恢复团队状态并汇报
---

使用 skill 工具加载 `team-orchestrator`，然后按当前项目 `docs/team/PROTOCOL.md` 执行恢复：

1. 读 `BOARD.md`、`sessions.json`、`ARCHITECT.md`（如有）和各角色 `STATUS.md`，列出未完成任务。
2. 按 `sessions.json` 逐个续接下属；失败标 `SESSION-LOST`，用对应 agent 新建会话并写回 sessionID。
3. 更新 `BOARD.md` 的“总设计师恢复”记录。
4. 汇报：谁在线/失联、未完成任务、建议下一步。

恢复期间不改业务代码、不跑测试、不 commit。当前项目没有 `docs/team/` 时先询问，不要擅自初始化。
