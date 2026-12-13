# 评审请求：优化 OpenCode 的 1+N 长期团队协议 `/team`

你是一名独立架构评审者。请评审下面这套「总设计师 + 长期下属」多 agent 协作协议（OpenCode skill + `/team` 命令）的诊断与改进提案。目标不是夸赞，而是找出：错误假设、遗漏的失败模式、过度设计、优先级错误，以及更简单的替代方案。

## 1. 背景

- 运行环境：OpenCode V2（Windows），一个主会话（总设计师）+ 4 个长期 subagent 会话（platform / rules / ui / play）。
- 协作不靠会话记忆，靠仓库内 `docs/team/` 文件：`PROTOCOL.md`（流程权威）、`BOARD.md`（唯一任务真相）、`sessions.json`（会话注册表）、`ARCHITECT.md`（总设计师章程）、每个角色的 `CHARTER.md` / `MEMORY.md` / `STATUS.md`。
- 通用部分已抽成全局 skill `team-orchestrator`（SKILL.md + templates + team-check.mjs），`/team` 是薄命令：加载 skill，按项目 PROTOCOL 恢复。
- subagent 特点：子会话上下文独立；父会话用 `subagent` 工具带 `sessionID` 续接；子会话后台运行，空闲时向父会话回报；父会话上下文也会被压缩。
- 用户只对接总设计师；总设计师负责拆单、派活、验收、更新看板，原则上下属不直接改 BOARD（并行时统一由总设计师写）。
- 任务状态机：`TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`。任务是 ≤ 半天粒度的卡。

## 2. 实际运行数据（6 天，约 95 个任务）

- `BOARD.md`：63 KB，251 行；110 个不同任务 ID，167 次出现；约 58 个 ID 同时出现在「批次表」和「已完成」表；顶部还有「恢复记录」「当前冲刺」「进行中 / 待验收 / 阻塞 / 已完成」「决策记录」。最近一次恢复要把全文读完。
- `STATUS.md`：每个角色 3–6 KB，实际是「当前任务 + 本项目所有历史任务流水」，与 BOARD 重复。最近一次恢复发现 ui/STATUS 把已 DONE 的任务写成「待验收」，与 BOARD 漂移；恢复时人工修正。
- `MEMORY.md`：platform 14 KB / 17 行，ui 35 KB / 81 行，rules 7.5 KB，play 18 KB。协议写「超过 200 行归档」，但单行极长，行数从未触发；部分事实没有「最后验证日期」与失效条件。
- `sessions.json`：只有 `agent`、`sessionId`、`createdAt`、`lastTask`；没有在线状态、心跳、当前任务、最后汇报时间。`lastTask` 已滞后。
- `team-check.mjs`：只检查文件存在、sessions.json 格式、sessionId 重复、未登记角色目录。对上述 BOARD 膨胀、STATUS 漂移、过期 MEMORY、重复任务 ID、任务卡缺字段，全部返回 **0 警告 0 错误**。
- 恢复只发生过一次：3 个下属 ping 成功，未 ping play；恢复后人工同步 STATUS 与 sessions。没有 SESSION-LOST 的实战数据。
- 已有事故/漂移：BOARD 中 T-012 仍是 `BLOCKED`，但 PROTOCOL 第 11 节声称「skill 已落地」；BOARD 出现任务状态 `ACCEPTED`，不在协议允许的状态集合里；「当前冲刺」只列两个早已 DONE 的任务。

## 3. 现有协议的硬规则

1. 项目协议优先；与 skill 冲突以项目为准。
2. 会话不是记忆；没写进 `STATUS/MEMORY/BOARD` 等于没发生。
3. `/team` 只恢复、续接、汇报；不改代码、不跑测试、不 commit。
4. 一个任务一个下属；文件所有权重叠先拆单。
5. 角色数量、名称、agent ID 以 `sessions.json` 为准。

派活必须含六项：任务 ID 与目标、所有权范围、可执行验收标准、禁止事项、上下文入口、汇报格式。
开工三读：CHARTER → MEMORY → BOARD 中自己的任务；收工三写：STATUS / MEMORY / BOARD。

## 4. 我的诊断（请逐条挑战）

1. **多个「当前状态」真相源**：BOARD、STATUS、sessions.lastTask 都描述当前进度，没有派生关系，必然漂移。
2. **BOARD 是只增不减的账本**：历史 DONE、批次说明、决策记录、恢复记录都堆在同一文件；恢复读取成本和噪声随项目线性增长。
3. **STATUS 是流水账**：每次任务追加，恢复时读不到「现在到底怎样」；应只保留固定头 + 最近 1–3 条，历史归档。
4. **按行数限制 MEMORY 失效**：长行 Markdown 行数少、体积大；应同时限制字节/字符、单行长度，并要求每条事实带来源与最后验证日期。
5. **机械检查太弱**：协议主要靠模型自觉；检查器应校验能机械判断的东西（状态枚举、重复 ID、owner 必填、STALE 时间、文件体积、任务卡字段），把「自律」变成「失败即报错」。
6. **恢复流程缺少预算与分级**：每次 `/team` 都要求 ping 所有下属；应区分「只读摘要」「ping」「完整恢复」，默认最轻；ping 可并行（只读），写路径仍单线程。
7. **交接信息不足**：Cognition 的「actions carry implicit decisions」成立；只让下属读文件，不足以传递总设计师已排除的方案、口头决策与验证边界。派活包应增加「已定决策 / 不要重开的问题 / 失败尝试」。
8. **协作锁只有 test.lock**：没有任务级/文件级 owner 锁的登记，两个下属理论上可同时改同一文件；应在 sessions 或 locks 里显式登记当前任务与路径。
9. **角色只增不减**：加人规则清楚，但没有「合并/退休角色」与「闲置归档」规则，长期会累积僵尸会话。

