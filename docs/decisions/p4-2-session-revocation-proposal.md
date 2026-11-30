# P4-2 Session 撤销与建连续验提案

> 日期：2026-11-26
> 状态：**提案阶段，未实施；P4-2 认证/权限范围仍冻结；实施需总设计师批准并重新验收**
> 依赖：`docs/verification/p4-2-session-revocation-inventory.md`、`docs/verification/p4-sse-reconnect-inventory.md`（T-014）、`docs/verification/p4-2-final-acceptance.md`
> 范围：Session 撤销后的 SSE 关闭、建连续验、跨进程/自然过期的有界兜底
> 不包含：多实例/Redis、事件级回放（T-026）、客户端重连对账（T-024 已完成）、SSE 全局连接上限统一（SSE-08）、生产部署/P4-4
> 边界：**未改代码、未跑测试、未改数据库、未执行 migration、未连 VPS、未 commit/push**。本文件是提案，不是实施授权。

---

## 0. 目标、非目标与约束

### 0.1 目标

1. **同进程 Session 撤销后，已建立的房间/对局 SSE 立即关闭**，并保留“按 Session 精确断连”的能力，避免误伤同用户其他有效 Session。
2. **关闭建连续验的 TOCTOU**：权限读取与 Hub 订阅之间发生撤销/离房/关房时，不留下已撤权订阅。
3. **覆盖跨进程与自然过期**：CLI 撤销、Session 过期在有限延迟内关闭连接，不依赖重启。
4. **不改投影/动作安全边界**：SSE 仍只发信号；所有读取/动作 API 仍每次鉴权；不引入 Redis/队列/多实例假设；首选不新增 schema 迁移。

### 0.2 非目标

- 多实例部署、Redis pub/sub、跨进程即时推送。
- `Last-Event-ID` 事件回放/环形缓冲（T-026，P2，非首选）。
- 客户端重连对账、版本守卫（T-024 已完成；本提案只确认服务端关闭后客户端有处理路径）。
- 统一房间/对局各 500 的全局连接上限（SSE-08）；本提案不改变连接配额。
- 生产日志平台、P4-3 结构化日志实现；只要求新增代码不记录 token/Cookie/秘密。
- P4-4 生产反代/SSE/重启验收；实施后仍需 P4-4 实测。

### 0.3 约束

- **数据库唯一真相**：先完成 Session 删除事务并提交，再断 Hub；事务内不发 SSE、不调用 Hub。
- **单实例**：Hub 是进程内 `Map`（`room-hub.ts` 137-145；`game-hub.ts` 126-134）；同进程撤销可即时；CLI 只能靠有界轮询。
- **P4-2 冻结**：涉及认证/权限/SSE 撤销；实施前需说明理由、批准、重新验收（见 §6）。
- **不新增依赖**；首选不迁移。
- **不记录 Session token/Cookie**；Hub 只保存 `sessionId`/`userId`。

---

## 1. 当前撤销机制与覆盖边界（回答第 1 项）

完整证据见 `docs/verification/p4-2-session-revocation-inventory.md` §2。摘要：

| 入口 | 当前行为 | 断 SSE | 关键证据 |
|---|---|---|---|
| `POST /api/auth/logout-all` | `deleteMany({ userId })`；无 AdminAudit；限流 | **否** | `logout-all/route.ts` 13-27 |
| `POST /api/admin/users/[id]/sessions/revoke` | 事务删除目标用户全部 Session + `USER_SESSIONS_REVOKED` 审计 | **否** | `users/[id]/sessions/revoke/route.ts` 38-53 |
| `POST /api/admin/security/revoke-all-sessions` | 事务删除全部 Session + `ALL_SESSIONS_REVOKED` 审计 | **否** | `security/revoke-all-sessions/route.ts` 27-41 |
| TOTP 登录/绑定后的 `revokeOtherAdminSessions` | 删除该管理员除新 Session 外的全部 Session | **否** | `auth/totp.ts` 41-56、107-163 |
| `npm run admin:reset-2fa` | 事务删除 TOTP + 全部 Session + 审计 | **否；独立进程** | `auth/totp.ts` 169-220；`scripts/reset-admin-2fa.ts` 14-18 |
| `npm run admin:revoke-sessions` | 独立进程删除全部 Session | **否；独立进程** | `scripts/revoke-all-sessions.ts` 4-8 |
| Better Auth 普通 sign-out | catch-all 交给 Better Auth，删除当前 Session | **否** | `src/app/api/auth/[...all]/route.ts` 19-28；`RoomForms.tsx` 82-86 |
| Session 自然过期 | 7 天；下次 `getSession` 才失效 | **否；长连接不检查** | `auth.ts` 33-36；`guards.ts` 53-67；心跳只 ping（房间 115-122；对局 152-159） |
| 封禁 | 事务改 status + 删除该用户 Session + 审计；提交后断全部 SSE | **是（唯一已接入）** | `status/route.ts` 46-72；`p4-2-2-1-sse-revocation.test.ts` 189-214、256-302 |

