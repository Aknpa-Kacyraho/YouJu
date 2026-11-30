# P4-2 Session 撤销与建连续验只读盘点

> 日期：2026-11-26
> 状态：**只读盘点完成；未改代码、未跑测试、未改数据库、未连 VPS、未 commit/push**
> 范围：Session 删除/失效路径、SSE 已建连接的存续、建连权限校验与 TOCTOU、Hub 能力、现有测试覆盖
> 相关：`AGENTS.md` §5/§6、`docs/verification/p4-sse-reconnect-inventory.md`（T-014）、`docs/verification/p4-2-2-1-sse-revocation.md`、`docs/verification/p4-2-final-acceptance.md`
> 边界：本文件只做静态阅读与证据整理；不提出实施代码，不替代提案。

---

## 0. 结论摘要

| 问题 | 结论 | 关键证据 |
|---|---|---|
| 同进程 Session 撤销后，已建立 SSE 是否关闭？ | **大部分否**：`logout-all`、管理员单用户撤销、管理员全量撤销、TOTP 旧 Session 撤销都不主动断 SSE；只有封禁路径会断 | `logout-all/route.ts` 23-27；`users/[id]/sessions/revoke/route.ts` 38-51；`security/revoke-all-sessions/route.ts` 27-39；`auth/totp.ts` 41-56；对照 `users/[id]/status/route.ts` 68-72 |
| 独立 CLI 撤销是否断 SSE？ | **否，且进程隔离无法直接访问内存 Hub** | `scripts/revoke-all-sessions.ts` 5-7；`scripts/reset-admin-2fa.ts` 14-18；`auth/totp.ts` 188-219 |
| Better Auth 普通 sign-out / 自然过期是否断 SSE？ | **否** | `src/app/api/auth/[...all]/route.ts` 19-28；`auth.ts` 33-36；SSE 心跳只 ping（房间 115-122；对局 152-159） |
| 建连是否存在 TOCTOU？ | **是**：权限读取与 Hub 订阅之间没有二次校验 | 房间 16-18 + 102-113；对局 22-36 + 136-150 |
| Hub 能否按 Session 精确断连？ | **否**：listener 只有 `userId`，没有 `sessionId` | `room-hub.ts` 18-23；`game-hub.ts` 28-33 |
| 撤销后重连是否被拒绝？ | **是**：重连重新执行 `requireUser` + 成员/玩家校验 | 房间 16-18；对局 22-36；`p4-2-2-1-sse-revocation.test.ts` 156-164 |
| 客户端是否已能处理重连后的 401/403？ | **部分已做**（T-024）：onopen/ready 对账、版本守卫、失败探测 | `RoomLobby.tsx` 335-373、225-254；`DemoQuickBoard.tsx` 197-234、137-167 |
| 现有测试是否覆盖 Session 撤销后的 SSE？ | **否**：只覆盖离房、关房、封禁 | `p4-2-2-1-sse-revocation.test.ts` 138-302；`auth.test.ts` 114-132；`p4-2-3-admin-totp.test.ts` 221-278、410-426 |

任务口径把 **SSE-01（撤销/过期后旧 SSE 不关闭）** 与 **SSE-03（建连 TOCTOU）** 都视为开放 play 前的 P0 门禁；T-014 原分级中 SSE-01 为 P0、SSE-03 为 P1（`docs/verification/p4-sse-reconnect-inventory.md` 207-219）。当前 `play.kacyraho.site` 全路径 404，因此是代码/验收风险，不是现网已发生事件。

---

## 1. Session 模型与当前生命周期

### 1.1 数据模型

`prisma/schema.prisma`：

- `Session`：`id`、`expiresAt`、`token`、`userId`、`createdAt/updatedAt`、`ipAddress/userAgent`；`@@unique([token])`、`@@index([userId])`、`@@index([expiresAt])`（59-74 行）。
- `User`：`role/status/isAnonymous/twoFactorEnabled` 等平台字段（22-57 行）。
- `Session` 没有代际号/版本号，也没有“撤销原因/撤销时间”字段。

### 1.2 过期与刷新

`src/platform/auth/auth.ts`：