## 5. 我的改进提案（请评估，不必全部保留）

### A. 文件分层

- `BOARD.md`：只保留活跃任务（TODO/DOING/REVIEW/BLOCKED），单表 + 固定列；最多约 15 张卡、目标 ≤ 10 KB。
- `BOARD.archive.md`：按月归档 DONE/取消任务，一行一条，不再在活跃板重复。
- `RECOVERY.log.md`：append-only 恢复记录，每次一行；不再写进 BOARD。
- `DECISIONS.md` 或沿用 `docs/decisions/`：长期决策离开 BOARD。
- 删除「当前冲刺」「进行中/待验收/阻塞/已完成」这些与主表重复的分区；状态视图由检查脚本输出，不手工维护。

### B. STATUS 固定头

```md
# <role> 状态
- 更新时间: 2026-12-02 14:00
- 状态: IDLE | WORKING | BLOCKED | REVIEW
- 当前任务: T-xxx / 无
- 本次产出: 1–3 条（只写最近一个任务）
- 验证: 命令 + 结果
- 阻塞 / 需要决策: ...
- 下一步: ...
## 最近完成（最多 3 条）
## 历史 → STATUS.archive.md
```

恢复只读固定头；需要细节再读 report/证据。

### C. MEMORY 条目协议

- 文件上限：≤ 200 行且 ≤ 16 KB；单行 ≤ 500 字符（超出警告）。
- 每条事实：`[YYYY-MM-DD][来源: path / 测试 / ADR] 结论`；section 标「最后复核」。
- 失效/推翻：保留旧条目并标 `superseded by ...`，不静默删除；归档进 `MEMORY.archive.md`。

### D. sessions v2

```json
{
  "version": 2,
  "updatedAt": "2026-12-02",
  "roles": {
    "platform": {
      "agent": "team/platform",
      "sessionId": "ses_...",
      "state": "active|idle|blocked|lost|retired",
      "currentTask": "T-076",
      "lastSeen": "2026-12-02T14:00:00+08:00",
      "lastReport": "2026-12-02T13:40:00+08:00"
    }
  }
}
```

旧格式由检查器兼容并给出迁移提示。

### E. 检查器升级（零依赖 Node）

校验：
- 状态枚举；任务 ID 唯一（活跃板内）；每张卡必须有 ID/目标/Owner/状态/验收标准。
- DOING 必须有 Owner；REVIEW 必须有验证证据；BLOCKED 必须写原因与解除条件。
- BOARD/STATUS/MEMORY 体积与单行长度阈值；STATUS 更新时间超过 N 天告警；MEMORY 最后复核超过 N 天告警。
- `sessions.json` 的 currentTask 与 BOARD 中该 owner 的任务一致；同一任务不能有多个 owner；同一路径不能有两张活跃卡。
- 默认输出简短摘要；`--json` 机器可读；`--strict` 用于 CI/收工门禁。

### F. `/team` 子命令

- `/team` 或 `/team status`：只读摘要，不 ping、不改文件。
- `/team ping`：并行 ping 所有下属，只确认在线与当前任务，不派活。
- `/team recover`：完整恢复（读 BOARD/STATUS 头、续接、必要时新建会话、写回 sessions 与 recovery log）。
- `/team dispatch <任务>`：按派活模板生成任务卡并派活。
- `/team close <任务>`：收工检查（证据、STATUS/MEMORY 写回、BOARD 状态、归档），验收后更新。
- 所有子命令默认不 commit、不改业务代码。

### G. 恢复预算

- 默认只读：BOARD 活跃区 + 各 STATUS 固定头 + sessions 摘要；不读全量 MEMORY、不读 archive。
- ping 并行，单次超时；失败一次即标 `SESSION-LOST`，不重试旧 sessionID。
- 汇报固定格式：在线/失联、活跃任务、阻塞、风险、需要用户决策的事项。
- 恢复记录只 append 到 `RECOVERY.log.md`。

## 6. 请回答

1. 上述诊断中，哪些是真实根因，哪些只是症状或过度归纳？
2. 提案中哪些是过度设计？如果只能做 3 件事，你选哪 3 件？请按收益/成本排序。
3. BOARD 拆分方案是否合理？你更推荐「活跃板 + 月归档」还是「单文件 + 生成视图」？为什么？
4. 在 OpenCode 的约束下（subagent 上下文独立、父会话会被压缩、子会话后台运行、sessionID 可续接），恢复流程应如何设计才最可靠？并行 ping 有风险吗？
5. 如何避免「协议规则膨胀」——现在 skill 已经 6 KB，再加子命令/检查器会不会让模型更难遵守？哪些规则应交给脚本，哪些必须留在自然语言？
6. 请指出至少 3 个我遗漏的失败模式，并给出可机械检测的信号。
7. 给出一版你认为最合适的 `docs/team/` 文件结构和各文件的职责边界（简洁）。
8. 最后给一个「最小可行迁移」步骤：如何在不丢失现有 110 个任务历史的前提下，从当前状态迁移到新结构。

请用中文输出，结构清晰，直接给判断和理由。不要重复我的原文；不要泛泛而谈「加强沟通」。
