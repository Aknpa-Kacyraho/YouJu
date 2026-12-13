---
description: 团队结构检查（不读 STATUS、不恢复会话）
---

使用 skill 工具加载 `team-orchestrator`，然后用 skill 提供的 `scripts/team-check.mjs` 检查当前项目：

- 只读 `BOARD.md`、`archive/`、`sessions.json` 与角色目录结构。
- 检查机械规则：表格/状态/Owner/证据/依赖/重复 ID/容量/HANDOFF 字段。
- 不读各角色 `STATUS.md`，不 ping 下属，不改文件，不负责会话恢复，也不保证 STATUS 与 BOARD 一致。
- 汇报 ERROR / WARNING / INFO 摘要；`--strict` 可作为提交前门禁（INFO 不算失败）。

如果检查器报告旧格式看板，提示用户按 `docs/team/migration/` 迁移，不要自动改写。