- `expiresIn: 60 * 60 * 24 * 7`（7 天），`updateAge: 60 * 60 * 24`（1 天）（33-36 行）。
- 没有配置 `cookieCache`；`getCurrentSession` 每次调用 `auth.api.getSession` 后，再从数据库读取最新 `role/status`（`guards.ts` 53-67 行）。
- `requireUser` 允许匿名游客；`requireRegistered` 拒绝匿名；`requireAdmin` 额外要求 TOTP（`guards.ts` 69-128 行）。

### 1.3 SSE 建连时拿到的身份

`src/app/api/rooms/[code]/stream/route.ts` 16-18 行、`src/app/api/games/[gameId]/stream/route.ts` 22-36 行都调用 `requireUser`；`CurrentSession` 含 `sessionId` 与 `expiresAt`（`guards.ts` 16-20 行），因此 SSE 路由在技术上已经可以拿到 `sessionId`，但当前 `roomHub/gameHub.subscribe` 没有接收它。

---

## 2. Session 撤销入口逐条证据

### 2.0 汇总表

| # | 入口 | 当前实现 | 事务/审计 | 是否断 SSE | 证据 |
|---|---|---|---|---|---|
| 1 | `POST /api/auth/logout-all` | `prisma.session.deleteMany({ userId })` | 无 AdminAudit；有限流 | **否** | `src/app/api/auth/logout-all/route.ts` 13-27 |
| 2 | `POST /api/admin/users/[id]/sessions/revoke` | 事务内 `deleteMany({ userId: id })` + `USER_SESSIONS_REVOKED` 审计 | 是 | **否** | `src/app/api/admin/users/[id]/sessions/revoke/route.ts` 38-53 |
| 3 | `POST /api/admin/security/revoke-all-sessions` | 事务内 `deleteMany()` 全量 + `ALL_SESSIONS_REVOKED` 审计 | 是 | **否** | `src/app/api/admin/security/revoke-all-sessions/route.ts` 27-41 |
| 4 | TOTP 登录/绑定后的 `revokeOtherAdminSessions` | `deleteMany({ userId, token: { not: keepToken } })` | 由 `finalizeTwoFactorResponse` 另写审计 | **否** | `src/platform/auth/totp.ts` 41-56、107-163 |
| 5 | `npm run admin:reset-2fa` | `resetAdminTotp` 事务删除 TOTP + 全部 Session + `ADMIN_TOTP_RESET` 审计 | 是 | **否；独立进程** | `src/platform/auth/totp.ts` 169-220；`scripts/reset-admin-2fa.ts` 14-18 |
| 6 | `npm run admin:revoke-sessions` | 独立进程 `prisma.session.deleteMany()` 全量 | 无审计 | **否；独立进程** | `scripts/revoke-all-sessions.ts` 4-8 |
| 7 | Better Auth 普通 sign-out | catch-all 交给 Better Auth handler，删除当前 Session | 无平台审计/Hook | **否** | `src/app/api/auth/[...all]/route.ts` 19-28；`src/components/rooms/RoomForms.tsx` 82-86 |
| 8 | Session 自然过期 | `expiresAt` 过期；下次 `getSession` 才失效 | 无 | **否；长连接不检查** | `auth.ts` 33-36；`guards.ts` 53-67；心跳只 ping（房间 115-122；对局 152-159） |
| 9 | 封禁（管理员改 `status`） | 事务内改 status + 删除该用户 Session + 审计；提交后断全部 SSE | 是 | **是（唯一已接入）** | `src/app/api/admin/users/[id]/status/route.ts` 46-72；测试 `p4-2-2-1-sse-revocation.test.ts` 189-214、256-302 |
| 10 | 角色变更 | 只改 `role`，不删 Session | 是（`USER_ROLE_CHANGED`） | **否；SSE 当前不依赖 role** | `src/app/api/admin/users/[id]/role/route.ts` 54-70 |

补充：

