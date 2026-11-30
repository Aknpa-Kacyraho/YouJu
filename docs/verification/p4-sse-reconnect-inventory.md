# P4 SSE 重连与权限一致性盘点

> 日期：2026-11-26
> 状态：**只读盘点完成；未改代码、未跑测试、未部署、未连接生产**
> 范围：房间 SSE、对局 SSE、客户端 EventSource 生命周期、鉴权/成员校验、Session 撤销、Hub 连接清理、事件重放与旧 revision 覆盖
> 相关：`AGENTS.md` §5/§6、`src/app/api/rooms/**/stream`、`src/app/api/games/**/stream`、`src/platform/realtime/**`、`src/platform/rooms/**`、`src/platform/auth/**`

## 0. 四问摘要

| 问题 | 结论 | 一句话证据 |
|---|---|---|
| 1. 重连后是否重新验证身份和成员身份？ | **部分** | 新连接会重新执行 `requireUser` + `requireRoomMember`/`getGameAccess`；但长连接存续期间不续验，且“读取权限 → 订阅 Hub”之间存在竞态窗口 |
| 2. 重连后是否重新获取投影？ | **否** | 客户端 `onopen`/`ready` 只设置连接文案，没有调用 `refreshRoom`/`refreshMessages`/`refresh`；服务端 `ready` 也不带投影 |
| 3. 旧连接断开、权限撤销、重新加入时状态是否正确？ | **部分** | 正常离房/关房/封禁会主动断开（有测试）；Session 撤销/过期、多标签离房、接入竞态、客户端 401/403 处理不完整 |
| 4. 是否存在旧数据被重新推送？ | **部分** | 服务端没有 `Last-Event-ID` 回放，不会重推旧事件；但旧 Session 可继续收信号，客户端旧请求可覆盖新状态，消息合并可复活已删除消息 |

**总体判断：** SSE 的“数据面”是安全的：事件只发信号/版本，所有读取和动作 API 都重新鉴权，SSE 本身不发送投影或秘密。问题集中在“控制面”和“客户端一致性”：
- 重连后不重新投影，断线期间丢失的事件无法恢复；
- Session 撤销/过期后旧连接不关闭，违反 `AGENTS.md` “连接必须跟随权限撤销”；
- 建连存在权限读取与 Hub 订阅之间的 TOCTOU；
- 客户端没有 revision/version 单调守卫，旧响应可能覆盖新状态。

当前 `play.kacyraho.site` 仍全路径 404（`Caddyfile` 43-52），所以不是现网可利用问题；但这是开放 play 前必须处理的门禁项。

## 1. 现状与调用链

### 1.1 房间 SSE 建连

`src/app/api/rooms/[code]/stream/route.ts`：

1. `requireUser` 从 Cookie/Session 读取用户，并从数据库读取最新 `role/status`（16 行；`guards.ts` 53-75）；SSE 授权只要求 `status=ACTIVE`，不使用 `role`。
2. `requireRoomMember` 查 `Room` + `RoomMember`，非成员 403，房间不存在 404（18 行；`rooms/service.ts` 432-458）。
3. 连接上限检查：全局 500、房间 50、每用户每房间 2（20-37 行；`rooms/constants.ts` 10-19）。
4. 创建 `ReadableStream`，先发 `ready`（`code/displayCode/status/version`），随后订阅 `roomHub`（85-113 行）。
5. 如果建连时房间已 CLOSED：发 `ready` + `room.closed` 后立即关闭，不订阅（92-100 行）。
6. 房间关闭事件到达时发送并关闭；心跳每 15 秒（107-122 行）。
7. 响应头 `text/event-stream`、`no-store, no-transform`、`X-Accel-Buffering: no`（135-142 行）。

### 1.2 对局 SSE 建连

`src/app/api/games/[gameId]/stream/route.ts`：

1. `requireUser`；按 `Game.mode` 走 PERSISTENT 或 QUICK 权限检查（22-36 行）。
2. PERSISTENT：匿名用户拒绝，`getPersistentGameAccess` 要求 `GamePlayer` 存在（29-33 行；`persistent/player-view.ts` 217-258）。
3. QUICK：`getGameAccess` 要求当前用户是该对局玩家（34-36 行；`engine/game-view.ts` 96-129）。
4. 连接上限：全局 500、对局 100、每用户每对局 2（38-52 行；`engine/constants.ts` 1-9）。
5. `ready` 携带元数据：
   - PERSISTENT：`gameId/mode/dayNumber/dayStatus/revision`（100-107 行）；
   - QUICK：`gameId/status/revision/finished`（117-124 行）。
