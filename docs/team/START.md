# 团队恢复指南

> 适用于：OpenCode 关闭、重启、换窗口、会话被压缩、sessionID 失效。

## 一句话恢复

在 `D:\Game\Webgames` 打开**总设计师会话**（或新建一个普通会话），输入：

```text
/team
```

不要在 `team/platform`、`team/rules`、`team/ui` 的子会话里输入——它们没有调度权限。

`/team` 由全局 skill `team-orchestrator` 驱动；本项目只保留 `docs/team/` 差异（协议、角色、所有权、验收命令）。

如果 `/team` 不可用，直接粘贴这段：

```text
读 docs/team/BOARD.md、docs/team/sessions.json、docs/team/ARCHITECT.md，恢复总设计师状态；再读 platform/rules/ui 的 STATUS.md，逐个续接下属并汇报团队状态。
```

## 恢复后会发生什么

1. 总设计师读 `BOARD.md` → 知道有哪些未完成任务
2. 读 `sessions.json` → 拿到三个下属的 sessionID
3. 逐个用 sessionID 续接，让下属读自己的 `STATUS.md` 回一句
4. 续接失败的标 `SESSION-LOST`，用对应 agent 新建会话，让它先读三件套
5. 更新 `sessions.json` 和 `BOARD.md`，向你汇报

## 三种情况

### A. 原总设计师会话还在

直接在会话列表打开它，发 `/team` 或“继续”。
上下文可能已被压缩，但 `BOARD.md` 是权威，不靠“我记得”。

### B. 开了新会话

新会话是空白总设计师。发 `/team`，它会按上面的流程恢复。
**不要手动重述历史**——让它读文件，避免你复述的版本和磁盘不一致。

### C. 下属 sessionID 失效

会话被删、数据库重置、换机器时会发生。
总设计师会发现续接失败，然后用同一个 agent 新建会话：

- `team/platform`
- `team/rules`
- `team/ui`

首条消息让它们读 `PROTOCOL → CHARTER → MEMORY → BOARD → STATUS`。
文件记忆保证它们能接上，不会从零开始。

## 什么会丢

- **正在跑的任务会被中断**。重启后让下属先读 `STATUS.md` 对账，不要假设它记得中断前的最后一步。
- **未写回文件的结论会丢**。这就是“收工三写”存在的原因。
- **会话内的临时授权会清空**（如果有）。我们的权限写在 agent 配置里，不受影响。

## 不要做

- 不要删除 `docs/team/`；删了等于把团队记忆清零。
- 不要手动改 `sessions.json` 里的 sessionID，除非你确认那是新会话的 ID。
- 不要用 `prisma migrate reset` 之类“重置”来恢复团队——团队和数据库无关。
- 不要把 `docs/team/` 当成普通文档随手重构；它是有状态的协作数据。

## 验证恢复成功的标准

- 三个下属都能回“在线，当前任务 X”
- `BOARD.md` 的未完成任务与你知道的一致
- `sessions.json` 的 sessionID 与当前会话对得上
- 没有任务卡在 `DOING` 但没有 owner
