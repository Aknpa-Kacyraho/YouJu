# 再来一局与快速开局方案（T-058）

> 日期：2026-11-27
> 状态：**方案设计完成；本轮不实施同房间 rematch 平台部分**
> 关联：`docs/decisions/p2-room-game-lifecycle.md`、`start-game.ts`、`game-action.ts`、`rooms/service.ts`、`RoomLobby`
> 边界：本文件不改 API/状态机/schema/规则；平台改动需总设计师/用户批准后另派

## 1. 现状与证据

### 1.1 房间生命周期已冻结为“一局一房”

- `p2-room-game-lifecycle.md` 1-20 行：
  ```text
  LOBBY ──start──► IN_GAME ──game finished──► FINISHED ──close──► CLOSED
  ```
  - `FINISHED`：只读，禁止加入/离开/重新开始；房主只能关闭。
  - 文档明确：“不支持同房间重新开局；新局需要新房间。”
- `RoomStatus`：`LOBBY | IN_GAME | FINISHED | CLOSED`。

### 1.2 开局服务拒绝 FINISHED

`src/platform/engine/start-game.ts`：
- `resolveExistingStart` 35-58 行：
  - `CLOSED` → 409；
  - `FINISHED` → `ROOM_FINISHED` 409“房间已结束，不能重新开始”；
  - `IN_GAME + gameId` → 幂等返回已有 gameId；
  - `LOBBY` 之外不可开新局。
- `assertStartable` 60-71 行：只允许 `status === LOBBY`。
- 开局事务 127-210 行：
  - 创建 Game + GamePlayer（当前 RoomMember 座位快照）；
  - `room.updateMany` 条件 `status=LOBBY`、`gameId=null`、`version=当前`；
  - 更新为 `IN_GAME`、`gameType`、`gameId`、`version+1`。
- 因此 UI 无法仅靠点击“再来一局”复用房间；服务端会 409。

### 1.3 最后一局结束时房间进入 FINISHED

`src/platform/engine/game-action.ts` 161-179 行：
- 最后一手产生 outcome / runtime.finished 时：
  - Game → `FINISHED`、finishedAt、outcome；
  - Room 若仍 `IN_GAME` → `FINISHED`、version+1；
  - 事务提交后发布 `room.updated`（FINISHED）与 `game.updated`（FINISHED）。

### 1.4 FINISHED 的成员操作也受限

`src/platform/rooms/service.ts` 288-294 行：
- FINISHED 时 leave 直接 `ROOM_FINISHED` 409；
- 结合 join 拒绝 FINISHED，说明 FINISHED 是真正的只读终态；成员无法在房间内“准备下一局”。

### 1.5 UI 现状

`RoomLobby` 约 675-678 行：
- `canLeave` 仅 `LOBBY/CLOSED`；`canClose` 房主 `LOBBY/FINISHED`；无 rematch。
- FINISHED 侧栏只显示“查看对局结果 →”（约 1055-1063 行）。

### 1.6 Schema 现状

`prisma/schema.prisma` 194-286 行：
- `Room.gameId String? @unique`，`Room.game` 可选一对一；
- `Game.room Room?` 反向关系；
- Game 自身保留 state/players/actions/outcome；GamePlayer 是开局快照。
- 基础 rematch **不需要 schema 变更**：把 Room.gameId 指向新 Game 即可，旧 Game 仍在库中（旧 Game.room 变为 null）。若要在房间内保留旧局列表，才需要额外的 history 关联。

## 2. 方案对比

### 方案 A：同房间再来一局（推荐）

**体验**：FINISHED 房间的房主看到“再来一局”；点击后在原房间创建新 Game，沿用当前成员/座位，房间回到 IN_GAME；旧 Game 保留为 FINISHED。成员不换房、不重新输邀请码；非房主看到房间更新后进入新对局。

**建议 API**：新增 `POST /api/rooms/[code]/rematch`，而不是改 `/start`：
- `/start` 的语义是 LOBBY 首局，已有幂等/错误契约；扩展 FINISHED 会污染现有状态判断。
- rematch 需要额外校验“上一局已结束、同 gameType/config、FINISHED→IN_GAME”；独立端点更清晰、易测。
- 复用 `startRoomGame` 的核心开局逻辑需重构出 `createQuickGameInTransaction`，而不是复制。

**服务端流程（建议）**：
1. `requireUser` + `assertSameOrigin` + 房间 rate limit。
2. 读取 Room（含成员）、当前 `Room.gameId` 对应 Game；仅房主；Room 必须 `FINISHED`；Game 必须 `FINISHED` 且 `mode=QUICK`；当前成员数在 `meta.players.min/max`。
3. 用上一局 Game 的 `gameType/config`（不信任客户端随意换游戏；如未来支持换游戏另开参数）。
4. 单事务：
   - 创建新 Game（新 seed、revision=0、ACTIVE、状态初始化）；
   - 以当前 RoomMember 快照创建新 GamePlayer（复用 seat）；
   - 条件更新 Room：
     `where { id, status: FINISHED, gameId: oldGameId, version: oldVersion }`
     `data { status: IN_GAME, gameId: newGameId, gameType, version+1 }`；
   - 失败/并发 → 回滚，409。
5. 提交后 publish `room.updated`（IN_GAME、version；客户端刷新后拿到新 gameId）。旧 game stream 已是 FINISHED，无需复用。
6. 旧 Game 不删除；房间只指向新 Game。旧局可通过已知 game URL 访问，但房间不再自动链接旧局（除非后续加 history）。