- `logout-all` 删除当前用户全部 Session，包括当前正在发起请求的 Session；响应成功后 Cookie 失效（23-27 行）。
- `admin/security/revoke-all-sessions` 全量删除，包括当前管理员自己（28 行）；当前请求在 `requireAdmin` 之后仍会返回 200，但后续所有 Session 失效。
- `resetAdminTotp` 与 `revoke-all-sessions` CLI 都运行在独立进程；即使同机，也不能访问 Web 进程的 `roomHub/gameHub` 单例（`room-hub.ts` 137-145；`game-hub.ts` 126-134）。
- `revokeOtherAdminSessions` 只处理管理员；普通用户 TOTP 不触发（41-56 行）。
- 封禁路径在事务提交后才断连（68-72 行），顺序正确：先写库，后回调。

### 2.1 未被列为“Session 撤销”但相邻的路径

- **离房**：`leaveRoom` 在事务提交后先 `roomHub.disconnectUser(code, userId)`，再向剩余成员 publish（`rooms/service.ts` 363-375 行）。这是成员权限撤销，不是 Session 撤销。
- **关房**：`closeRoom` 先 publish `room.closed`，再 `roomHub.disconnectRoom(code)`（`rooms/service.ts` 420-427 行）。
- **游客升级**：`guest-migration.ts` 只迁移外键（15-64 行），不关闭旧匿名 `userId` 的 SSE；T-014 已记为 SSE-07，属于相邻缺口（1.4 节、Q3）。
- **角色变更**：不改 Session，也不断 SSE；当前房间/对局 SSE 只依赖 `status` + 成员/玩家关系，不依赖 `role`（T-014 1.4）。若未来加入“仅管理员可订阅”的 SSE，需要另补权限续验。

---

## 3. SSE 建连、Hub 与 TOCTOU

### 3.1 房间 SSE 建连顺序

`src/app/api/rooms/[code]/stream/route.ts`：

1. `requireUser`（16 行）。
2. `requireRoomMember`（18 行）查 `Room` + `RoomMember`；非成员 403、房间不存在 404（`rooms/service.ts` 432-458 行）。
3. 连接上限：全局 500、房间 50、每用户每房间 2（20-37 行；`rooms/constants.ts` 10-19 行）。
4. 创建 `ReadableStream`；先发 `ready`（85-90 行）。
5. 若已 `CLOSED`：发 `room.closed` 后立即关闭，不订阅（92-100 行）。
6. `roomHub.subscribe(room.code, current.user.id, ...)`（102-113 行）。
7. 心跳每 15 秒只写 `: ping`（115-122 行）。
8. 响应头 `text/event-stream`、`no-store, no-transform`、`X-Accel-Buffering: no`（135-142 行）。

### 3.2 对局 SSE 建连顺序

`src/app/api/games/[gameId]/stream/route.ts`：

1. `requireUser`（22 行）。
2. 按 `Game.mode` 分支：PERSISTENT 拒绝匿名 + `getPersistentGameAccess`；QUICK 用 `getGameAccess`（25-36 行）。
3. 连接上限：全局 500、对局 100、每用户每对局 2（38-52 行；`engine/constants.ts` 1-9 行）。
4. `ready`：PERSISTENT 带 `dayNumber/dayStatus/revision`（100-107 行）；QUICK 带 `status/revision/finished`（119-124 行）。
5. 已结束则发 `game.updated(FINISHED)` 后关闭（108-116、125-133 行）。
6. 订阅 `gameHub.subscribe(gameId, current.user.id, ...)`（136-150 行）。
7. 心跳每 15 秒只 ping（152-159 行）。

### 3.3 Hub 数据结构与能力

`src/platform/realtime/room-hub.ts`：

- `RoomListener` 只有 `userId/listener/close/active`（18-23 行），没有 `sessionId`。
- `subscribe(code, userId, listener, close)`（28-45 行）。
- `disconnectUser(code, userId)`（82-93 行）、`disconnectRoom(code)`（96-105 行）、`disconnectUserEverywhere(userId)`（108-114 行）。
- 没有 `disconnectSession` / `disconnectSessions` / `disconnectAll`。

`src/platform/realtime/game-hub.ts`：

- `GameListener` 同样只有 `userId`（28-33 行）。
- `subscribe(gameId, userId, listener, close)`（38-55 行）。
- 只有 `disconnectUserEverywhere(userId)`（91-103 行），没有 `disconnectRoom`/`disconnectUser(gameId, userId)`/按 Session 断连。