6. 建连时已结束：发 `ready` + `game.updated(FINISHED)` 后关闭（108-116、125-133 行）。
7. 订阅 `gameHub`；QUICK 只转发 `game.updated`，PERSISTENT 转发全部事件；`FINISHED` 后关闭（136-150 行）。
8. 心跳 15 秒；头与房间一致（152-179 行）。

`engine/game-view.ts` 96-98 明确注释：**“SSE 只做玩家身份校验和版本通知，不向连接发送投影内容。”** 因此客户端必须在需要时主动拉 `/api/games/[gameId]`。

### 1.3 客户端 EventSource 生命周期

`src/components/rooms/RoomLobby.tsx`：

- 初始加载：`refreshRoom()`，然后 `loading=false`（153-163 行）。
- 成员且未关闭时才建 EventSource（206-215 行）。
- `onopen`：只 `setConnection("online")`（222-224 行）。
- `ready`：只 `setConnection("online")`（228-230 行），**没有读取 `ready` 里的 `version/status`，也没有拉取房间/消息**。
- `room.updated`/`room.chat`/`room.chat.deleted`：执行 `refreshRoom()` + `refreshMessages()`（217-220、231-233 行）。
- `room.closed`：设置 `closedRef`、关闭 source、`refreshRoom()`（234-239 行）。
- 清理：effect cleanup 设置 `closedRef=true` 并 `source.close()`（241-245 行）。
- `visibilitychange` 可见时刷新房间与消息（248-257 行）。
- 错误处理：`refreshRoom` 只在 401 时跳 `/enter`，403/404 只显示错误并保留旧 `room`（116-126 行）；`refreshMessages` 非 2xx 直接静默返回（135-140 行）。

`src/games/demo-quick/ui/DemoQuickBoard.tsx`：

- 初始加载：`refresh()`，然后 `loading=false`（78-88 行）。
- 有对局且未结束时建 EventSource（90-96 行）。
- `onopen` 只设置连接文案（101-103 行）。
- `ready` 只设置连接文案（107-109 行），**不拉取对局投影，也不读取 `revision/status/finished`**。
- `game.updated` 只触发 `refresh()`（110 行）。
- 清理：`closed=true` + `source.close()`（112-115 行）。
- `visibilitychange` 可见时刷新（118-125 行）。
- 错误处理：`refresh` 只在 401 时跳 `/enter`；403/404 只显示错误并保留旧 `game`（59-70 行）。

两个客户端都没有 `navigator.onLine` / `online` / `offline` 监听，也没有 SSE 致命错误分类。

### 1.4 权限撤销与 Hub 清理

**已实现且测试覆盖：**

- 离房：`leaveRoom` 先 `roomHub.disconnectUser(code, userId)`，再向剩余成员 publish；最后一人离开时 `disconnectRoom`（`rooms/service.ts` 363-375）。
- 关房：`closeRoom` 先 publish `room.closed`，再 `disconnectRoom`（420-427）。
- 封禁：管理员把用户设为非 ACTIVE 时，事务内删除该用户全部 Session，提交后调用 `roomHub.disconnectUserEverywhere` + `gameHub.disconnectUserEverywhere`（`admin/users/[id]/status/route.ts` 46-72）。
- 多房间隔离：离房只断该房间；封禁断全部（`room-hub.ts` 82-114；测试 `p4-2-2-1-sse-revocation.test.ts` 216-254）。
- 正常网络断开：请求 `abort`/`cancel`、心跳写失败都会 `close()` 并 unsubscribe（房间 47-66、115-132；对局 62-81、152-169）。
- `role` 变更（`admin/users/[id]/role`）不会断 SSE；房间/对局 SSE 不依赖 `role`，只依赖 `status` + 成员/玩家关系。若未来加入“只有管理员可见”的 SSE，需要另补权限续验。

