# P2-A 游戏引擎基础设施验收报告

> 日期：2026-11-23
> 范围：房间 → 游戏生命周期、游戏契约、持久化引擎、Action、投影、SSE、测试与独立 HTTP 验收
> 状态：**P2-A 已通过审查（2026-11-24）**；P2-B 后续已完成。本报告记录 P2-A 验收结果。

---

## 1. 范围与结论

P2-A 只建立引擎基础设施，并用一个**内部测试桩**（`engine-fixture`）验证引擎；它不是产品游戏，也没有对局 UI。测试桩仅在 `ENABLE_ENGINE_FIXTURE=true` 时注册。

已实现：

- 游戏契约、注册表、确定性 RNG。
- `Game / GamePlayer / GameAction` 持久化与迁移。
- 房间 `IN_GAME / FINISHED` 状态与完整生命周期。
- 事务开局、参与者快照、幂等与并发保护。
- Action 身份校验、幂等、保序、revision 乐观并发。
- 按玩家投影；不向客户端返回完整 state。
- Game SSE 版本通知；Room SSE 开局/结束通知。
- 房间聊天在 `IN_GAME` 保留；`FINISHED` 只读。

未实现（不在 P2-A 范围）：

- 放弃对局、管理员强制终止、异常结束。
- 同房间重新开局。
- 游戏内聊天。
- 长期游戏 `GameDay / Submission / GameSnapshot`。
- 对局页 UI 与产品示例游戏。
- 截止时间调度器（`onDeadline` 契约存在，但 P2-A 不启动定时任务）。

---

## 2. 状态机

```text
LOBBY ──start──► IN_GAME ──game finished──► FINISHED ──close──► CLOSED
   │
   └────close──────────────────────────────────────────────────► CLOSED
```

| 状态 | 加入 | 离开 | 房间聊天 | 开局 | 关闭 |
| --- | --- | --- | --- | --- | --- |
| `LOBBY` | 允许 | 允许 | 允许 | 允许 | 房主允许 |
| `IN_GAME` | 拒绝 | 拒绝 | 允许 | 拒绝 | 拒绝 |
| `FINISHED` | 拒绝 | 拒绝 | 拒绝 | 拒绝 | 房主允许 |
| `CLOSED` | 拒绝 | P1 行为保留 | 拒绝 | 拒绝 | 幂等 |

- 开局：仅房主；人数必须满足游戏 `meta.players.min/max`；配置通过 `configSchema`。
- `FINISHED` 只读；不自动回 `LOBBY`；新局需要新房间。
- 房主转移只在 `LOBBY` 发生；`IN_GAME / FINISHED` 不允许离开。

---

## 3. Schema 与迁移

迁移：`prisma/migrations/20261123131755_p2a_engine`

| 模型 | 变更 |
| --- | --- |
| `RoomStatus` | 增加 `IN_GAME`、`FINISHED` |
| `Room` | 增加 `gameType`、`gameId`（唯一）、`game` 关系 |
| `Game` | `gameType/mode/status/state/schemaVersion/revision/seed/config/phase/deadlineAt/outcome/createdById/finishedAt` |
| `GamePlayer` | 开局快照：`gameId/userId/seat/displayName/isAnonymous/joinedAt` |
| `GameAction` | `actionId/seq/actorId/type/payload/revisionAfter` |

约束：

- `(gameId, userId)`、`(gameId, seat)` 唯一。
- `(gameId, actionId)` 唯一，支持幂等。
- `(gameId, seq)` 唯一，保留行动顺序。
- `Room.gameId` 唯一；一个房间最多一个对局。
- 未修改历史迁移。

---

## 4. API

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `POST` | `/api/rooms/:code/start` | 房主 | `LOBBY → IN_GAME`；事务创建 Game 与玩家快照；重复请求幂等 |
| `GET` | `/api/games/:gameId` | 对局玩家 | 返回该玩家投影；不返回完整 state |
| `POST` | `/api/games/:gameId/actions` | 对局玩家 | Action；`(gameId, actionId)` 幂等；revision 并发保护 |
| `GET` | `/api/games/:gameId/stream` | 对局玩家 | 仅发 `ready` / `game.updated` / 心跳 |