结论：

- **数据库层撤销是完整的**：所有入口都删除 Session，后续 API 会 401；重连也会重新校验（房间 16-18；对局 22-36）。
- **连接层缺口**：除封禁外没有调用 Hub；Hub 没有 `sessionId` 维度；CLI/自然过期跨进程；建连存在 TOCTOU。
- **不是投影泄漏**：SSE 只发信号/版本；客户端收到信号后拉 API，API 会 401/403。影响是继续收信号、占用连接配额，以及违反 `AGENTS.md` “连接必须跟随权限撤销”。

---

## 2. 统一撤销钩子设计（回答第 2 项）

### 2.1 设计原则

1. **一个入口只做一次删除**：所有平台 Session 删除路径下沉到同一 service，避免“某个路由忘了断 SSE”。
2. **先写库，后断连**：只在事务提交成功后调用 Hub；绝不在事务内调用。
3. **精确优先**：能拿到被删 Session ID 就按 ID 断；只有封禁/全量紧急场景才按 `userId`/全体断。
4. **失败不误杀**：删除失败不断连；断连失败不把已成功的撤销变成 500；心跳兜底。
5. **不依赖 Better Auth 内部 Hook 作为主路径**：平台路由大量直接 `prisma.deleteMany`，不会触发 Better Auth `databaseHooks`；主路径必须是平台 service。

### 2.2 新模块与接口

建议新增 `src/platform/auth/session-revocation.ts`（名称可调整）：

```ts
export interface RevocationResult {
  revokedSessions: number;
  sessionIds: string[];
}

export async function revokeUserSessions(input: {
  userId: string;
  actorId?: string;                 // 管理员操作时传；用户自己 logout-all 不传
  audit?: "USER_SESSIONS_REVOKED";  // 可选；写入 AdminAuditLog
  detail?: Record<string, unknown>;
}): Promise<RevocationResult>;

export async function revokeAllSessions(input: {
  actorId?: string;
  audit?: "ALL_SESSIONS_REVOKED";
  detail?: Record<string, unknown>;
}): Promise<RevocationResult>;

export async function revokeOtherSessions(input: {
  userId: string;
  keepToken: string;                // TOTP 场景保留刚签发 Session
  actorId?: string;
  audit?: "ADMIN_TOTP_ENABLED" | "ADMIN_TOTP_VERIFIED";
}): Promise<RevocationResult>;

export async function revokeSessionById(input: {
  sessionId: string;
  reason?: "sign-out" | "admin" | "expiry";
}): Promise<RevocationResult>;
```

实现要点：

1. 事务内先 `findMany({ select: { id: true } })` 拿到被删 Session ID，再 `deleteMany`；审计使用 `writeAdminAudit(..., tx)`。
2. 事务返回 `{ count, sessionIds }`；**只有 `$transaction` resolve 后**才调用：
   ```ts
   roomHub.disconnectSessions(sessionIds);
   gameHub.disconnectSessions(sessionIds);
   ```
3. 审计动作名保持现有值，避免改变 P4-2 审计契约：`USER_SESSIONS_REVOKED`、`ALL_SESSIONS_REVOKED`、`ADMIN_TOTP_ENABLED`、`ADMIN_TOTP_VERIFIED`、`ADMIN_TOTP_RESET`。
4. `logout-all` 不写 AdminAuditLog（保持现状）；service 的 `audit` 可选。
5. 返回 `sessionIds` 仅供同进程断连/测试；**不返回 token**，不写日志。

### 2.3 Hub 扩展

`src/platform/realtime/room-hub.ts` / `game-hub.ts`：

- `RoomListener`/`GameListener` 增加 `sessionId: string`。
- `subscribe(code, userId, sessionId, listener, close)`；更新两个 SSE 路由调用点。
- 新增：
  - `disconnectSession(sessionId): number`
  - `disconnectSessions(sessionIds: Iterable<string>): number`
  - `disconnectAll(): number`（可选；全量紧急/测试用）
- 保留现有 `disconnectUser` / `disconnectRoom` / `disconnectUserEverywhere`；封禁/离房/关房行为不变。
- `publish` 仍只向 active listener 分发；`remove` 仍调用 `close()`；新增方法复用 `remove`，保持“删除 map + 主动 close”。

精确性：

- `disconnectSessions` 只关闭 `sessionId` 命中的 listener；同用户其他 Session 不受影响。
- `disconnectUserEverywhere` 仍用于封禁（该用户全部 Session 已删）。
- `disconnectAll` 只在全量撤销且能接受“误杀并发新建 Session”时使用；默认推荐 `disconnectSessions(ids)`。