因此：同进程撤销如果要“精确到某个 Session”，当前 Hub 做不到；只能按 `userId` 全断（会误伤该用户其他有效 Session），或全量断。全量撤销（`revoke-all-sessions`）可以直接清空 Hub，但当前也没有 `disconnectAll`。

### 3.4 TOCTOU 窗口

房间：

1. `requireRoomMember` 读取成员（18 行）。
2. 之后同步检查连接数、发 `ready`、`subscribe`（20-113 行）。

对局：

1. `requireUser` + `getGameAccess`/`getPersistentGameAccess` 读取权限（22-36 行）。
2. 之后检查连接数、发 `ready`、`subscribe`（38-150 行）。

如果在这两步之间发生：

- **Session 被撤销**：撤销方不知道新 listener（还没 subscribe），不会断它；路由随后 subscribe，旧连接继续存在。
- **用户离房/被封禁**：`disconnectUser` 执行时 Hub 里没有该 listener；随后路由仍会 subscribe。
- **房间关闭**：`disconnectRoom` 执行时没有 listener；随后路由仍会 subscribe，`ready` 可能携带关闭前的旧状态。

结果：旧连接在权限已撤销/房间已关闭后仍存在，直到网络断开、进程重启或客户端主动关闭；它会继续收到后续信号（若仍有事件），并占用连接配额。窗口很小，但属于真实权限一致性缺口；现有测试没有覆盖并发。

### 3.5 心跳与长连接

- 房间/对局心跳都只发 `: ping`（房间 115-122；对局 152-159），不查 Session、不查 `status`、不查成员/玩家关系。
- 因此 Session 删除/过期/封禁之外的撤销路径，长连接不会主动关闭。
- 连接上限与清理：`request.signal.abort`、`cancel`、心跳写失败都会 `close()` 并 unsubscribe（房间 47-66、124-132；对局 62-81、161-169）。这些只覆盖“连接断开”，不覆盖“权限撤销”。

---

## 4. 客户端现状（T-024 之后）

### 4.1 房间

`src/components/rooms/RoomLobby.tsx`：

- `onopen`：设置 online 并 `reconcileRoom()`（335-341 行）。
- `ready`：读取 `version/status`，更新版本守卫；`CLOSED` 则关闭；否则 `reconcileRoom()`（351-373 行）。
- `onerror`：若 `readyState === CLOSED`，调用 `handleSseFailure`；否则显示 reconnecting（342-350 行）。
- `handleSseFailure`：用普通 GET 探测 401/403/404/429；401 跳 `/enter`，403 清空 room 并显示无权限（225-254 行）。
- `refreshRoom` 已有版本单调守卫（141-149 行）；`refreshMessages` 401 跳登录、403 清空（157-177 行）。

### 4.2 对局

`src/games/demo-quick/ui/DemoQuickBoard.tsx`：

- `onopen`：设置 online 并 `reconcile()`（197-202 行）。
- `ready`：读取 `revision/status/finished`；结束则关闭；否则 `reconcile()`（212-234 行）。
- `onerror` 同房间逻辑（203-211 行）。
- `handleSseFailure`：探测 401/403/404/429；401 跳登录，403 清空 game（137-167 行）。

### 4.3 含义

- 如果服务端在撤销时主动关闭 SSE，浏览器 `EventSource` 会自动重连；重连时 `requireUser` 会发现 Session 已失效，返回 401（或成员/玩家失效返回 403/404），客户端 `handleSseFailure` 会跳登录/清空状态。
- 如果服务端不关闭，客户端不会知道撤销发生，直到下一次 API 调用 401/403 或用户切回页面触发 `visibilitychange` 对账。
- 当前客户端没有监听自定义 `auth.revoked` 事件；服务端直接 close 已足够触发重连与探测。若后续要“不重连、立即提示”，才需要新增控制事件。

---

## 5. 现有测试覆盖矩阵

