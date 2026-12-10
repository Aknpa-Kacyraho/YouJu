# ADR：快速对局退出、结束与自动清理

- 日期：2026-12-06
- 状态：已实现
- 关联：`src/platform/engine/game-abandon.ts`、`src/platform/engine/game-cleanup.ts`、`src/app/api/games/[gameId]/forfeit/route.ts`

## 背景

旧行为在 `Room.status = IN_GAME` 时禁止离开和关闭房间；玩家直接关页面不会移除成员，也没有在线检测或清理任务。结果是：

- 对局永远停在 `ACTIVE`；
- 房间永远停在 `IN_GAME`；
- “我的对局”永久显示进行中；
- 另一方无法结束对局。

## 决策

### 1. 不新增 `Game.status = ABANDONED`

继续使用 `ACTIVE / FINISHED`。结束原因写入 `outcome`：

```json
{
  "winnerSeats": [],
  "reason": "所有玩家已离开，对局自动结束",
  "summary": { "endReason": "ALL_DISCONNECTED", "result": "CANCELLED" },
  "endReason": "ALL_DISCONNECTED",
  "result": "CANCELLED"
}
```

`result` 取值：

- `COMPLETED`：正常结算（旧对局可能没有该字段）；
- `FORFEIT`：认输/离线判负；
- `CANCELLED`：取消，不计胜负。

原因取值：

- `NORMAL`
- `PLAYER_FORFEIT`
- `HOST_ABANDONED`
- `ALL_DISCONNECTED`
- `INACTIVITY_TIMEOUT`
- `PLAYER_LEFT`
- `INSUFFICIENT_PLAYERS`

### 2. Game 与 Room 在同一事务结束

`endGame()` 条件更新 `Game.status: ACTIVE -> FINISHED`，同时：

- `CANCELLED`：Room 进入 `CLOSED`，写 `closedAt`；
- `FORFEIT`：Room 进入 `FINISHED`，允许再来一局；
- 写入 `finishedAt`，清空 `deadlineAt`；
- 事务提交后再发 SSE，SSE 失败不回滚数据库终态。

`Game.status` 是“我的对局”的筛选依据，因此不能只改 Room。

### 3. 退出政策

`GameMeta.departurePolicy`：

- `cancel`（默认）：合作局、多人局取消；
- `forfeit-opponent`：仅 2p 竞技局；对手获胜。

当前《猫鼠》《落槌》设置 `forfeit-opponent`（仅 2p 时生效）；《共谋》取消。网络断线先进入宽限期，不直接判负。

### 4. 自动清理

- 单实例 `setInterval` 每 60 秒扫描，启动由 `src/instrumentation.ts` 触发。
- 内部 `/api/health` 也会以 60 秒节流触发一次扫描，避免 standalone 定时器不可靠；健康检查只触发后台任务，不等待清理结果。
- 启动后 2 分钟为恢复宽限期，避免进程重启误杀正在重连的对局。
- 全员离线 90 秒：`ALL_DISCONNECTED` 取消。90 秒足够覆盖刷新和短暂断网，
  同时避免“人都走了，对局还挂着”持续数分钟；结束前会再检查一次在线连接，
  防止扫描期间刚好有人重连。
- 单个玩家离线 5 分钟：2p 竞技判对手胜，其余取消。
- 60 分钟无任何行动：`INACTIVITY_TIMEOUT` 取消。
- 在线判断使用进程内 `gameHub` 的 SSE 连接计数；不把 SSE 当成绝对可靠，先用宽限期兜底。
- 不引入 Redis、队列或新表。

### 5. 赛后房间

- Game 结束不等于 Room 关闭：正常结束/认输后 Room 进入 `FINISHED`，保留成员和聊天。
- `FINISHED` 房间允许发消息、离开、房主再来一局或关闭；禁止新成员加入、禁止直接开局。
- 最后一名成员离开后 Room 自动 `CLOSED`，避免留下永久房间。
- `FINISHED` 房间 30 天无聊天活动后由每日任务转为 `CLOSED`；空 `CLOSED` 房间的物理删除只由 `npm.cmd run rooms:retention -- --apply` 执行，需要单独授权。
- 房主可在 `LOBBY` / `FINISHED` 移出成员；`IN_GAME` 不允许踢人，必须走游戏内认输/取消，避免 GamePlayer 与对局状态失配。

## 已知限制

- 在线状态在进程重启后丢失；当前用启动宽限期 + 数据库活动时间保守恢复。
- 3–6 人局暂时没有“离线玩家跳过/托管”，一人退出会取消整局。
- 旧对局没有 `result/endReason`，前端按旧字段兼容。
- 自动清理是进程内定时器；多实例部署前必须重新设计互斥。

## 验证

- `tests/integration/game-lifecycle.test.ts`
  - 2p 竞技认输：Game FINISHED、对手 WIN、Room FINISHED；
  - 2p 合作放弃：CANCELLED、Room CLOSED；
  - 全员断线结束幂等；全员离线宽限为 90 秒；
  - 归档游戏不出现在 `/api/games`；
  - 2p《落槌》可开局并完成一轮暗标；
  - `tests/integration/rooms.test.ts`：FINISHED 可赛后聊天/离开，最后一人离开关闭房间，房主可在非对局中移出成员。