### 2.4 具体调用位置

| 入口 | 改为 | 断连策略 | 审计 |
|---|---|---|---|
| `logout-all` | `revokeUserSessions({ userId: current.user.id })` | 按返回 IDs 精确断 | 保持无 AdminAudit |
| `admin/users/[id]/sessions/revoke` | `revokeUserSessions({ userId: id, actorId: current.user.id, audit: "USER_SESSIONS_REVOKED" })` | 按 IDs 精确断 | 同事务审计 |
| `admin/security/revoke-all-sessions` | `revokeAllSessions({ actorId: current.user.id, audit: "ALL_SESSIONS_REVOKED" })` | 按返回 IDs 精确断；如需“全清”可 `disconnectAll` | 同事务审计 |
| TOTP `revokeOtherAdminSessions` | `revokeOtherSessions({ userId, keepToken })` | 按返回 IDs 精确断；保留新 Session 的连接 | 由 `finalizeTwoFactorResponse` 继续写原审计 |
| `admin:reset-2fa` | 保留 `resetAdminTotp`，事务返回 `sessionIds` | **CLI 无法断 Hub**；心跳兜底 | 已有 `ADMIN_TOTP_RESET` |
| `admin:revoke-sessions` CLI | 可复用 `revokeAllSessions`（不传 actor） | **CLI 无法断 Hub**；心跳兜底 | 保持无审计或后续单独决定 |
| Better Auth sign-out | 见 §2.5 | 按当前 `sessionId` 精确断 | 无平台审计（保持） |
| 封禁 | 保留现有 `status` 路由 | `disconnectUserEverywhere`（全部 Session 已删） | 已有审计 |
| 离房/关房 | 不改 | 现有 `disconnectUser`/`disconnectRoom` | 不改 |

### 2.5 Better Auth sign-out 的接入选择

**方案 S1（推荐）：包装 catch-all 的 sign-out 请求。**

- 在 `src/app/api/auth/[...all]/route.ts` 的 `POST` 中识别 `/sign-out`（与现有 `isDirectEmailSignUp` 同样的 path 判断）。
- 请求前用 `getCurrentSession(request.headers)` 取 `sessionId`（失败则不处理）。
- 调用 Better Auth handler；**仅当 `response.ok`** 时调用 `roomHub/gameHub.disconnectSession(sessionId)`。
- 优点：显式、可测、无需全局 Hook；不改变 Better Auth 配置。
- 风险：只覆盖通过平台 HTTP 的 sign-out；内部/未来新增路径可能遗漏。

**方案 S2：`databaseHooks.session.delete.after`。**

- Better Auth 1.7.27 支持 `databaseHooks.session.delete.after`（类型见 `@better-auth/core` init-options 1363-1373）；内部 `deleteSession`/`deleteManyWithHooks` 会为每个被删 Session 触发。
- 优点：覆盖 Better Auth 内部删除路径；不依赖包装路由。
- 风险：
  - 平台直接 `prisma.deleteMany` 不触发，仍需 service；
  - adapter 无真实事务时，删除失败也可能执行 Hook（`@better-auth/core` transaction.mjs 注释 120-121）；需要在 Hook 内再查 Session 是否仍存在，避免误断；
  - 修改 `auth.ts` 属于 P4-2 配置变更，需额外审查。
- 结论：**S1 作为主实现；S2 作为后续可选兜底**，不在首版同时引入。

### 2.6 时序

```text
请求
  → requireUser/requireAdmin（读 DB）
  → service 开启事务
       findMany(session ids)
       deleteMany(sessions)
       optional writeAdminAudit(tx)
    提交
  → 返回 { revokedSessions, sessionIds }
  → roomHub.disconnectSessions(ids)
  → gameHub.disconnectSessions(ids)
  → HTTP 200
```

- 事务提交前失败：Session 仍有效；不断连；返回错误。
- 审计失败：事务回滚；不断连。
- 提交后、断连前进程崩溃：Session 已失效，连接可能残留；心跳在下一周期关闭；API 已 401。可接受。
- 断连调用抛错：Hub 方法应内部 catch 并返回数量；若仍抛错，service 捕获并记录事件（不含 token），HTTP 仍返回成功；心跳兜底。

### 2.7 单实例与跨进程

- 同进程：service 直接 import `roomHub/gameHub` 单例；即时断。
- CLI：`admin:reset-2fa`、`admin:revoke-sessions` 在独立进程，**不能**调用 Web 进程 Hub；只能删除 Session，由心跳续验关闭（§3.4）。
- 不引入 Redis/队列/内部 HTTP 回调；不增加第二个真相源。
- 单实例假设保持不变。