| 测试文件 | 覆盖 | 未覆盖 | 证据 |
|---|---|---|---|
| `tests/integration/p4-2-2-1-sse-revocation.test.ts` | 离房断流 + 重连 403；关房发 `room.closed` + 清理；封禁断两个房间；多房间隔离；封禁断对局 | **Session 撤销/过期/sign-out/logout-all/管理员 revoke/TOTP/CLI；TOCTOU；心跳续验；按 Session 精确断连** | 138-164、166-187、189-214、216-254、256-302 |
| `tests/integration/auth.test.ts` | `logout-all` 后 Session 计数为 0 | 没有 SSE 断言 | 114-132 |
| `tests/integration/p4-2-3-admin-totp.test.ts` | 绑定 TOTP 后旧 Session 被删、旧 Cookie API 401；`resetAdminTotp` 删 Session | 没有 SSE 断言 | 221-278、410-426 |
| `tests/integration/p4-2-2-permission-matrix.test.ts` | 封禁删除 Session + 审计 | 没有 SSE 断言（SSE 在 p4-2-2-1） | 150-172 |
| `tests/integration/rooms-api.test.ts` | 非成员 403；成员订阅 `ready`；cancel 后计数 0 | 撤销/过期/TOCTOU | 118-143 |
| `tests/integration/game-api.test.ts` | 对局 SSE `ready`、`game.updated`、cancel 清理 | 撤销/过期/TOCTOU | 330-364 |
| `tests/integration/room-hub.test.ts` | 房间隔离、每用户计数 | Session 维度、全量断连 | 1-40 |
| `tests/unit/sse-client-sync.test.ts` | 客户端版本守卫、消息合并、失败分类 | 服务端撤销后的端到端行为 | 30-123 |
| `docs/verification/p4-3-1-observability-inventory.md` | — | 没有可重复的 SSE 5 连接短测脚本 | 95-100 |

**关键缺口**：现有 `p4-2-2-1` 的标题是“SSE permission revocation”，但实际只覆盖离房/关房/封禁；`logout-all`、管理员 `sessions/revoke`、`security/revoke-all-sessions`、TOTP 旧 Session、Better Auth sign-out、自然过期、CLI 撤销都没有 SSE 断言。

---

## 6. 风险与边界

### 6.1 已确认风险

- **SSE-01**：Session 撤销/过期后旧 SSE 不关闭；违反 `AGENTS.md` “连接必须跟随权限撤销”。影响是继续收信号、占用连接配额；API 仍会鉴权，不构成投影/动作越权。
- **SSE-03**：建连 TOCTOU；已撤销/已离房/已关房仍可能留下订阅。
- **跨进程缺口**：CLI 删除 Session 后，Web 进程内存 Hub 不知道；必须依赖 DB 轮询/重启，不能直接调用 Hub。
- **精确性缺口**：Hub 只有 `userId`；按用户全断会误伤同用户其他有效 Session；按 Session 精确断需要扩展 listener。
- **测试缺口**：没有 Session 撤销后的 SSE 端到端断言，也没有 TOCTOU/心跳续验/CLI 延迟测试。

### 6.2 不构成风险的部分

- SSE 事件只发信号/版本，不发投影或秘密（`AGENTS.md` §5；T-014 1.5）。
- 重连会重新执行 `requireUser` + 成员/玩家校验；已撤销 Session 的重连会被拒绝（T-014 Q1）。
- 客户端 T-024 已能对账、版本守卫、失败分类；服务端关闭后客户端有明确处理路径。
- 当前 play 生产 404，以上不是现网可利用状态。

### 6.3 未验证

- 本盘点只做静态阅读，不启动服务、不跑测试、不模拟浏览器 EventSource、不连接 VPS。
- 500 连接下每 60 秒一次 Session 查询的实际 SQLite 负载未测量；需 P4-4/专项短测。
- Better Auth 内部 sign-out 的具体删除路径与 `databaseHooks` 行为未在运行时验证；本文件只记录“平台当前没有 Hub hook”。

---

## 7. 结论

Session 撤销的“数据库层”是完整的：各入口都删除了 Session，后续 API 会 401。缺口在“连接层”：

1. 除封禁外，所有同进程 Session 撤销入口都没有调用 `roomHub/gameHub`；
2. Hub 没有 `sessionId` 维度，无法精确断连；
3. 建连在权限读取与订阅之间存在 TOCTOU；
4. CLI/自然过期跨进程或长时间存续，必须依赖低频续验。

这四点对应 T-025 提案要解决的问题；具体设计、方案对比与测试矩阵见 `docs/decisions/p4-2-session-revocation-proposal.md`。