约束：

- 所有 mutation 校验 Origin 与 JSON body；请求体上限 64 KB。
- `actorId`、`seat`、`hostId` 一律来自 Session 与数据库，不信任客户端。
- 未知游戏 404；配置非法 400；人数不满足 422；状态冲突 409。
- 所有响应 `Cache-Control: no-store`。
- 限流：开局 10/分钟、视图 120/分钟、Action 30/10 秒；SSE 每用户每局 2 连接、每局 100、全局 500。

---

## 5. 关键实现

### 5.1 开局事务

`src/platform/engine/start-game.ts`：

1. 读取房间并校验房主、状态、人数。
2. 已 `IN_GAME` 且有 `gameId`：直接返回已有对局（幂等）。
3. 在事务内重新读取房间，按 `seat ASC` 生成玩家快照。
4. 调用纯函数 `definition.create` 生成初始 state。
5. 创建 `Game` 与 `GamePlayer`。
6. 条件更新房间：`status=LOBBY AND gameId IS NULL AND version=?`。
7. 任一步失败回滚；提交后广播 `room.updated`。
8. `gameId` 唯一约束 + 条件更新 + 有限重试处理并发开局。

### 5.2 Action

`src/platform/engine/game-action.ts`：

- 从 Session 得到 `actorId`，用 `GamePlayer` 解析 seat。
- 先查 `(gameId, actionId)`：同 actor/type 返回幂等结果；不同 actor/type 409。
- 仅在事务内更新 `Game.state`、`revision`、`status`、`phase`。
- `revision=? AND status=ACTIVE` 条件更新；失败 409。
- `GameAction` 与状态更新同事务；提交后才发 SSE。
- 产生 `outcome` 或 runtime finished 时：
  - Game 置 `FINISHED`；
  - Room 置 `FINISHED`、`version+1`；
  - 广播 Game/Room SSE。

### 5.3 投影

`src/platform/engine/game-view.ts`：

- 只允许 `GamePlayer` 读取。
- 解析 state 后调用 `project(state, { kind: "player", userId, seat })`。
- 返回值再次通过 `assertJsonSerializable`。
- 响应只包含：对局元数据、玩家公开快照（seat/displayName/isAnonymous）、该玩家 `view`、outcome。
- **不包含** `Game.state`、其他玩家 secret、userId、内部日志。

---

## 6. SSE

### 6.1 Room

- 开局成功后：`room.updated`，`status=IN_GAME`，`version` 递增。
- 对局结束：`room.updated`，`status=FINISHED`，`version` 递增。
- 关闭：沿用 P1 `room.closed`。
- 只发信号，不发送 state、成员秘密或消息正文。

### 6.2 Game

端点：`GET /api/games/:gameId/stream`

- 建立前校验 Session + `GamePlayer`；非玩家 403。
- `ready`：`{ gameId, status, revision, finished }`。
- `game.updated`：`{ gameId, revision, status }`。
- 已结束对局发送一次 `game.updated(FINISHED)` 后关闭。
- 15 秒心跳；`request.signal` + `cancel()` 清理订阅。
- 不发送投影、state、Action payload。

---

## 7. 测试结果

### 7.1 Vitest

```text
Test Files  15 passed (15)
Tests       65 passed (65)
```

新增覆盖：

- 契约、注册表、RNG（P2-A 前置）。
- 房间 → 游戏开局：房主限制、人数、配置、幂等、并发。
- 玩家快照不随后续改名变化。
- `IN_GAME` 下加入/离开/关闭拒绝，聊天允许。
- Action：错误回合、非法 payload、幂等、actionId 复用冲突、服务端身份。
- 结束事务：Game/Room `FINISHED`、outcome、结束后拒绝 Action。
- `FINISHED` 下加入/离开/聊天拒绝，房主关闭允许。
- 投影泄漏：不返回 state、不返回其他玩家 secret。
- 并发 Action 只产生一条记录。
- 游客升级：房间房主/成员、聊天、Game 创建者、GamePlayer、GameAction 外键迁移；唯一冲突时整体回滚并保留匿名用户。
- HTTP 路由：开始、视图、Action、SSE、伪造 actorId 被忽略。