### 2.8 是否需要 Session 版本号/代际号

**首版不需要。** 理由：

- 心跳续验直接查 `Session` 是否仍存在、`expiresAt` 是否过期、`User.status` 是否 ACTIVE；这已经是数据库真相，不需要额外 epoch。
- 版本号/代际号需要 schema 迁移，并要求所有 Session 创建/刷新/删除路径维护；CLI 仍要靠轮询才能让运行中进程知道，不能实现“即时跨进程”。
- 只有未来要求“多实例 + 即时撤销”或“完全不查库”时，才考虑 `User.sessionEpoch` 或 Redis pub/sub；那需要单独 ADR、迁移和多实例假设批准，不在本次范围。

---

## 3. 建连续验的目标、流程与边界（回答第 3 项）

### 3.1 定义

- **建连续验**：SSE 连接建立时，在 Hub 订阅之后、发送 `ready` 之前，再做一次 Session + 成员/玩家校验；一次性，不是周期性。
- **心跳续验**：长连接存续期间，低频检查 Session 是否存在/过期、用户是否 ACTIVE；默认 60 秒一次，**不是每 15 秒查库**。
- **敏感事件/写操作前校验**：所有 HTTP API 已经由 `requireUser/requireRegistered/requireAdmin` 每次鉴权；SSE 只发信号，不需要每个事件查库。

### 3.2 建连流程（房间与对局共用原则）

以房间为例（对局把成员校验换成 `getGameAccess`/`getPersistentGameAccess`）：

1. `requireUser`（`getCurrentSession`：Session 存在 + 未过期 + User ACTIVE）——保留现有 401 快速失败。
2. `requireRoomMember`——保留现有 404/403。
3. 连接上限检查（全局/房间/每用户）。
4. 创建 `ReadableStream`、设置 cleanup/close/send。
5. **先 `subscribe(code, userId, sessionId, ...)`**，登记 listener；**此时不发 `ready`**。
6. **二次校验**：
   - `validateStreamSession(sessionId)`：查 `Session` 是否存在、未过期、`User.status === ACTIVE`；
   - 再查成员/玩家关系（`requireRoomMember` / `getGameAccess` / `getPersistentGameAccess`）。
   - 任一失败：`unsubscribe()` + `close()`；不发送 `ready`。
7. 二次校验通过：发送 `ready`，启动 15 秒 ping 与 60 秒续验。
8. 客户端收到 `ready` 后按 T-024 逻辑对账。

**终态处理（必须保留现有语义）：**

- 初始校验时房间已 `CLOSED`：保持现有行为——发 `ready` + `room.closed` 后关闭，不订阅（房间 92-100 行）。
- 初始校验时对局已 `FINISHED`：保持现有行为——发 `ready` + `game.updated(FINISHED)` 后关闭，不订阅（对局 108-116、125-133 行）。
- 初始校验后、二次校验时发现房间已 `CLOSED` 或对局已 `FINISHED`：先 unsubscribe，再按客户端已理解的顺序发 `ready` + 终态事件并关闭；不要只 close，否则客户端只能等重连探测。
- 二次校验时发现成员/玩家关系已丢失：直接 close，不发 `ready`；客户端重连得到 403/404，再由 T-024 探测清理。
- `requireRoomMember` 不拒绝 `CLOSED`（`rooms/service.ts` 432-458 行），所以二次校验必须显式检查 `room.status`；`getGameAccess`/`getPersistentGameAccess` 的 `finished` 也要显式检查。

### 3.3 TOCTOU 关闭论证

关键顺序是 **subscribe → 二次校验 → ready**，而不是“校验 → subscribe”。

| 撤销发生时刻 | 结果 |
|---|---|
| 初始校验前 | 初始 `requireUser`/成员校验失败，直接 401/403/404，不建流 |
| 初始校验后、subscribe 前 | 二次校验会失败（Session/成员已删），`unsubscribe + close`，不发 `ready` |
| subscribe 后、二次校验前 | 撤销方 `disconnectSession` 能看到 listener 并 close；二次校验也会失败；`send` 检查 `closed` |
| 二次校验后、ready 前 | 撤销方 close 已执行；`send("ready")` 检查 `closed`，不会发 |
| ready 后 | 撤销方 close；客户端重连 401/403 |

因此不存在“listener 已存在但撤销方看不到”的窗口：subscribe 先于最终校验，ready 最后发。撤销方要么在 subscribe 前完成（二次校验失败），要么在 subscribe 后完成（Hub 能断）。这就是建连续验关闭 TOCTOU 的核心。

实现注意：