**未接入 Hub 清理的 Session 撤销路径：**

| 路径 | 行为 | 是否断 SSE |
|---|---|---|
| `POST /api/auth/logout-all` | `session.deleteMany({ userId })`（23-27 行） | **否** |
| `POST /api/admin/users/[id]/sessions/revoke` | `session.deleteMany({ userId })`（38-53 行） | **否** |
| `POST /api/admin/security/revoke-all-sessions` | `session.deleteMany()` 全量（27-41 行） | **否** |
| 管理员 TOTP 登录/绑定后的 `revokeOtherAdminSessions` | 删除该管理员其他 Session（`auth/totp.ts` 41-56） | **否** |
| `npm run admin:reset-2fa` | 事务内删除 TOTP + 该用户全部 Session（`auth/totp.ts` 188-219） | **否（且是独立进程，无法访问运行中进程的 in-memory Hub）** |
| `npm run admin:revoke-sessions` | 独立进程 `session.deleteMany()`（`scripts/revoke-all-sessions.ts` 1-13） | **否（独立进程）** |
| Better Auth 普通 sign-out | 删除当前 Session | **否**（没有 Hub hook） |
| Session 自然过期（7 天，`auth.ts` 33-36） | `getSession` 下次调用才失效 | **否（长连接不检查 `expiresAt`）** |

也就是说：**封禁路径会断 SSE，但“撤销 Session/过期/CLI 撤销”路径不会。** 现有 `p4-2-2-1-sse-revocation.test.ts` 只覆盖离房、关房、封禁；`auth.test.ts` 的 logout-all 只断言 Session 计数为 0（114-132 行），没有 SSE 断言。当前 play UI 的登出只用 `/api/auth/sign-out`（`RoomForms.tsx` 82-86），没有 logout-all/revoke-all 的管理 UI；但 API/CLI 路径仍存在，风险不因 UI 未暴露而消失。

### 1.5 事件重放与顺序

- 服务端没有读取 `Last-Event-ID`：全库 `src/**` 搜索无匹配（只有 `api/dev/sse` 的 `retry: 3000`）。
- 事件 ID 是每个连接自己的 `${Date.now()}-${sequence}`（房间 107 行；对局 144 行），不是全局单调序号，也没有事件存储/环形缓冲。
- `ready` 有 `version`/`revision`，但客户端忽略；没有“发现版本缺口就补拉”的逻辑。
- 因此：**没有旧事件重放（so no stale event replay），但也没有断线补偿。** 断线期间的事件直接丢失。
- 事件 payload 只是信号（房间：`code/version/status/hostId/messageId`；对局：`revision/status/dayNumber/dayStatus/counts`），不含投影或秘密。客户端收到事件后拉当前 API，所以“迟到的旧事件”本身不会把旧数据推给客户端；风险在客户端请求竞态（见 1.6）。

### 1.6 旧响应覆盖与消息复活

- `RoomLobby.refreshRoom` 成功时无条件 `setRoom(payload.data.room)`（128-131 行），没有比较 `room.version`。
- `DemoQuickBoard.refresh` 成功时无条件 `setGame(payload.data.game)`（71-74 行），没有比较 `revision`。
- 两个 `refresh` 都可以并发触发（SSE 每个事件、手动刷新、加入/离开/开始、`visibilitychange`），没有 `AbortController`/请求序号/最后写入版本守卫。
- 因此一个较早发出、较晚返回的 GET 可能覆盖较新的 GET 结果；下一次事件或切回页面才会自愈。
- `RoomLobby.mergeMessages` 以 id 合并，后到的 incoming 覆盖先到（70-78 行）：若旧响应里 `deleted=false`、新响应里 `deleted=true`，旧响应后到会把“消息已删除”复活为旧正文，直到再次刷新。管理端删除消息后的短暂隐私/一致性问题。

### 1.7 连接计数与多标签

