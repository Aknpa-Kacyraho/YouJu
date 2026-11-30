# P2-A 房间 → 游戏生命周期决策

> 状态：**已确认（2026-11-23）；2026-11-27 增补同房间 rematch（第 9 节）**
> 决策人：项目负责人
> 关联：`ARCHITECTURE.md`、`PROJECT_PLAN.md`

## 1. 已确认生命周期

```text
LOBBY ──start──► IN_GAME ──game finished──► FINISHED ──close──► CLOSED
   │                                            │
   └────close──────────────────────────────────► CLOSED
                                                │
                                                └──host rematch──► IN_GAME（新 Game）
```

- `RoomStatus`：`LOBBY | IN_GAME | FINISHED | CLOSED`。
- `LOBBY`：可加入/离开/聊天/房主关闭/房主开局。
- `IN_GAME`：禁止加入/离开/再次开局；保留房间聊天；房主不能关闭。
- `FINISHED`：默认只读；禁止加入/离开/start/聊天/修改游戏状态；保留房间聊天历史；房主可以关闭，或通过 rematch 开新局（2026-11-27 增补，见第 9 节）。
- `CLOSED`：只读；P1 行为保持。
- P2-A 不支持同房间重新开局；2026-11-27 增补 rematch，见第 9 节。
- 不实现放弃对局、管理员强制终止、异常结束；不提前添加未经确认的复杂机制。

## 2. 聊天

- `IN_GAME` 期间保留房间聊天。
- 继续执行 P1 的成员权限、纯文本、≤500 字、5 条/10 秒、软删除 + 审计、SSE 通知。
- 房间聊天与游戏内聊天完全独立；P2-A 不实现游戏内聊天。
- `FINISHED` / `CLOSED` 不允许发送新消息；成员可读历史。

## 3. 开局事务

`POST /api/rooms/:code/start`：

1. 从 Session 取 userId，校验房主；不信任客户端 hostId。
2. 读取 Room + RoomMember + GameDefinition。
3. 校验 Room 状态为 `LOBBY`。
4. 校验人数在 `meta.players.min/max` 之间。
5. 通过 `configSchema` 校验配置。
6. 以 RoomMember 当前顺序生成固定参与者/座位快照。
7. 单事务：
   - 创建 `Game`（初始 state、schemaVersion、revision=0、seed）；
   - 创建 `GamePlayer` 快照；
   - 条件更新 Room：`gameId`、`gameType`、`status=IN_GAME`、`version+1`；
   - 事务内任何一步失败全部回滚。
8. 提交后广播 Room SSE。
9. 重复 start 请求：
   - 若 Room 已是 `IN_GAME` 且 gameId 存在：返回已有 gameId（幂等，不创建新局）；
   - 若 `FINISHED/CLOSED`：409，不重新开始。
10. 并发 start：SQLite 写事务 + Room 条件更新 + `gameId` 唯一约束；只有一个成功。

## 4. 游戏结束

- 引擎 Action 产生 `outcome` 时，单事务：
  - `Game.status=FINISHED`、finishedAt、outcome；
  - Room `status=FINISHED`、version+1；
  - 写 GameAction 记录。
- 事务提交后广播 Room SSE `room.updated` 与 Game SSE `game.updated`。
- `FINISHED` 后拒绝 Action；只允许视图读取。
- 房主关闭：`FINISHED → CLOSED`。
- 不在 P2-A 实现放弃/强制终止。

## 5. 参与者与投影

- `GamePlayer` 是开局时的固定快照；RoomMember 后续变化不影响对局。
- Action actor 必须来自 Session + GamePlayer 校验；客户端 action payload 不包含可信身份。
- `project(state, {userId, seat})` 按玩家返回视图；禁止完整 state/他人秘密。
- Action 成功写 `GameAction`：
  - `(gameId, actionId)` 唯一，幂等；
  - `(gameId, seq)` 唯一，保留行动顺序；
  - 不记录完整 HTTP 请求。
- `revision` 每次成功动作 +1；用于 SSE 通知与客户端去重。

## 6. 架构约束

- Room 生命周期与 Game 生命周期分离；Room 只保存 gameId/状态，Game 状态由引擎管理。
- 所有开局/动作/结束由服务器事务控制。
- 游戏模块只提供纯 `GameDefinition`，不访问数据库/HTTP/时间/随机。
- 客户端不能传入可信的 userId/seat/role/hostId。
- 不向客户端暴露完整 state 或其他玩家的隐藏信息。
- P1 现有行为保持：LOBBY 的加入/离开/聊天/关闭、房间码、SSE、聊天限流不变。

## 7. 实现顺序

