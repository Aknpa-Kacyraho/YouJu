# Team Orchestrator 操作手册

> 本文件是 `SKILL.md` 的详细参考。日常只需读 SKILL；需要表格格式、字段定义、检查器规则或迁移步骤时读这里。

## 0. 权威边界

| 文件 | 职责 | 谁写 |
|---|---|---|
| `BOARD.md` | 活跃任务：ID、目标、Owner、状态、验收标准、证据、依赖 | 总设计师 |
| `archive/YYYY-MM.md` | DONE / CANCELLED | 总设计师 |
| `sessions.json` | 角色、agent ID、sessionID、注册/最后确认日期 | 总设计师 |
| `<role>/STATUS.md` | 最近汇报快照 | 对应角色 |
| `<role>/MEMORY.md` | 长期知识；不写流水 | 对应角色 |
| `HANDOFF.md` | 总设计师当前交接点 | 总设计师 |
| `RECOVERY.log.md` | 只记异常与人工修复 | 总设计师 |

## 1. BOARD 活跃表

```md
## 活跃任务

| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |
|---|---|---|---|---|---|---|
| T-076 | 生产上线门禁 | platform | BLOCKED | 真实备份+独立恢复+迁移兼容+公开 smoke | reports/T-076.md | 需 VPS 授权 |
```

- 只放 `TODO` / `DOING` / `REVIEW` / `BLOCKED`。
- 表头必须精确；列顺序固定；单元格不换行；不写未转义的 `|`；不写 HTML。
- `DOING` / `REVIEW` / `BLOCKED` 必须有 Owner；`REVIEW` 必须有证据；`BLOCKED` 必须有解除条件。
- 目标建议 ≤100 字符，验收标准 ≤300，证据/依赖 ≤200；超限是 WARNING。
- `DONE` / `CANCELLED` 当天移入 `archive/YYYY-MM.md`，不在活跃板重复。

## 2. 归档表

```md
## 已归档任务

| ID | 目标 | Owner | 状态 | 完成日期 | 证据 |
|---|---|---|---|---|---|
| T-001 | 团队骨架 | 总设计师 | DONE | 2026-11-26 | docs/team/** |
```

- 状态只允许 `DONE` / `CANCELLED`。
- 完成日期必须是 `YYYY-MM-DD`；证据保留路径或说明。
- 跨月未完成任务继续留在 BOARD，不复制到归档。

## 3. STATUS 固定头

```md
# <role> 状态

- 更新时间: 2026-12-02 14:00
- 汇报状态: IDLE | WORKING | BLOCKED | REVIEW
- 当前任务: T-076
- 最近产出: 1–3 条
- 验证: 命令 + 结果
- 阻塞 / 需要决策: ...
- 下一步: ...
- 执行中的长操作: 无 | 命令 + 是否可安全重试

## 最近完成（最多 3 条）
- T-074 DONE 2026-11-28 证据 ...
```

- 恢复只读固定头；旧流水放 `STATUS.archive.md`。
- `当前任务` 与 BOARD 的 Owner/状态不一致时，检查器按 ERROR/WARNING/INFO 分级；先报告，不自动改 BOARD。

## 4. sessions.json v2

```json
{
  "version": 2,
  "updatedAt": "2026-12-02",
  "roles": {
    "platform": {
      "agent": "team/platform",
      "sessionId": "ses_xxx",
      "createdAt": "2026-11-26",
      "lastVerified": null
    }
  }
}
```

- `lastVerified`：最近一次**实际确认会话有效**的时间；`/team` 和 `/team-check` 不更新，`/team-recover` 成功后才更新；ping 失败不写成功时间。
- 不存 `currentTask` / `state`；在线状态是恢复过程的临时观察，不持久化。
- 兼容旧格式，但会 WARNING；迁移后转 v2。

## 5. 报告与陈旧防护

```md
task_id: T-xxx
reported_by: <role>
reported_at: YYYY-MM-DDTHH:mm:ss+08:00
based_on_status: DOING | REVIEW | BLOCKED
```

```text
[任务 ID] 状态：DONE / BLOCKED / NEEDS-REVIEW
- 改了什么（文件 + 一句话）
- 为什么这么做（关键决策）
- 验证：命令 + 结果（通过 / 失败 / 未跑）
- 风险 / 未验证
- 当前执行中的长操作：无 / 命令 + 是否可安全重试
- 下一步建议
```