- 每用户每房间/每对局 ≤2（`rooms/constants.ts` 16；`engine/constants.ts` 6）。
- 房间 50、对局 100；房间 Hub 与对局 Hub 各自有 `maxConnectionsTotal=500`（`rooms/constants.ts` 18；`engine/constants.ts` 8）。
- 这意味着房间和对局**各自**最多 500，合计可达 1000；与 `AGENTS.md` 83 行“全局 ≤500”的字面要求不一致（需确认“全局”是否指分别统计）。
- 第三个标签页会收到 429 JSON，但 `EventSource` 不能读取 HTTP 状态；按 HTML 标准，非 200 响应会 `fail the connection` 且不再自动重连，客户端只看到 `onerror`，会停在“重连中…”直到手动刷新。网络断开/流正常结束则走浏览器的 reestablish 流程。
- 没有按 tab/连接去重：每个 `EventSource` 都是一个独立 listener；同一用户多标签共享 per-user 计数（`room-hub.ts` 116-124；`game-hub.ts` 105-113）。
- 没有 BroadcastChannel/leader election；多标签各自建连。

### 1.8 接入竞态（TOCTOU）

房间路由：

1. `requireRoomMember` 读取成员（18 行）。
2. 之后同步检查连接数、发 `ready`、`roomHub.subscribe`（20-113 行）。

对局路由同理（22-36 行读取权限，38-150 行检查并订阅）。

如果在第 1 步读取之后、`subscribe` 之前发生：
- 用户离房/被封禁：`disconnectUser` 执行时 Hub 里还没有该 listener，无法关闭；随后路由仍会 subscribe。
- 房间关闭：`disconnectRoom` 执行时没有 listener；随后路由仍会 subscribe，且 `ready` 可能携带关闭前的旧状态。
- 结果：旧连接在权限已撤销/房间已关闭后仍存在，直到网络断开、进程重启或客户端主动关闭；它会继续收到后续信号（若房间/对局仍有事件），并占用每用户/房间/全局连接计数。

这个窗口很小，但属于真实的权限一致性缺口；现有测试没有覆盖并发离房/关房与建连。

## 2. 四问结论（带证据）

### Q1：重连后是否重新验证用户身份和房间成员身份？

**部分。**

- 是：每次浏览器重连都是一次新的 GET，路由重新执行 `requireUser`（房间 16；对局 22）和成员/玩家校验（房间 18；对局 33-36）。已离房用户重连 403，已被封禁用户重连 401/403；`p4-2-2-1-sse-revocation.test.ts` 138-164 验证了离房重连 403。
- 否：已建立的 SSE 在存续期间不重新检查 Session/成员；心跳只发 ping（房间 115-122；对局 152-159）。Session 过期、logout-all、管理员撤销 Session 都不会主动关闭连接（见 1.4）。
- 否：DB 读取与 Hub 订阅之间存在 TOCTOU（见 1.8）。

### Q2：重连后是否重新获取当前用户可见的数据（投影）？

**否。**

- 房间：`onopen`/`ready` 只设置 `connection`（`RoomLobby.tsx` 222-230）；没有 `refreshRoom`/`refreshMessages`。只有 `room.*` 事件或 `visibilitychange` 才拉数据（217-233、248-257）。
- 对局：`onopen`/`ready` 只设置 `connection`（`DemoQuickBoard.tsx` 101-109）；只有 `game.updated` 或 `visibilitychange` 才 `refresh`（110、118-125）。
- 服务端 `ready` 仅元数据（房间 85-90；对局 100-134），不发送投影；`engine/game-view.ts` 96-98 也明确 SSE 不发投影。
- 结果：断线期间丢失的 `room.updated`/`room.chat`/`game.updated` 无法通过重连恢复；页面可能长期停在旧成员、旧房间状态、旧对局回合。服务端进程重启后同理，直到下一次事件或用户切回页面。
- 终止态是例外：重连到已关闭房间会收到 `room.closed`（92-100），重连到已结束对局会收到 `game.updated(FINISHED)`（108-116、125-133）；客户端会处理并刷新。但活跃状态的房间/对局没有“快照事件”。

### Q3：旧连接断开、权限撤销、重新加入时状态是否正确？

**部分。**