**Schema**：基础 A **不需要迁移**。可选后续增强：`Room.lastGameId` 或 `RoomGameHistory` 以保留历史入口；不在本轮。

**幂等/双击/失败**：
- UI 点击后 disabled；服务端条件更新保证只有一次成功。
- 第二请求看到 IN_GAME → 409 `CONFLICT`（或返回当前 gameId，需明确契约）；建议 409 + 客户端刷新，避免静默重复。
- 请求成功但响应丢失：刷新房间会看到 IN_GAME + 新 gameId，不会重复创建。
- 事务内任一失败（game 创建/条件更新）整体回滚，不留孤儿 Game。
- 并发关闭房间：条件更新失败，回滚。

**边界**：
- 非房主 403；LOBBY/IN_GAME/CLOSED 409；上一局未结束 409；成员数不满足 422；成员被后台改动的数据异常 409/422。
- FINISHED 不能 leave/join，因此成员/座位在正常路径稳定；rematch 使用当前成员快照。
- Persistent 游戏不适用此流程；仅 QUICK。
- 旧 gameId/旧页面：新局创建后旧对局页仍 FINISHED；旧页面用户需回房间或刷新；若要提示“房主已开新局”，可在后续 game/room SSE 增加导航提示（不在本轮）。
- 多标签：一个标签请求成功，其他标签收到 room.updated 后刷新；未收到事件时 409/刷新兜底。

**测试清单**：
- 房主 FINISHED rematch：200、新 gameId、Room IN_GAME、version+1、GamePlayer 座位与成员一致；
- 非房主 403；LOBBY/IN_GAME/CLOSED 409；
- 上一局未结束 409；GamePlayer 数量不足/超限 422；
- 并发两次 rematch：仅一个 Game 创建，另一个 409/当前态；
- 事务回滚：Room 条件更新失败不留 Game/GamePlayer；
- 旧 Game 仍 FINISHED；Room 只指向新 Game；
- SSE room.updated；客户端刷新/重连后显示新 gameId；
- UI pending 只发一次请求；失败 alert；不自动重放。

**工作量**：平台/规则协作中等（M，约 0.5–1 工程师日 + 测试/验收）；UI rematch 按钮与错误/刷新约 0.25 日。**需要平台批准**。

### 方案 B：新房间复用（UI-only 兜底）

- FINISHED 房间显示“再开一间”（或回大厅预填同名/同人数）。
- 调现有 `POST /api/rooms` 创建新房间，成员重新加入；旧房间保持 FINISHED。
- 不需要 API/schema/状态机变更，可立即做。
- 缺点：不是无缝再来一局；邀请码变化、成员需要重新加入、旧聊天/结果留在旧房；体验断裂。
- 适用：平台 rematch 暂缓时的临时兜底；不建议作为正式“再来一局”。

### 方案 C：回 LOBBY + ready 确认

- FINISHED → LOBBY，成员点击“准备”，全部 ready 后房主开始。
- 需要新状态或 ready 字段/表、成员变更/掉线处理、SSE、权限和测试；状态显著增多。
- 优点：成员换人、等待更稳；缺点：对当前 4 人朋友局过度设计，且同样需要平台改动。
- 不建议本轮做。

## 3. 推荐

- **正式方案选 A**：同房间 rematch，新 `POST /api/rooms/[code]/rematch`，复用成员/座位，`FINISHED → IN_GAME`，旧 Game 保留。
- **不选 B 作为正式方案**；可作为平台未获批时的临时 UI 兜底，但必须明确“不是无缝再来一局”。
- **不选 C**；除非未来需要准备/换人/赛事流程。

## 4. 工作量 / 风险 / 冻结关系

### 工作量

- 平台：新 service/route/事务/并发/幂等/SSE 测试，约 0.5–1 日；UI：FINISHED 房主按钮、pending/error/刷新，约 0.25 日；验收与文档另计。
- 基础 A 无 schema 迁移；若要保留旧局入口，另加 history。

### 风险

- 直接反转 FINISHED→IN_GAME 会修改已确认的 P2 生命周期（`p2-room-game-lifecycle.md` 明确“不支持同房间重新开局”）；必须先改 ADR/规范并获批准。
- 旧 Game → 新 Game 的 Room.gameId 切换会丢失房间内旧局链接；需决定是否加 history。
- 并发/双击/响应丢失需要条件更新与 409 契约；否则可能创建多个 Game。
- FINISHED 成员不能 leave/join，正常 rematch 成员稳定；但后台数据变更/异常成员数要校验。
- 旧对局页用户不会自动跳到新局；需产品决定是否加提示。
- **P4-2 认证/权限冻结**：新路由必须复用 `requireUser`/房主校验/同源/限流，不改认证语义；需要重新验收权限矩阵中“房主/FINISHED”分支。
- **P4-3 日志冻结**：新 handler 若为高价值路由，应接入现有 `withApiLogging`/`http_request` 摘要与 requestId；不记录 state/payload/聊天。

## 5. 本轮不实施

- 不新增 rematch API/service/状态机改动；
- 不改 schema/migration；
- 不实现 FINISHED→IN_GAME/LOBBY；
- 等总设计师/用户批准平台改派后再实施 A。

## 6. 与 T-059 的关系

- T-059 快速开局只使用现有 `POST /api/rooms` 创建 LOBBY 房间，不涉及 rematch、不改状态机。
- 快速开局是“从大厅更快开新房”，不是“同房间再来一局”；两者体验互补。
