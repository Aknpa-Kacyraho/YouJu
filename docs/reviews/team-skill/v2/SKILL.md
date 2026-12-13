---
name: Team Orchestrator
description: 在任意仓库运行或恢复 1+N 多 agent 长期团队（总设计师 + 长期下属），包括状态检查、派活、验收、会话失联恢复、加人与文件记忆纪律。当用户输入 /team、/team-check、/team-recover，提到「团队恢复」「下属失联」「SESSION-LOST」「长期下属」，或项目已有 docs/team/PROTOCOL.md 时使用。
license: MIT
---

# Team Orchestrator

给 OpenCode 用的 1+N 长期团队协议：一个总设计师会话 + 若干长期下属会话，靠文件而不是会话记忆协作。

详细表格、字段、检查器规则与迁移步骤见 `references/OPERATIONS.md`。

## 硬规则

1. **项目协议优先**：先读 `docs/team/PROTOCOL.md`；与本 skill 冲突时以项目为准。
2. **一个事实一个权威位置**：任务状态只在 `BOARD.md` / `archive/`；`STATUS.md` 只是角色汇报快照；`sessions.json` 只存身份。
3. **下属不直接改 BOARD**：下属提交结果、证据、建议状态；总设计师验收后写入。
4. **会话不是记忆**：结论没写进文件，等于没发生。
5. **恢复默认只读**：`/team` 不 ping、不改文件、不跑测试、不 commit。
6. **一个任务一个下属**：文件所有权重叠时先拆单。
7. **不猜角色**：角色数量、名称、agent ID 以 `sessions.json` 为准。

## 何时使用

- 项目已有 `docs/team/`：`PROTOCOL.md`、`BOARD.md`、`sessions.json`、`ARCHITECT.md`、`<role>/` 或 `roles/<role>/` 下的 `CHARTER|MEMORY|STATUS.md`
- 用户要检查团队状态、恢复团队、派活、验收、加人、处理下属失联
- 用户输入 `/team`、`/team-check`、`/team-recover`

不适用：一次性任务；没有长期下属；普通功能开发（按项目 `AGENTS.md` 走，不要为了用 skill 而建团队）。

## 读取顺序

按顺序读，项目文件优先于本 skill：`PROTOCOL.md` → `BOARD.md` → `sessions.json` → `ARCHITECT.md` / `HANDOFF.md` → 各 `STATUS.md` 固定头。不要读全量 `MEMORY.md`。

如果项目没有 `docs/team/`：不要擅自创建。说明模板位置，询问是否初始化。

## 文件权威边界

`BOARD.md` / `archive/` 拥有任务状态；`STATUS.md` 只是角色汇报快照；`sessions.json` 只存身份；`HANDOFF.md` 是总设计师交接点；`RECOVERY.log.md` 只记异常与人工修复。`STATUS` 与 `BOARD` 冲突时，BOARD 是任务权威；先报告冲突，不自动改 BOARD。详见 `references/OPERATIONS.md`。

## 三种入口

### `/team` — 状态检查（默认）

读 `BOARD.md`、各 `STATUS.md` 固定头、`sessions.json`、`ARCHITECT.md` / `HANDOFF.md`，跑检查器，汇报：活跃任务、阻塞、状态冲突、需要用户决策的事项。

**不 ping、不改文件、不跑测试、不 commit。** 输出末尾固定说明：本次为只读检查，未唤醒或联系任何下属；需要续接用 `/team-recover`。

### `/team-check` — 结构检查

只读 `BOARD.md`、`archive/`、`sessions.json` 与角色目录，检查结构与机械规则；不读 STATUS、不 ping、不负责会话恢复，也不保证 STATUS 一致性。

### `/team-recover` — 完整恢复

只在需要继续执行中的任务、父会话上下文丢失、或用户明确要求时使用：

1. 读权威状态（不读全量 MEMORY / archive），跑检查器列出不一致。
2. 只 ping `DOING` / `BLOCKED` 和必要的 `REVIEW` owner；`TODO` 不 ping；ping 严格只读，不执行任务、不改文件、不重试命令。
3. 可并行 ping；单个超时先标 `UNRESPONSIVE`，二次确认仍失败才 `SUSPECTED_LOST`；不要因一次失败丢掉 sessionID。
4. 只有失联/替换/状态冲突/人工修复才写 `RECOVERY.log.md`；汇报在线/未响应/疑似失联、活跃任务、阻塞、风险。

## 派活

每条任务必须包含：任务 ID 与目标、所有权范围、可执行验收标准、禁止事项、上下文入口、已定决策 / 不要重开的问题 / 失败尝试、汇报格式。

一个任务一个下属。文件所有权重叠时先拆单。

## 验收与状态

- `TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`；取消用 `CANCELLED`。
- 通过 → 移入 `archive/YYYY-MM.md`；不通过 → 退回 `DOING` 并写原因。
- 缺外部条件 → `BLOCKED`，写清缺什么、需要谁决策；不要静默等待。
- 只有总设计师写 `BOARD.md`。下属在汇报里提交状态变更与证据。
- 陈旧汇报防护：报告头写 `task_id` / `reported_by` / `reported_at` / `based_on_status`；不一致时先核实。更新 BOARD 前重读任务行，更新后跑 `team-check`。

## 文件记忆纪律

- 开工三读：`CHARTER.md` → `MEMORY.md`（相关章节）→ `BOARD.md` 中自己的任务。
- 收工两项必做：提交任务报告/证据；总设计师更新 BOARD。
- 条件触发：只有产生可复用的长期知识才更新 MEMORY。
- `STATUS.md`：固定头 + 最近完成 3 条；`MEMORY.md`：稳定事实写来源，易变事实写来源 + 最后验证日期 + 失效条件，推翻旧结论用 `superseded by`。
- 容量：`MEMORY.md` ≤ 200 行、≤ 16 KB、单行 ≤ 500 字符；`BOARD.md` ≤ 16 KB、活跃任务建议 ≤ 15 张。

## 加人 / 减人

只在以下情况加长期下属：现有下属长期排队（同一角色 ≥2 个任务等待）；出现新的稳定领域且所有权不重叠；跨项目复用且规则可隔离。

流程：写边界 → 建 `roles/<role>/{CHARTER,MEMORY,STATUS}.md` → 建 agent → 登记 `sessions.json` → 更新文件所有权 → 入职只读盘点。退休：停止派活 → 确认无 `DOING`/长操作 → 标 `retired`。建议上限 4–6 个长期下属。

## 常见错误

- 恢复时直接改业务代码：先把状态对账做完。
- 下属失联后继续用旧 sessionID：先二次确认，仍失败才重建。
- 多人同时改 `BOARD.md`：下属不写 BOARD，由总设计师统一写。
- 把 DONE 留在活跃板：当天移入 archive，否则 BOARD 会重新膨胀。

## 项目差异（不要写进本 skill）

- 目录所有权、共享文件、红线、验收命令、权限、git/部署流程、生产边界、产品/设计规范、领域术语
- 角色数量与名称（从 `sessions.json` 读取）

## 模板与脚本

- 详细操作：`references/OPERATIONS.md`
- `templates/`：PROTOCOL / ARCHITECT / CHARTER / MEMORY / STATUS / BOARD / archive / HANDOFF / RECOVERY / START / sessions；复制后替换 `<...>`。
- 检查脚本（路径相对本 skill 目录）：

```bash
node scripts/team-check.mjs <项目根目录>
node scripts/team-check.mjs <项目根目录> --json
node scripts/team-check.mjs <项目根目录> --strict
```

`--strict` 让 WARNING 也返回非零；INFO 不算失败。脚本永远不修改文件。