正确部分：
- 正常离房：先断该用户在本房间的 SSE，再通知剩余成员（`rooms/service.ts` 363-375）；其他房间不受影响（测试 216-254）。
- 关房：先发 `room.closed`，再清理整房（420-427；测试 166-187）。
- 封禁：删除 Session + 断开所有房间/对局 SSE（`status/route.ts` 46-72；测试 189-214、256-302）。
- 客户端卸载/关闭 source 时清理（`RoomLobby` 241-245；`DemoQuickBoard` 112-115）；服务端 abort/cancel/心跳失败清理（房间 47-66、115-132；对局 62-81、152-169）。
- 重新加入（LOBBY）：`joinRoom` 创建新成员并 publish `room.updated`（`rooms/service.ts` 190-262）；客户端 `join()` 后 `refreshRoom`，effect 因 `isMember` 变化重新建连（259-277、206-246）。IN_GAME/FINISHED/CLOSED 不允许加入（206-214），与 UI 一致。

不正确/不完整部分：
- Session 撤销/过期不断连接（1.4）；撤销后旧连接仍收信号，401/403 只在下一次 API 调用时出现。
- 撤销后客户端不清理旧状态：房间 403 显示错误但保留 `room`（116-126）；对局 403 保留 `game`（59-70）；SSE 403/401 只表现为 `onerror`，EventSource 无法读取状态码，UI 停在“重连中…”。
- 多标签：离房会关闭该用户在该房间的所有标签连接（`disconnectUser` 82-93），但其他标签没有收到事件，不会主动刷新；它们会停在旧成员 UI，直到切回页面触发 `visibilitychange` 或用户操作失败。
- 接入竞态（1.8）可能留下已撤权/已关房的订阅。
- Guest 链接迁移：`guest-migration.ts` 把 `roomMember/gamePlayer` 等从匿名 userId 迁到新 userId（15-64），但不会关闭旧 userId 的 SSE；旧连接仍订阅在 Hub 的 userId 名下，直到自然断开。多标签“游客升级”时可能短暂/长期保留旧身份连接。
- 没有房间“踢出”功能；只有离房、关房、全局封禁。若未来加 kick，需要复用 `disconnectUser` 并补 UI/测试。

### Q4：是否存在旧数据被重新推送（stale event replay / 旧 session / 旧 revision）？

**部分。**

不存在：
- 服务端不读取 `Last-Event-ID`，没有事件存储/回放；不会把旧事件重新发给重连客户端。
- 事件 payload 不含投影/秘密；客户端收到事件后拉当前 API，所以迟到的旧事件不会直接携带旧正文。

存在：
- **旧 Session**：已建立的 SSE 只认证一次；Session 删除/过期后连接继续收信号（1.4）。这不是投影泄漏，但违反“连接必须跟随权限撤销”，且会占用连接配额。
- **旧 revision/旧投影覆盖**：客户端无版本守卫，并发 GET 的旧响应可覆盖新响应（1.6）；消息合并可把已删除消息复活。
- **版本缺口**：`ready` 的 `version`/`revision` 被忽略，无法发现“断线期间少了事件”；没有 replay，也没有 gap-triggered refetch。
- **旧连接残留**：接入竞态（1.8）或 guest 迁移可能留下旧 userId 的订阅；重新加入后可能出现旧连接 + 新连接并存。

## 3. 风险分级

> 分级口径：P0 = 开放 play 前必须修复；P1 = 本阶段应排期；P2 = 后续优化/容量与测试补齐。当前 play 生产 404，以下均为代码/验收风险，不是现网已发生事件。