1. Schema：RoomStatus 扩展、Game/GamePlayer/GameAction、Room.gameId/gameType。
2. Room service：IN_GAME/FINISHED 下的加入/离开/关闭/聊天规则。
3. Game engine：创建、加载、Action 流水线、投影、结束事务。
4. API：start、game view、game action、game SSE（如 P2-A 需要）。
5. 测试：开局并发/幂等、参与者快照、Action 幂等、投影泄漏、关闭/FINISHED 限制。
6. 独立数据库 HTTP 验收。
7. 验收报告，等待审查；不进入 P2-B。

## 8. 实施结果（2026-11-23）

- Schema 迁移 `20261123131755_p2a_engine`：`RoomStatus` 增加 `IN_GAME/FINISHED`；`Room.gameType/gameId`；`Game/GamePlayer/GameAction`。
- 已实现 API：
  - `POST /api/rooms/:code/start`
  - `GET /api/games/:gameId`
  - `POST /api/games/:gameId/actions`
  - `GET /api/games/:gameId/stream`
- 开局事务、重复 start 幂等、并发 start 保护、参与者/座位快照、Action 幂等/保序/revision 并发、Game/Room 同事务结束、玩家投影与 SSE 均已验证。
- 测试：Vitest 63/63；独立 HTTP 验收 64/64；`npm run verify` 通过。
- 报告：`docs/verification/p2a-acceptance.md`。
- 未实现且不在 P2-A 范围：放弃对局、管理员强制终止、异常结束、同房间重开（2026-11-27 增补，见第 9 节）、游戏内聊天、长期游戏 `GameDay/Submission/GameSnapshot`。

## 9. 2026-11-27 增补：同房间 rematch（已批准）

### 9.1 决策

- 用户批准 **方案 A：同房间再来一局**，采用独立 `POST /api/rooms/:code/rematch`。
- `FINISHED` 仍禁止 join/leave/start/聊天；**只有房主 rematch** 是允许的写操作。
- 复用当前 RoomMember 成员与座位，创建新 Game；Room 回到 `IN_GAME`；旧 Game 保留为 `FINISHED`。
- **不新增 schema migration**；基础 rematch 不需要新表/字段。

### 9.2 服务端契约

`POST /api/rooms/:code/rematch`：

1. `requireUser` + `assertSameOrigin` + 房间/用户 rate limit。
2. 读取 Room（含成员）与当前 `Room.gameId` 对应 Game。
3. 校验：
   - 当前用户是房主；
   - Room 状态必须 `FINISHED`；
   - 当前 Game 必须 `FINISHED`，且 `mode=QUICK`；
   - 当前成员数在该游戏 `meta.players.min/max` 内；
   - gameType/config 复用上一局，不信任客户端随意换游戏。
4. 单事务：
   - 创建新 `Game`（新 seed、`revision=0`、`ACTIVE`、初始 state）；
   - 以当前 RoomMember 快照创建新 `GamePlayer`（复用座位）；
   - 条件更新 Room：
     `where { id, status=FINISHED, gameId=oldGameId, version=oldVersion }`
     `data { status=IN_GAME, gameId=newGameId, gameType, version+1 }`；
   - 任一步失败整体回滚，不留孤儿 Game/GamePlayer。
5. 提交后广播 `room.updated`（IN_GAME、version、新 gameId）。
6. 旧 Game 不删除；房间只指向新 Game；旧局 URL 仍可访问。
7. 并发/双击：条件更新保证只有一个成功；第二个请求见 `IN_GAME` 返回 409（客户端刷新，不自动重放）。响应丢失时刷新房间会看到 `IN_GAME` + 新 gameId。
8. 非房主 403；LOBBY/IN_GAME/CLOSED 409；上一局未结束 409；成员数不足/超限 422；数据异常 409/422。

### 9.3 权限 / 日志 / 测试

- 复用 `requireUser`、房主校验、同源、限流；不改认证语义。P4-2 权限矩阵需补充“FINISHED 房主 rematch”分支并重新验收。
- 新 handler 接入现有 `withApiLogging` / `http_request` / requestId；不记录 state、payload、聊天或敏感信息。
- 测试至少覆盖：房主成功、非房主 403、状态 409、上一局未结束 409、人数 422、并发两次仅一个成功、事务回滚无孤儿、旧 Game 保持 FINISHED、Room 指向新 Game、SSE、UI 双击/pending/409 刷新。
- 旧对局页不会自动跳新局；用户可回房间或刷新，后续可加提示（不在基础 rematch）。

### 9.4 不在范围

- 不实现 LOBBY + ready、换游戏、换成员、旧局历史列表、persistent 游戏 rematch。
- 不改 schema/migration；不改游戏规则/引擎核心；不改 P1 聊天/房间码行为。
- 部署/VPS/生产 migration/commit 仍需单独授权。