- 下属只提交报告、证据、建议状态；总设计师验收后写 BOARD。
- `based_on_status` 与当前 BOARD 状态不一致时，重新核实，不直接应用旧报告。
- 更新 BOARD 前重读任务行；更新后跑 `team-check`。

## 6. 任务生命周期

`TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`；取消用 `CANCELLED`。

- 总设计师建卡：ID、目标、验收标准、所有权、禁止事项、依赖。
- 下属领任务：汇报确认；总设计师移到 `DOING`。
- 下属完成：结果写 STATUS/报告；总设计师移到 `REVIEW`。
- 验收通过：移入 archive；不通过：退回 `DOING` 并写原因。
- 阻塞：写清缺什么、需要谁决策；不要静默等待。

## 7. 新项目初始化

1. 复制 `templates/` 到项目 `docs/team/`，替换 `<...>`。
2. 每个角色建 `roles/<role>/{CHARTER,MEMORY,STATUS}.md`；已有项目也可用 `<role>/`。
3. 建项目 subagent，ID 与 `sessions.json` 的 `agent` 一致。
4. 填 `sessions.json` v2；`sessionId` 先 `null`。
5. 建 `archive/`、`HANDOFF.md`、`RECOVERY.log.md`。
6. 入职任务只读：读三件套、复述边界、盘点现状，不改代码。

## 8. 检查器规则

`node <skill>/scripts/team-check.mjs <项目根目录> [--json] [--strict] [--now YYYY-MM-DD]`

ERROR（必须处理）：
- 缺必需文件；sessions JSON 非法；任务 ID 重复；活跃板出现 DONE/CANCELLED；状态非法；DOING/REVIEW/BLOCKED 缺 Owner；REVIEW 缺证据；BLOCKED 缺解除条件；依赖不存在/循环/已取消；STATUS 当前任务不存在/Owner 不匹配/CANCELLED；角色目录缺失；角色双布局；sessions sessionId 重复。

WARNING（需要关注）：
- 活跃任务 >15 / >25；BOARD >16 KB；STATUS 过期；MEMORY 超容量/单行过长；字段过长；sessions 旧格式；HANDOFF 字段缺失；依赖未完成但当前任务不是 BLOCKED。

INFO（合法但值得知道）：
- BLOCKED 任务的依赖未完成（正常阻塞链）；STATUS 当前任务仍是 TODO/DONE（正常过渡）；没有 HANDOFF（可选）；archive 为空。

`--strict` 让 WARNING 也返回非零；INFO 不算失败。脚本永远不修改文件。

## 9. 恢复语义

- `/team`：读 BOARD/STATUS/sessions/ARCHITECT/HANDOFF，跑检查器，汇报；不 ping、不改文件。
- `/team-check`：只读 BOARD/archive/sessions/角色目录，做结构检查；不读 STATUS、不 ping。
- `/team-recover`：只 ping `DOING`/`BLOCKED`/必要 `REVIEW`；严格只读；一次超时标 `UNRESPONSIVE`，二次确认仍失败才 `SUSPECTED_LOST`；不要因一次失败丢 sessionID。
- 只有失联/替换/状态冲突/人工修复写 `RECOVERY.log.md`；正常恢复不写。

## 10. 迁移旧看板

1. 备份 `docs/team` 到 `docs/team/migration/<日期>/`，记录 SHA。
2. 解析旧 BOARD：区分任务定义与正文引用；DONE/CANCELLED 进 archive，活跃任务留 BOARD。
3. 冲突 ID 人工确认，生成 `reconciliation.csv`（id / old_status / new_status / owner / resolution / evidence）。
4. 旧 STATUS 移到 `STATUS.archive.md`，新 STATUS 写固定头。
5. sessions 转 v2；`lastTask` 人工核对后丢弃。
6. 验证：旧 ID 全部保留、无重复定义、`team-check --strict` 无 ERROR/WARNING（INFO 允许）。
7. 在 `RECOVERY.log.md` 记录迁移摘要与人工映射；不要重写原始快照。

## 11. 文件清单

- `templates/PROTOCOL.md`
- `templates/ARCHITECT.md`
- `templates/CHARTER.md`
- `templates/MEMORY.md`
- `templates/STATUS.md`
- `templates/BOARD.md`
- `templates/archive/YYYY-MM.md`
- `templates/HANDOFF.md`
- `templates/RECOVERY.log.md`
- `templates/START.md`
- `templates/sessions.json`

复制到项目 `docs/team/` 后替换 `<...>` 占位符。