| ID | 级别 | 风险 | 证据 | 影响 |
|---|---|---|---|---|
| SSE-01 | **P0** | Session 撤销/过期后旧 SSE 不关闭 | `logout-all` 23-27；admin sessions revoke 38-53；admin revoke-all 27-41；TOTP reset 188-219；`guards.ts` 53-75；心跳只 ping（房间 115-122；对局 152-159） | 违反 AGENTS “连接必须跟随权限撤销”；被撤销用户继续收房间/对局信号，占用连接；无投影/动作越权（API 仍鉴权） |
| SSE-02 | **P0** | 重连不重新拉投影/不校准版本 | `RoomLobby` 222-230；`DemoQuickBoard` 101-109；服务端 ready 85-90/100-134；`game-view.ts` 96-98 | 断线/进程重启后长期旧状态；成员变化、房间关闭、对局结束可能看不到，直到下一次事件或切回页面 |
| SSE-03 | **P1** | 建连 TOCTOU：权限读取后、subscribe 前撤销/关房 | 房间 16-18 + 102-113；对局 22-36 + 136-150；`rooms/service.ts` 363-375、420-427 | 已撤权/已关房仍留下订阅；可能继续收信号并占用配额；现有测试未覆盖并发 |
| SSE-04 | **P1** | 无 `Last-Event-ID`/replay/缺口检测 | 全库无 `Last-Event-ID`；事件 ID 为每连接 `${Date.now()}-${sequence}`（房间 107；对局 144）；ready 版本被忽略 | 断线期间事件永久丢失；无法判断是否需要补拉 |
| SSE-05 | **P1** | 旧响应覆盖新状态；删除消息复活 | `RoomLobby` 128-131、70-78、135-151；`DemoQuickBoard` 71-74 | 旧成员/旧回合/旧房间状态短暂覆盖新状态；管理端删除消息后可能短暂恢复旧正文 |
| SSE-06 | **P1** | 401/403/429 后停在“重连中”且无明确处理；撤权后 UI 不清空；无离线态 | `RoomLobby` 116-126、222-230、248-257；`DemoQuickBoard` 59-70、101-109；无 `navigator.onLine`；HTML EventSource 非 200 不重连 | 用户看到旧房间/旧对局且不知需要重新登录/刷新；网络断开才自动重连，429/撤权后需手动恢复 |
| SSE-07 | **P1** | 多标签/离房/guest 迁移的旧身份残留 | `room-hub.ts` 82-93；`guest-migration.ts` 15-64；无 BroadcastChannel | 其他标签旧成员 UI；旧 userId 订阅残留；重新加入后可能重复连接/配额 |
| SSE-08 | **P2** | 全局连接上限被拆成房间 500 + 对局 500 | `rooms/constants.ts` 18；`engine/constants.ts` 8；AGENTS 83 | 合计可达 1000，与“全局 ≤500”字面不一致；容量评估偏差 |
| SSE-09 | **P2** | 事件驱动全量刷新，无去抖/合并 | `RoomLobby` 217-220、231-233；`rooms/[code]/route.ts` 17（IP 60/min）；`messages` 24-31（120/min） | 高活跃房间可能触发限流，`refreshMessages` 静默失败；读放大 |
| SSE-10 | **P2** | 429/心跳/代理/清理细节 | 无 `retry:`；15s ping；Caddy 29-35；P4-4 SSE 未实测（`p4-4-1-acceptance.md` 80、103） | 断线重连节奏由浏览器默认决定；代理层未验收 |
| SSE-11 | **P2** | 测试覆盖缺口 | `p4-2-2-1` 138-302；`auth.test.ts` 114-132；`p4-3-1` 95-100 | 无 logout-all/撤销 Session/过期/重连重投影/TOCTOU/多标签/旧响应测试；无 5 连接短测脚本 |

## 4. 修复候选方案（不实施）

### 方案 A：客户端重连对账 + 版本守卫（低风险，优先）

- `onopen`/`ready` 时强制 `refreshRoom` + `refreshMessages`（房间）或 `refresh`（对局）；不要只改连接文案。
- 保存最后 seen `version`/`revision`；HTTP 响应若低于当前值则丢弃；相同/更高才 `setRoom`/`setGame`。
- 用 `AbortController` 或递增请求序号避免旧请求后到覆盖；SSE 事件刷新做短去抖/合并。
- 消息合并改为“删除是单调状态”：已 `deleted=true` 的消息不允许被旧响应的 `deleted=false` 覆盖。
- 加 `online`/`offline` 监听；SSE `onerror` 区分“暂时断线”和“多次失败/需要重新登录”，提供明确提示。
- 401 → `/enter`；403 → 清空 room/game 并显示“权限已变化/房间已关闭”状态，不再保留旧操作 UI。

优点：改动集中在 play UI，不触碰 P4-2；能修复 SSE-02/04/05/06 的大部分；不依赖服务端 replay。
缺点：不能关闭已撤销 Session 的服务端连接；每次重连多一次 GET；仍需服务端配合处理致命错误。

### 方案 B：服务端 Session/成员续验与统一撤销钩子（安全优先）