- `close()` 必须幂等（现有路由已有 `closed` 标志）。
- 二次校验是 async；`subscribe` 后、await 期间如果 `close` 被调用，后续 `send` 必须 `if (closed) return`。
- 二次校验失败时不要发送错误 JSON（HTTP 已是 200）；关闭流后由客户端重连得到 401/403，再由 T-024 探测处理。
- 如果二次校验的 DB 查询本身失败（SQLite busy/故障），**不要**当作撤权关闭；记录错误并允许连接继续（或最多重试一次），避免 DB 抖动误杀所有 SSE。权限撤销仍有心跳兜底。

### 3.4 心跳续验

- 15 秒 `: ping` 保持不变（代理/客户端保活）。
- 新增 `STREAM_SESSION_REVALIDATE_MS = 60_000`（常量可配置；建议 60 秒，不建议 15 秒）。
- 每 60 秒执行一次轻量查询：
  ```ts
  prisma.session.findUnique({
    where: { id: sessionId },
    select: {
      expiresAt: true,
      userId: true,
      user: { select: { status: true } },
    },
  });
  ```
- 判定：
  - `null` → Session 已删（logout-all/撤销/TOTP reset/CLI）→ close。
  - `expiresAt <= now` → 过期 → close。
  - `user.status !== "ACTIVE"` → 封禁（即使 status 路由漏断）→ close。
  - Session 被刷新（`updateAge` 延长 `expiresAt`）→ 以 DB 最新值为准，不因本地缓存的旧过期时间误关。
- **不需要**每 60 秒查成员/玩家关系：离房、关房、封禁已有主动断连；建连续验已关闭接入竞态。未来若增加“踢出”功能，必须复用 `disconnectUser`/`disconnectSession`，不能只改 DB。
- 查询失败处理：
  - 单次失败：记录事件，跳过本次；连接继续。
  - 连续 3 次失败（约 3 分钟）：close 并记录；避免在无法确认权限时无限期保留。
  - 不做“失败即全断”，避免 DB 抖动导致所有 SSE 掉线。
- 成本：
  - 500 连接 / 60 秒 ≈ **8.3 QPS** 单行索引读；SQLite WAL 下可接受，但需 P4-4/专项短测确认。
  - 若 30 秒一次 ≈ 16.7 QPS；不作为默认，除非测量证明余量充足。
- “建连续验不等于每 15 秒查库”：15 秒只写 ping；60 秒才查一次 Session；成员/玩家关系只在建连时查。

### 3.5 控制事件（可选，不纳入首版必需）

- 可以在 close 前发送 `auth.revoked` / `permission.revoked`，让客户端不自动重连、直接跳登录/清状态。
- 当前客户端没有监听该事件（T-024 只处理 `ready`/`room.*`/`game.updated`/`onerror`）；新增需要 play UI 配合，属于跨团队改动。
- 首版建议：**只 close，不新增事件**；客户端重连 401/403 已有处理路径。若后续要更快的 UI 反馈，再单独提案。

---

## 4. 涉及文件、模块与潜在副作用（回答第 4 项）

| 文件/模块 | 改动 | 风险/副作用 |
|---|---|---|
| `src/platform/auth/session-revocation.ts`（新增） | 统一撤销 service；事务内删除 + 可选审计；提交后断 Hub | 新模块；需避免 import 循环（不要 import guards） |
| `src/platform/realtime/room-hub.ts` | listener 增加 `sessionId`；`subscribe` 签名；`disconnectSession(s)` | 所有调用点需同步；旧测试需更新 |
| `src/platform/realtime/game-hub.ts` | 同上 | 同上 |
| `src/app/api/rooms/[code]/stream/route.ts` | 传 `sessionId`；subscribe 后二次校验；60 秒续验 | 建连多 1-2 次 DB 查询；响应时序变化 |
| `src/app/api/games/[gameId]/stream/route.ts` | 同上；PERSISTENT/QUICK 分支都要覆盖 | 长期/快速游戏都受影响；QUICK 回归必须跑 |
| `src/app/api/auth/logout-all/route.ts` | 改用 service；按 IDs 断连 | 响应形状不变；限流不变 |
| `src/app/api/admin/users/[id]/sessions/revoke/route.ts` | 改用 service；保留审计 | 管理 API 契约不变 |
| `src/app/api/admin/security/revoke-all-sessions/route.ts` | 改用 service；按 IDs 断连 | 全量撤销可能涉及大量连接；需测 |
| `src/platform/auth/totp.ts` | `revokeOtherAdminSessions` 返回/使用被删 IDs；`resetAdminTotp` 返回 IDs | TOTP 登录/绑定/重置回归 |
| `src/app/api/auth/[...all]/route.ts` | 包装 sign-out（S1） | 只影响 `/sign-out`；需确保不改变 Better Auth 响应 |
| `src/app/api/admin/users/[id]/status/route.ts` | 可保留现有实现，或改为 service + `disconnectUserEverywhere` | 封禁行为不能回退；审计不能变 |
| `src/platform/auth/guards.ts` 或新校验模块 | `validateStreamSession(sessionId)` 轻量查询 | 不改变 `requireUser` 契约；避免把 Cookie 解析放进心跳 |
| `src/platform/auth/constants.ts` 或 realtime 常量 | `STREAM_SESSION_REVALIDATE_MS` | 便于测试注入/调参 |
| `scripts/revoke-all-sessions.ts` / `scripts/reset-admin-2fa.ts` | 文档说明跨进程延迟；不尝试调用 Hub | 不能假装即时 |
| `tests/integration/*` | 扩展/新增撤销、TOCTOU、心跳、CLI、sign-out 测试 | 测试量增加；需 fake timers |
| `docs/verification/p4-2-2-1-sse-revocation.md` / 新验收文档 | 实施后更新证据 | 不能在提案阶段写成已实现 |

