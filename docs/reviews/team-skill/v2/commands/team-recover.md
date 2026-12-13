---
description: 完整恢复团队（续接下属、确认失联）
---

使用 skill 工具加载 `team-orchestrator`，按当前项目 `docs/team/PROTOCOL.md` 执行完整恢复：

1. 读 `BOARD.md` 活跃区、`sessions.json`、`ARCHITECT.md` / `HANDOFF.md`、各 `STATUS.md` 固定头；不读全量 MEMORY / archive。
2. 运行 `scripts/team-check.mjs`，列出不一致。
3. 只 ping `DOING` / `BLOCKED` 和必要的 `REVIEW` owner；`TODO` 不 ping。
4. ping 严格只读：只报告当前任务、最近产出、阻塞、未完成的长操作；不执行任务、不改文件、不重试命令。
5. 可并行 ping；单个超时先标 `UNRESPONSIVE`，二次确认仍失败才 `SUSPECTED_LOST`；不要因一次失败丢掉 sessionID。
6. 只有失联/替换/状态冲突/人工修复才写 `RECOVERY.log.md`；正常恢复不写日志。
7. 汇报：在线/未响应/疑似失联、活跃任务、阻塞、风险、需要用户决策。

恢复期间不改业务代码、不跑测试、不 commit。确认失联后才用对应 agent 新建会话，并写回 `sessions.json`。