### 7.2 独立 HTTP 验收

脚本：`scripts/p2a-acceptance.mjs`

环境：

```text
独立数据库 data/acceptance-p2a.db
ENABLE_ENGINE_FIXTURE=true
APP_URL=http://localhost:3100
next start -p 3100
```

结果：

```text
[p2a-acceptance] 64/64 checks passed
```

覆盖：

- 游客创建房间、加入、重复加入。
- 非房主开局、未知游戏、非法配置。
- Room SSE 开局通知。
- 开局幂等、并发开局同一 gameId、数据库仅一条 Game。
- 玩家快照、房间 IN_GAME、加入/离开/关闭拒绝、聊天允许。
- 非玩家视图/SSE 403。
- 投影隐藏 state 与其他玩家 secret。
- 伪造 actorId 被忽略。
- Action 错误回合、非法 payload、幂等、actionId 复用冲突。
- 结束、outcome、Room FINISHED、结束后所有写操作拒绝。
- FINISHED 房主关闭、CLOSED 后拒绝重开、对局视图仍可读。
- Game SSE ready、revision 通知。
- 并发开局。

### 7.3 构建与完整验证

```text
npm run verify
```

包含：

- `eslint .`
- `tsc --noEmit`
- `vitest run`：65/65
- `next build`：成功

---

## 8. 已知限制与风险

1. `engine-fixture` 是内部测试桩，不是产品游戏；默认不注册。P2-B 才会提供真实示例游戏与对局 UI。
2. 契约中的 `events` 目前不持久化；P2-A 只持久化 state 与 GameAction。若后续需要事件回放/审计，再设计事件表。
3. `onDeadline` 契约存在，但 P2-A 未实现定时调度器；`deadlineAt` 只写入数据库供后续阶段使用。
4. 请求体大小依赖 `Content-Length` 头；未对 chunked 请求做流式截断。反向代理层仍需配置请求体上限。
5. SSE、限流器、Hub 均为进程内单实例状态；与 P1 约束一致。
6. 房间 UI 已支持新状态显示与禁用逻辑，但没有“开始游戏/进入对局”按钮；P2-B 接入。
7. 未实现放弃对局、管理员强制终止、异常结束、同房间重开。
8. SQLite 并发依靠写锁、条件更新与唯一约束；高并发下仍可能返回 409/重试，需要客户端提示刷新。
9. 验收数据库与测试数据库为临时文件，验收后已删除；开发数据库 `data/youju.db` 仅应用 P2-A 迁移（结构变更，未写入验收游戏数据），生产环境未部署。

---

## 9. 复现

```powershell
# 单元/集成测试
npm.cmd run test

# 完整验证
npm.cmd run verify

# 独立 HTTP 验收
$env:DATABASE_URL='file:./data/acceptance-p2a.db'
npx.cmd prisma migrate deploy
$env:ENABLE_ENGINE_FIXTURE='true'
$env:APP_URL='http://localhost:3100'
npx.cmd next start -p 3100

# 另一个终端
$env:P2A_BASE_URL='http://localhost:3100'
$env:P2A_DB_PATH='data/acceptance-p2a.db'
node scripts/p2a-acceptance.mjs
```

---

## 10. 审查结论请求

请确认：

1. P2-A 的房间生命周期、开局/结束事务与聊天行为是否符合预期。
2. 是否接受当前 API 路径与响应结构。
3. 是否允许进入 P2-B：只用 `demo-quick` 极小示例游戏验证引擎与对局 UI。
4. 是否需要先补 `events` 持久化或 `onDeadline` 调度，还是留到长期游戏阶段。

在确认前不进入 P2-B，不实现密令/群岛玩法，不 push。
