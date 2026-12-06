# 游局游戏体验复盘（Round 2：落地问题）

- 日期：2026-12-06
- 评审者：ChatGPT 网页版（同一对话）
- 对话：https://chatgpt.com/c/6b152fc7-ab44-83e9-b4f8-6f05a5dd8d27

## 1. 不新建第五款游戏

《压价》与《落槌》重叠，不单独做新游戏。

推荐：

- 保留 `auction` 游戏 ID；
- 给《落槌》增加 `duel`（2 人）模式；
- 双人模式先关闭私有合约/私有情报，保留暗标、揭晓、资金/筹码消耗；
- 只抽取《落槌》内部重复的纯逻辑（bidding / settlement / scoring），不做通用竞价框架；
- 等双人模式出现独立核心机制、独立玩家群，再考虑拆成两个游戏。

2 人模式参数（待验证）：

| 项目 | 双人 | 多人 |
|---|---|---|
| 人数 | 2 | 3–6 |
| 初始资金 | 10 | 100 |
| 轮数 | 5 | 5 |
| 私有情报 | 暂时关闭 | 保留 |
| 私有合约 | 暂时关闭 | 保留 |
| 暗标/揭晓 | 保留 | 保留 |

## 2. 房间生命周期：Game 必须同时结束

只改 `Room.status` 不够，因为「我的对局」读的是 `Game.status`。

推荐：

- 不新增 `Game.status = ABANDONED`；继续用 `ACTIVE / FINISHED`。
- 结束原因写入 `outcome.endReason`：
  - `NORMAL`
  - `PLAYER_FORFEIT`
  - `HOST_ABANDONED`
  - `ALL_DISCONNECTED`
  - `INACTIVITY_TIMEOUT`
  - `PLAYER_LEFT`
  - `INSUFFICIENT_PLAYERS`
- `outcome.result`：`COMPLETED / FORFEIT / CANCELLED`。
- Room 仍是 `WAITING / IN_GAME / CLOSED`；不新增 Room 的 ABANDONED。
- 统一 `finishGame()`：条件更新 `Game.status = ACTIVE -> FINISHED`，同一事务更新 Room、记录结束事件、发 SSE；SSE 失败不回滚数据库终态。
- 「我的对局」：ACTIVE 是当前对局，FINISHED 是历史；用 `outcome.endReason` 生成文案。

### 退出政策

| 类型 | 一人退出 | 结果 |
|---|---|---|
| 2 人竞技 | 对方获胜 | `FORFEIT` |
| 2 人合作 | 整局取消 | `CANCELLED` |
| 3–6 人竞技 | 满足最低人数则继续 | 按规则结算 |
| 3–6 人合作 | 默认整局取消 | `CANCELLED` |

不要因为网络断线直接判负；断线先进入重连宽限期。

## 3. 心跳：不要每 30 秒写 SQLite

推荐：

- 内存 Presence：`playerId -> { connectionCount, lastSeenAt }`。
- 客户端 60 秒一次轻量心跳，只更新内存。
- 玩家实际提交行动时，更新数据库里的 `lastActivityAt`（不需要额外写心跳）。
- 每 2–5 分钟批量 checkpoint 必要状态到 SQLite。
- SSE 连接计数辅助判断在线；不能作为唯一在线证明。
- 全员离线宽限期 5 分钟；空房间每分钟扫描。
- 进程重启后清空内存 Presence，扫描 ACTIVE/IN_GAME；最近有活动的局进入 5 分钟恢复期。
- 用 `recoveryStartedAt` 防止连续重启不断续期。
- 不引入 Redis / WebSocket 重构 / 独立 Presence 服务。
- 所有超时判断用服务端时间。

## 4. 建议拆成三个独立 PR

1. `refactor(auction): support duel mode`
2. `fix(game): unify terminal lifecycle`
3. `feat(presence): add lightweight presence and recovery`

第二个 PR 必须实际验证：「我的对局」不再显示永久 ACTIVE 的游戏。