明确不变：

- 登录/注册/游客/TOTP 绑定/恢复码/管理员权限矩阵/限流阈值/Cookie 属性不变。
- API 响应 envelope 不变；SSE `ready`/事件字段不变。
- 房间 `LOBBY → IN_GAME → FINISHED → CLOSED`、长期游戏状态机、投影契约不变。
- 不新增依赖；不新增 schema/migration；不改 `package.json`。
- 不改 `src/games/**` 规则实现、`src/app/**` 页面 UI（sign-out 包装在 API 层；客户端控制事件不在首版）。

---

## 5. 测试矩阵（回答第 5 项）

> 现有覆盖见 inventory §5；以下“现有”列只列真实存在的断言，不把“测试文件存在”当作覆盖。

| # | 场景 | 断言 | 现有覆盖 |
|---|---|---|---|
| 1 | Hub 按 Session 精确断连 | 同用户两个 Session 连接；断一个，另一个仍收事件；计数正确 | 无 |
| 2 | Hub 全量断连/用户全断 | `disconnectSessions`/`disconnectUserEverywhere` 计数与 map 清理 | 部分：`room-hub.test.ts` 1-40（仅隔离/计数） |
| 3 | `logout-all` 后 SSE | 已连接流关闭；`roomHub/gameHub` 计数归零；重连 401 | `auth.test.ts` 114-132 仅 Session 计数 |
| 4 | 管理员单用户撤销 | 目标用户房间/对局流关闭；其他用户不受影响；审计 `USER_SESSIONS_REVOKED` | 无 SSE 断言 |
| 5 | 管理员全量撤销 | 所有房间/对局流关闭；管理员自己的流也关闭；审计 `ALL_SESSIONS_REVOKED`；重连 401 | 无 |
| 6 | TOTP 绑定/登录撤销旧 Session | 旧 Session 的 SSE 关闭；新 Session 的 SSE 保持；旧 Cookie API 401 | `p4-2-3` 221-278 仅 Session/API |
| 7 | `admin:reset-2fa` CLI | 删除后，旧 SSE 在续验周期内关闭；重连 401；审计 `ADMIN_TOTP_RESET` | `p4-2-3` 410-426 仅 Session/API |
| 8 | `admin:revoke-sessions` CLI | 同上；全量 Session 删除 | 无 |
| 9 | Better Auth sign-out | 当前 Session 的 SSE 关闭；其他 Session 保持；重连当前 Cookie 401 | 无 |
| 10 | 自然过期 | 将 `expiresAt` 改为过去；心跳续验关闭；重连 401 | 无 |
| 11 | 建连 TOCTOU：Session 撤销 | 在初始校验后、subscribe 前/后删除 Session；断言不留下 listener、不发 ready、计数 0 | 无 |
| 12 | 建连 TOCTOU：离房/关房/封禁 | 并发离房/关房/封禁与建连；断言不留下订阅、计数归零 | 无 |
| 13 | 多标签同一 Session | 撤销后两个标签的连接都关闭 | 无 |
| 14 | 多 Session 同用户 | `logout-all`/用户撤销断全部；TOTP/sign-out 只断被删 Session | 无 |
| 15 | 心跳 DB 瞬时失败 | 1-2 次失败连接保持；连续 3 次关闭；记录事件 | 无 |
| 16 | 心跳成功 | Session 存在/未过期/ACTIVE 时连接保持，不误断 | 无 |
| 17 | 连接上限 | 撤销后计数释放；新连接可建立；每用户/房间/全局上限不变 | 部分：rooms-api 118-143；game-api 330-364；常量测试 |
| 18 | 离房/关房/封禁回归 | 现有 5 项 SSE 撤销测试保持通过 | 是：`p4-2-2-1` 138-302 |
| 19 | 客户端重连 401/403 | 服务端 close 后 EventSource 重连，客户端探测并跳登录/清状态 | 客户端单测 `sse-client-sync` 104-123；无服务端端到端 |
| 20 | 审计无秘密 | 新增/变更审计 detail 不含 token、Cookie、Session 内容 | 现有审计测试；需扩展 |
| 21 | 500 连接续验成本 | 每 60 秒查询次数 ≈ 连接数/60；无 10 分钟压力测试 | 无；P4-3 5 连接脚本也缺（`p4-3-1` 95-100） |

