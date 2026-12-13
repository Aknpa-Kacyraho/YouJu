# 团队恢复指南

> 适用于：OpenCode 关闭、重启、换窗口、会话被压缩、sessionID 失效。

## 先选命令

| 命令 | 用途 | 是否 ping |
|---|---|---|
| `/team` | 日常状态检查：读权威状态、跑检查器、汇报 | 否 |
| `/team-check` | 提交/收工前的轻量结构检查 | 否 |
| `/team-recover` | 完整恢复：续接、确认失联、写回 sessionID | 是（只读） |

大多数情况下先用 `/team`。只有需要继续执行中的任务，或父会话上下文丢失时，才用 `/team-recover`。

## 恢复后会发生什么

1. 总设计师读 `BOARD.md` 活跃区 → 知道有哪些任务。
2. 读 `sessions.json` → 拿到下属 sessionID。
3. 读各 `STATUS.md` 固定头 → 知道最近汇报。
4. 跑 `team-check.mjs` → 发现结构/状态冲突。
5. `/team-recover` 才 ping `DOING` / `BLOCKED` / 必要 `REVIEW` 的 owner；失败先标 `UNRESPONSIVE`，二次确认才重建。
6. 只有失联/替换/冲突/人工修复写 `RECOVERY.log.md`。

## 三种情况

### A. 原总设计师会话还在

直接打开它，发 `/team` 或「继续」。上下文可能已被压缩，但 `BOARD.md` 是权威，不靠「我记得」。

### B. 开了新会话

新会话是空白总设计师。发 `/team`，它会按流程恢复。不要手动重述历史——让它读文件，避免版本不一致。

### C. 下属 sessionID 失效

`/team-recover` 会发现续接失败，先二次确认；仍失败才用同一个 agent 新建会话，让它先读三件套，并把新 sessionID 写回 `sessions.json`，同时在 `RECOVERY.log.md` 记一行。

## 什么会丢

- **正在跑的任务会被中断**。重启后让下属先读 `STATUS.md` 对账，不要假设它记得中断前的最后一步。
- **未写回文件的结论会丢**。这就是收工必写报告的原因。
- **会话内的临时授权会清空**。长期权限应写在 agent 配置里。

## 不要做

- 不要删除 `docs/team/`；删了等于把团队记忆清零。
- 不要手动改 `sessions.json` 里的 sessionID，除非你确认那是新会话的 ID。
- 不要把 `docs/team/` 当成普通文档随手重构；它是有状态的协作数据。
- 不要为了“整齐”把 DONE 任务留在活跃板。

## 验证恢复成功

- `team-check.mjs` 无 ERROR。
- 每个活跃任务的 Owner 都能对上。
- 各 `STATUS.md` 的当前任务与 BOARD 一致。
- `sessions.json` 的 sessionID 与当前会话对得上。
- 没有任务卡在 `DOING` 但没有 Owner。
