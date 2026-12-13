# `/team` v2 评审与迁移记录

日期：2026-12-02
任务：T-112（`team-orchestrator` v2 + 游局 `docs/team` 迁移）
状态：已完成；`team-check` 0 ERROR，2 个预期依赖 WARNING。

## 评审过程

- 使用 `ai-review-loop` 的 ChatGPT 网页评审，三轮：
  - `packet-round1.md` / `round-1-response.md`：诊断与改进方向。
  - `packet-round2.md` / `round-2-response.md`：具体落地设计；结论为 GO，提出 4 项 P0 修正。
  - `packet-round3.md` / `round-3-response.md`：实现后评审；结论 v2.0.0 GO、v2.0.1 只做误报治理/迁移审计/入口收敛。
- 评审结论摘要：
  - 唯一任务真相：BOARD 拥有任务状态；STATUS 只是汇报快照；sessions 不存 currentTask。
  - BOARD 活跃任务 + `archive/YYYY-MM.md`；不做 JSON 任务库 + 生成视图。
  - `/team` 默认只读；`/team-recover` 才 ping；一次 ping 失败不等于 SESSION-LOST。
  - 收工两项必做；MEMORY 条件触发；容量用字节/行数/单行长度。
  - 检查器优先做机械可验证的结构与一致性；不做自动修复、自动 session 替换、文件路径锁。
  - v2.0.1：BLOCKED 依赖链降 INFO、STATUS TODO/DONE 降 INFO、双布局检测、HANDOFF 字段检查、SKILL 收敛到 references。

## 产物

- `v2/`：通用 skill 候选实现（SKILL、templates、commands、team-check、tests、GitHub workflow）。
- `migrate-board.mjs`：从旧 BOARD 解析 167 条记录、110 个任务 ID，生成迁移输出。
- `migration-output/`：新 BOARD、archive、sessions、对账 CSV、迁移报告。
- `staging/`：完整迁移后的 `docs/team` 预演；已在主项目落地。
- `global-backup-2026-12-02/`：安装前全局 skill 与 `/team` 命令备份。

## 迁移结果

- 旧 BOARD：63.4 KB / 110 个任务 ID / 167 次出现 / 58 个重复 ID。
- 新结构：活跃 13 / 归档 98（含 T-112）/ 总计 111；110 个旧 ID 全部保留，无缺失、无重复定义。
- 人工确认 4 项：T-012（BLOCKED → DONE）、T-105（ACCEPTED → DONE）、STUDIO-MEDIA-02（DEPLOYED/PENDING → REVIEW）、T-111（保留 REVIEW）。
- 原始快照：`docs/team/migration/2026-12-02/`；未修改。
- STATUS 旧流水：各角色 `STATUS.archive.md`；ui/play MEMORY 完整旧版在 `MEMORY.archive.md`。

## 验证

```powershell
node C:\Users\q1162\.config\opencode\skills\team-orchestrator\scripts\team-check.mjs D:\Game\Webgames --now 2026-12-02 --strict
# 活跃 13 / 归档 98 / 总计 111；0 ERROR；0 WARNING；2 INFO（T-070/T-071 正常阻塞链）

node docs\reviews\team-skill\v2\tests\run.mjs
# 20 项 fixture 断言全部通过
```

GitHub：

- 仓库 `Aknpa-Kacyraho/team-orchestrator`
- `ce2971c` feat!: team-orchestrator v2
- `97b6f5d` docs: legacy layout compatibility
- `caec556` docs: remove subordinate BOARD writes
- `924f00d` docs: point templates at skill's team-check
- `b99a58e` feat: v2.0.1 quieter checker, dual-layout guard, handoff check, slimmer skill
- GitHub Actions `validate` 对应提交均通过。

## 未验证 / 后续

- 未在真实压缩/换窗口场景跑 `/team-recover` 的 ping 分级；需要实际任务周期验证。
- 未自动触发 OpenCode 命令；`/team`、`/team-check`、`/team-recover` 已安装，下一次会话可实际调用。
- T-070/T-071 的依赖 WARNING 是现实阻塞链，不是迁移错误。