测试实现建议：

- 用 `vi.useFakeTimers()` 推进 60 秒续验；把间隔导出为常量，避免测试等真实 60 秒。
- TOCTOU 用 `vi.spyOn` 包装 `requireRoomMember`/`getGameAccess` 或 `validateStreamSession`，在首次读取后、subscribe 前执行撤销；不要在生产代码加测试钩子。
- 现有测试通过直接调用 route handler + `ReadableStream` reader，不需要启动 HTTP 服务器；新增测试沿用。
- CLI 测试直接调用 `resetAdminTotp`/`revokeAllSessions` service，再用 fake timers/手动调用续验函数验证；不启动独立进程。
- 500 连接成本用本机脚本/手工，不做 10 分钟压测；P4-4 再验证真实 Caddy。

---

## 6. 对 P4-2 现有权限体系的影响与重新验收范围（回答第 6 项）

### 6.1 会变的行为

- Session 撤销后，已建立的房间/对局 SSE 会主动关闭（同进程即时；CLI/过期最多约 60 秒）。
- 建连多一次最终校验；撤销/离房/关房与建连并发时不再留下订阅。
- Hub listener 增加 `sessionId`；`subscribe` 签名变化（内部 API）。
- Better Auth sign-out 后，当前 Session 的 SSE 关闭。
- TOTP 旧 Session 撤销后，旧 SSE 关闭；新 Session 保留。

### 6.2 不变的行为

- 登录/注册/游客/TOTP 绑定/恢复码/管理员权限矩阵/限流阈值/Cookie 属性。
- API 响应 envelope；SSE 事件字段；连接上限；房间/游戏生命周期；投影契约。
- 封禁仍然即时断全部；离房/关房仍然按现有语义断连。
- 审计动作名与敏感字段约束不变。

### 6.3 是否需要重新验收

**是。** 本次触及 P4-2 冻结的认证/权限/SSE 撤销范围，且修改 Hub 公共能力与建连时序。实施后至少：

1. `npm run verify`（当前基线 35 文件 / 179 项）通过；
2. P4-2 重点 31 项回归（`p4-2-final-acceptance.md` 18-29）通过；
3. 新增 §5 定向测试通过；
4. 手工/脚本验证：多标签、logout-all、管理员单用户撤销、全量撤销、TOTP 绑定/重置、CLI、自然过期、建连并发；
5. 500 连接/60 秒续验成本的测量记录（本机；不替代 P4-4）；
6. 更新 `p4-2-2-1-sse-revocation.md` 或新增验收文档，重新冻结 P4-2；
7. P4-4 真实 Caddy/SSE/重启验证仍单独进行，不能用本机测试替代。

### 6.4 批准门槛

- 总设计师批准提案与实施范围；
- 明确 60 秒 CLI/过期延迟是否可接受（若不接受，需要 DB epoch/Redis 或更高频轮询，成本和风险上升）；
- 明确是否接受“只 close、不发 `auth.revoked` 控制事件”（首版建议接受）；
- 实施前不在 `BOARD.md` 外承诺排期；本轮只交付文档。

---

## 7. 更小改动方案对比与推荐（回答第 7 项）

### 7.1 方案对比

| 方案 | 改动 | 撤销延迟 | 覆盖 | 成本/风险 | 迁移/依赖 |
|---|---|---|---|---|---|
| **A. 统一撤销 service + Hub sessionId + 建连二次校验 + 60s 心跳** | 新增 service；改 2 个 Hub、2 个 stream、4 个撤销入口、TOTP、sign-out；测试 | 同进程即时；CLI/过期 ≤60s | SSE-01 同进程即时 + 跨进程有界；SSE-03 关闭 | 中；触及 P4-2；Hub 签名变化；需重新验收 | 无迁移、无新依赖 |
| **B. 仅建连二次校验 + 60s 心跳** | 只改 2 个 stream + 1 个校验函数；不改撤销入口/Hub | 同进程/CLI/过期都 ≤60s | SSE-01 有界；SSE-03 关闭 | 低；不精确、不即时；仍需 P4-2 验收 | 无迁移、无新依赖 |
| **C. 仅客户端处理（T-024 已完成）** | 不改服务端 | 不关闭连接；只在下一次 API/重连时发现 | 不能关闭旧连接；不满足“连接跟随权限撤销” | 极低 | 无 |
| **D. Session 代际号/版本号 + DB 轮询（或 Redis）** | 迁移字段；所有 Session 创建/刷新/删除路径维护；SSE 比较 epoch；Redis 版引入多实例 | 轮询周期；Redis pub/sub 可即时 | 多实例/跨进程；覆盖最全 | 高；迁移、所有路径、多实例假设；与单实例约束冲突 | 需要 ADR/迁移/依赖 |