- Hub listener 增加 `sessionId`、`expiresAt`；到 `expiresAt` 自动关闭。
- 在 `subscribe` 之后再次执行 `requireUser` + `requireRoomMember`/`getGameAccess`，若已失效立即 close（修复 TOCTOU）。
- 心跳或低频定时器（如 30–60s）重新检查用户状态/Session/成员；注意 500 连接的 DB 负载。
- 抽出 `disconnectSession(sessionId)` / `disconnectUser(userId)`；接入：
  - `logout-all`、管理员用户 Session 撤销、管理员全量撤销、TOTP reset、Better Auth sign-out；
  - `admin:revoke-sessions` / `admin:reset-2fa` 这类独立进程，需通过 DB 版本/epoch 或重启应用生效，不能直接操作 in-memory Hub。
- 关闭前发送 `auth.revoked` / `permission.revoked` 控制事件，让客户端跳转/清空；或至少记录原因。

优点：真正满足“连接跟随权限撤销”；修复 SSE-01/03。
缺点：触及 P4-2 冻结范围，需总设计师批准并重新验收；Session→连接映射、DB 负载、CLI 跨进程问题都需要设计；测试量更大。

### 方案 C：服务端事件序号 + `Last-Event-ID` 回放（高成本，非首选）

- 为每个房间/对局维护单调 `sequence` 和短期环形缓冲；事件带全局序号；读取 `Last-Event-ID` 补发缺失信号。
- 或更轻量：`ready` 返回当前 `version`/`revision`，客户端发现与本地不一致就强制拉投影；不保存历史事件。
- 若未来正式长期游戏接入，需要审计级事件连续性，再考虑持久事件表。

优点：最强的一致性/可恢复性；对多客户端和服务端重启更友好。
缺点：单实例内存、保留策略、事件 ID 稳定性、回放权限校验都增加复杂度；当前事件只是信号，方案 A 的重连拉取通常已足够。建议先做 A + B，C 仅在未来需要事件级审计/回放时启用。

## 5. 测试与验收建议

现有覆盖：
- `p4-2-2-1-sse-revocation.test.ts`：离房、关房、封禁（房间/对局）、多房间隔离（138-302）。
- `rooms-api.test.ts`：非成员 403、成员 ready、cancel 清理（118-143）。
- `game-api.test.ts`：对局 SSE ready、game.updated、cancel 清理（330-364）。
- `room-hub.test.ts`：房间隔离、每用户计数（1-40）。
- `p4-3-1-observability-inventory.md`：SSE 5 连接短测仍缺可重复脚本（95-100）。

建议补的验收（只读盘点阶段不执行）：
1. 断线期间 publish 一个 `room.updated`/`game.updated`，重连后断言客户端会重新 GET 并显示最新状态。
2. `logout-all` / 管理员撤销 Session / Session 过期后，旧 SSE 必须关闭，重连 401。
3. 并发“建连 + 离房/关房/封禁”，断言不会留下订阅，连接计数归零。
4. 多标签：3 个标签的第 3 个 429 有明确 UI；离房后其他标签刷新为未加入。
5. 旧响应乱序：人为延迟旧 GET，断言新 revision 不被覆盖；删除消息不被旧响应复活。
6. 服务端重启后浏览器重连，页面恢复当前投影。
7. Guest 升级后旧 SSE 关闭/迁移，不残留旧 userId 订阅。
8. 5 连接短测脚本：并发连接、心跳、事件、断开清理、计数。

## 6. 边界与未验证

- 本盘点只做静态阅读，不启动服务、不跑测试、不模拟浏览器 EventSource、不连接 VPS。
- 当前 `play.kacyraho.site` 全路径 404（`Caddyfile` 43-52），所以上述问题不是现网可利用状态；开放 play 前必须完成修复/验收。
- Caddy/代理层 SSE 不缓冲、15 秒心跳、真实断线重连在 `p4-4-1-acceptance.md` 中仍为未验证（80、103）。
- 单实例假设：Hub 是进程内 Map；不能多实例部署。CLI 撤销与运行中进程的 Hub 天然隔离，这是架构约束而非单纯 bug。
- `availableActions` 不在本盘点范围；其最新状态见 `docs/decisions/p4-available-actions.md` 与 `ARCHITECTURE.md` 5.2，本文件不改变该决策。
