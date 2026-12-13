---
name: Team Orchestrator
description: 在任意仓库运行或恢复 1+N 多 agent 长期团队（总设计师 + 长期下属），包括会话失联后的恢复、派活、验收、加人与文件记忆纪律。当用户输入 /team，提到「团队恢复」「下属失联」「SESSION-LOST」「1+3 团队」「长期下属」，或项目已有 docs/team/PROTOCOL.md 时使用。
license: MIT
---

# Team Orchestrator

给 OpenCode 用的 1+N 长期团队协议：一个总设计师会话 + 若干长期下属会话，靠文件而不是会话记忆协作。

## 硬规则

1. **项目协议优先**：先读 `docs/team/PROTOCOL.md`；与本 skill 冲突时以项目为准。
2. **会话不是记忆**：结论没写进 `STATUS.md` / `MEMORY.md` / `BOARD.md`，等于没发生。
3. **恢复不改代码**：`/team` 只做状态恢复、续接、汇报；不跑测试、不 commit。
4. **一个任务一个下属**：文件所有权重叠时先拆单，避免并发改同一文件。
5. **不猜角色**：角色数量、名称、agent ID 以 `sessions.json` 为准。

## 何时使用

- 项目已有 `docs/team/`：`PROTOCOL.md`、`BOARD.md`、`sessions.json`、`ARCHITECT.md`、`<role>/CHARTER|MEMORY|STATUS.md`
- 用户要恢复团队、查看任务、派活、验收、加人、处理下属失联
- 用户输入 `/team`

不适用：一次性任务；没有长期下属；普通功能开发（此时按项目 `AGENTS.md` 走，不要为了用 skill 而建团队）。

## 读取顺序

按顺序读，项目文件优先于本 skill：

1. `docs/team/PROTOCOL.md` — 项目协议
2. `docs/team/BOARD.md` — 唯一任务真相
3. `docs/team/sessions.json` — 角色、agent ID、sessionID
4. `docs/team/ARCHITECT.md` — 总设计师长期记忆（如有）
5. 各角色 `STATUS.md` — 只看状态，不读全量 `MEMORY.md`

如果项目没有 `docs/team/`：不要擅自创建。说明模板位置，询问是否初始化。

## 恢复流程（/team）

1. 列出未完成任务：`DOING` / `REVIEW` / `BLOCKED`，标 owner 与阻塞原因。
2. 逐个按 `sessions.json` 的 `sessionId` 续接下属：让它先读自己的 `STATUS.md`，回一句「在线，当前任务 X」。
3. 续接失败标 `SESSION-LOST`；用该角色登记的 `agent` 新建会话，首条消息让它读 `PROTOCOL → CHARTER → MEMORY → BOARD → STATUS`，把新 `sessionId` 写回 `sessions.json`。
4. 在 `BOARD.md` 写一条「总设计师恢复」记录：时间、在线/失联、未完成任务。
5. 汇报：谁在线、谁失联、未完成任务、建议下一步。

发现任务卡在 `DOING` 但没有 owner，先记录再处理。不要用旧 sessionID 反复重试。

## 新项目初始化

1. 把 `templates/` 复制到项目 `docs/team/`，替换 `<...>` 占位符。
2. 为每个角色建 `<role>/{CHARTER,MEMORY,STATUS}.md`，先写清所有权与禁止事项。
3. 建项目 agent 配置（subagent），ID 与 `sessions.json` 的 `agent` 一致。
4. 填 `sessions.json`；`sessionId` 先留 `null`。
5. 入职任务只读：读三件套、复述边界、盘点现状，不改代码。

## 派活

每条任务必须包含六项：

| 项 | 要求 |
|---|---|
| 任务 ID 与目标 | 一句话，可验收 |
| 所有权范围 | 允许改哪些路径 |
| 验收标准 | 可执行检查，不写「做好点」 |
| 禁止事项 | 不要碰的路径/命令 |
| 上下文入口 | 读哪几个文件，不让它猜 |
| 汇报格式 | 改了什么/验证结果/风险/下一步 |

一个任务一个下属。文件所有权重叠时先拆单，不要让两个人同时改同一文件。

## 验收与状态

- `TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`
- 通过 → `DONE`；不通过 → 退回 `DOING` 并写原因
- 缺外部条件 → `BLOCKED`，写清缺什么、需要谁决策；不要静默等待
- 并行任务时由总设计师统一写 `BOARD.md`；下属在汇报里提交状态变更

## 文件记忆纪律

- 开工三读：`CHARTER.md` → `MEMORY.md` → `BOARD.md` 中自己的任务
- 收工三写：`STATUS.md`（进度/下一步/阻塞）、`MEMORY.md`（只写长期事实/决策/坑）、`BOARD.md`（状态 + 验收证据）
- `MEMORY.md` 超过 200 行或每完成 3 个任务，把过时内容移到 `MEMORY.archive.md`
- 恢复时不要重建人格：先读三件套，再在 `STATUS.md` 写「已恢复，当前任务 X」

## 加人

只在以下情况加长期下属：

- 现有下属长期排队（同一角色 ≥2 个任务等待）
- 出现新的稳定领域，且与现有所有权不重叠
- 跨项目复用，且项目规则可以隔离

流程：写边界 → 建 `<role>/{CHARTER,MEMORY,STATUS}.md` → 建项目 agent 配置 → 登记 `sessions.json` → 更新 `PROTOCOL`/`AGENTS.md` 的文件所有权 → 入职任务先只读盘点。

建议上限 4–6 个长期下属；再多，调度和上下文成本会超过收益。

## 常见错误

- 恢复时直接改业务代码：先把状态对账做完。
- 下属失联后继续用旧 sessionID：失败一次就标 `SESSION-LOST`，新建会话。
- 多人同时改 `BOARD.md`：并行任务由总设计师统一写。
- 恢复时读全量 `MEMORY.md`：只看 `STATUS.md`，需要时再查。
- 把项目专属规则写进通用 skill：留在项目 `PROTOCOL.md`/`CHARTER.md`。
- 为了一次性任务建长期团队：直接做，别加调度成本。

## 项目差异（不要写进本 skill）

- 目录所有权、共享文件、红线、验收命令
- 权限、git/部署流程、生产边界
- 产品与设计规范、领域术语
- 角色数量与名称（从 `sessions.json` 读取）

## 模板与脚本

- `templates/PROTOCOL.md`
- `templates/ARCHITECT.md`
- `templates/CHARTER.md`
- `templates/MEMORY.md`
- `templates/STATUS.md`
- `templates/BOARD.md`
- `templates/START.md`
- `templates/sessions.json`

复制到项目 `docs/team/` 后替换 `<...>` 占位符。

恢复前可运行只读检查：

```bash
node scripts/team-check.mjs <项目根目录>
```

脚本路径相对本 skill 目录；不传参数时检查当前目录。加 `--json` 输出机器可读结果。