### 7.2 推荐

**推荐 A（完整方案）**，理由：

- `AGENTS.md` 要求“连接必须跟随权限撤销”；A 对同进程撤销是即时，对 CLI/过期是有界 60 秒，且不引入 Redis/迁移。
- A 的建连顺序（subscribe → 二次校验 → ready）真正关闭 TOCTOU；B 也能关闭 TOCTOU，但撤销仍要等心跳，且无法精确到 Session。
- A 不改变事件 payload/API 形状；客户端 T-024 已能处理 close 后的 401/403，不需要 play UI 改动。
- 成本可控：新增一个 service、两个 Hub 方法、两个 stream 流程；测试量增加但可复用现有 SSE route 测试模式。

**B 作为降级/首期方案**：如果总设计师要求最小改动、且接受“同进程撤销也有最多 60 秒延迟”，可以先做 B；但 B 仍需要 P4-2 重新验收，且后续做 A 时还要再改一次 Hub/入口，整体成本不一定更低。

**C 只能作为补充**：T-024 已做，但不能替代服务端关闭。

**D 暂不做**：当前单实例、无多实例计划；引入 epoch/Redis 会扩大范围，违反轻量标准。只有未来多实例或“CLI 必须即时”时再单独提案。

### 7.3 分期建议（如批准 A）

1. **A1**：Hub `sessionId` + `disconnectSession(s)` + 单元测试。
2. **A2**：统一撤销 service；迁移 `logout-all`、管理员单用户撤销、全量撤销、TOTP；测试。
3. **A3**：两个 stream 的 subscribe → 二次校验 → ready；TOCTOU 测试。
4. **A4**：60 秒心跳续验；CLI/过期测试；DB 失败策略。
5. **A5**：sign-out 包装；完整 P4-2 回归；更新验收文档；重新冻结。

每一步都可独立回滚；A1-A2 不改变建连时序，A3 是行为变化点，A4 是跨进程兜底。

---

## 8. 风险与开放问题

| 项 | 说明 | 建议 |
|---|---|---|
| CLI/过期 60 秒延迟 | 是否满足“连接跟随权限撤销”的产品/安全预期 | 需总设计师确认；若不接受，考虑更高频轮询（成本上升）或 D |
| 500 连接 DB 负载 | 60 秒一次 ≈ 8.3 QPS；SQLite 单行索引读 | 本机测量 + P4-4 实测；不默认 30 秒 |
| 精确 vs 用户全断 | 按 Session 断需要 Hub 改造；按用户断会误伤其他设备 | 推荐精确；封禁才用全断 |
| Better Auth Hook vs 包装 | S1 显式但只覆盖 HTTP sign-out；S2 通用但全局风险 | 首版 S1；S2 后续评估 |
| 审计范围 | `logout-all` 不写 AdminAudit；管理员撤销写 | 保持现状；不扩大审计内容 |
| 心跳 DB 故障 | 瞬时失败不应全断 | 连续 3 次失败才关闭；记录事件 |
| 游客升级旧 SSE | `guest-migration` 不关旧匿名连接（T-014 SSE-07） | 本提案不解决；单独任务/测试 |
| SSE 全局 500 | 房间/对局各自 500，合计可达 1000（T-014 SSE-08） | 本提案不改；另议 |
| 控制事件 | 客户端未监听 `auth.revoked` | 首版只 close；需要更快 UI 反馈时再提案 |
| 测试环境 | fake timers 与 ReadableStream 组合可能复杂 | 先导出可注入的续验函数；避免生产测试钩子 |

---

## 9. 结论

- **问题定位**：Session 删除的数据库路径完整，缺口在连接层：撤销入口不触达 Hub、Hub 无 `sessionId`、建连有 TOCTOU、CLI/过期无兜底。
- **推荐方案 A**：统一撤销 service + Hub 精确断连 + subscribe 后二次校验 + 60 秒心跳续验；同进程即时，跨进程/过期有界，关闭 TOCTOU，无迁移/无新依赖。
- **更小方案 B**（仅建连续验 + 心跳）可作为降级；C 只是补充；D 暂不引入。
- **必须重新验收 P4-2**；本轮只写提案与盘点，不改代码、不跑测试、不改数据库、不连 VPS、不 commit/push。
