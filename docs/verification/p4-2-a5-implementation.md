# P4-2 A5 HTTP sign-out 包装实施记录

> 日期：2026-11-26
> 状态：**A5 HTTP sign-out 本机实现与验证完成；P4-2 最终重新验收尚未通过；play 保持 404**
> 范围：仅 `POST /api/auth/sign-out` 包装；不包含 CLI 撤销、自然过期、T-029
> 不包含：生产部署、VPS、migration、schema、A1–A4 语义变更

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/app/api/auth/[...all]/route.ts` | 包装 `/sign-out`：请求前取 sessionId；Better Auth 成功（`response.ok`）后按 sessionId 精确断连；响应原样返回 |
| `src/platform/auth/session-revocation.ts` | 新增 `revokeSessionById({ sessionId })`：事务内 findMany/deleteMany；提交后断连；0 行仍按传入 ID 断连 |
| `tests/integration/p4-2-a5-signout.test.ts`（新增） | 7 个定向测试 |
| `docs/team/platform/STATUS.md` | 进度、验证、未验证项 |
| `docs/team/platform/MEMORY.md` | 长期事实：sign-out 包装、静态检查例外 |

未修改：A1 精确断连、A2 四个撤销入口、A3 建连续验、A4 心跳、CLI、schema、migration、依赖、UI。

---

## 2. sign-out 处理

### 2.1 成功

1. 判断路径是否为 `/sign-out`（含尾部斜杠规范化）。
2. 请求前 `getCurrentSession(request.headers)` 取 `sessionId`；失败不影响 sign-out。
3. 调用 Better Auth handler。
4. 仅当 `response.ok` 且拿到 `sessionId` 时调用 `revokeSessionById({ sessionId })`。
5. 返回 Better Auth 原始 `Response`，不改状态码、响应体、Set-Cookie。

`revokeSessionById`：

- 事务内 `findMany` / `deleteMany` 该 `Session.id`；
- 事务提交后才调用 `roomHub.disconnectSessions` / `gameHub.disconnectSessions`；
- 若 Better Auth 已删除该行（0 行），仍按传入 `sessionId` 断连；
- 只按 `id` 操作，不触碰同用户其他 Session。

### 2.2 失败/重复/无效

- Better Auth handler 返回非 2xx：不调用 service，不断连；响应原样返回。
- 重复 sign-out：Session 已不存在时 `getCurrentSession` 返回 null；不做精确断连；Better Auth 响应原样返回；不报 500。
- Session 过期/无效：同上；SSE 仍由 A4 60 秒心跳关闭。
- SSE 已断开：service 按 sessionId 断连找不到 listener，返回 0；不报错。
- service 事务失败：route 吞掉清理异常并记录 `signout_revocation_failed`，不把 sign-out 变成失败；A4 心跳兜底。

### 2.3 精确隔离

`revokeSessionById` 只按 `sessionId` 断连；同用户另一个 Session 的 listener 不受影响。测试中：
- Session 1 sign-out 后，Session 2 的连接仍在并继续收到 `room.updated`；
- Session 1 的房主/对局连接关闭。

---

## 3. 7 项测试结果

文件：`tests/integration/p4-2-a5-signout.test.ts`，**7/7 通过**。

| # | 场景 | 结果 | 证据 |
|---|---|---|---|
| 1 | 正常 sign-out：当前 Session 的房间 + 对局 SSE 立即关闭 | 通过 | 两个 Hub 计数 0；Session 计数 0；Set-Cookie 非空；timer 0 |
| 2 | 同用户其他 Session 保持连接 | 通过 | 只断 Session 1；Session 2 仍收到 `room.updated` |
| 3 | 重复 sign-out | 通过 | 第二次状态 <500；Session 2 仍连接；不报 500 |
| 4 | 无效或已过期 Session | 通过 | 无 cookie / 过期 Session 均 <500；过期 SSE 留给 A4/取消清理 |
| 5 | Better Auth sign-out 失败（mock 500） | 通过 | 响应 500；SSE 仍连接；Session 仍存在 |
| 6 | SSE 已断开时 sign-out | 通过 | 响应 200；计数保持 0；无异常 |
| 7 | listener 计数与心跳 timer 清理 | 通过 | sign-out 后计数 0；`getTimerCount()` 0；Session 0 |

说明：第 4 项中过期 Session 的 SSE 不会由 A5 即时断开（`getCurrentSession` 返回 null），由 A4 心跳或连接关闭负责；这不是 A5 扩大范围。

---

## 4. 静态检查：所有 Session 撤销入口

命令（只读）：

```text
grep session.deleteMany / session.delete in src, scripts
```

结果：

| 位置 | 类型 | 说明 |
|---|---|---|
| `src/platform/auth/session-revocation.ts` | 统一 service | `revokeUserSessions` / `revokeAllSessions` / `revokeOtherSessions` / `revokeSessionById` 的事务删除点 |
| `src/app/api/auth/logout-all/route.ts` | HTTP | 已使用 `revokeUserSessions` |
| `src/app/api/admin/users/[id]/sessions/revoke/route.ts` | HTTP | 已使用 `revokeUserSessions` |
| `src/app/api/admin/security/revoke-all-sessions/route.ts` | HTTP | 已使用 `revokeAllSessions` |
| `src/platform/auth/totp.ts` `revokeOtherAdminSessions` | HTTP 包装调用 | 已使用 `revokeOtherSessions` |
| `src/app/api/auth/[...all]/route.ts` sign-out | HTTP | 已使用 `revokeSessionById` |
| `src/app/api/admin/users/[id]/status/route.ts:53` | 例外：封禁 | 事务内删除该用户全部 Session，随后 `disconnectUserEverywhere`；封禁语义是全员全断，不是单 Session 管理；本轮未改 |
| `src/platform/auth/totp.ts:195` | 例外：CLI `resetAdminTotp` | 独立进程，无法调用 Hub；依赖 A4 心跳 |
| `scripts/create-admin.ts:47` | 例外：CLI 建管理员 | 清除创建过程产生的 Session；CLI，无 Hub |
| `scripts/revoke-all-sessions.ts:5` | 例外：CLI 全量撤销 | 独立进程；依赖 A4 心跳 |

Better Auth 内部 sign-out 删除 Session 属于框架内部；A5 包装在 HTTP 成功后补精确断连。

结论：**`src/app/api/**` 中除封禁外，没有直接 `session.delete`；HTTP Session 管理入口已复用统一 service。** CLI/封禁/Better Auth 内部为明确例外。

---

## 5. P4-2 重点项核对

`docs/verification/p4-2-final-acceptance.md` 重点 7 文件 / 31 项：

```text
p4-2-2-1-sse-revocation
p4-2-3-admin-totp
p4-2-4-2-admin-rate-limit
p4-2-6-room-level-rate-limit
p4-2-2-permission-matrix
persistent-submission
persistent-view
```

结果：**7 文件 / 31 项通过**。

全量：

```text
npm.cmd run verify
lint 通过
typecheck 通过
40 个测试文件 / 228 项通过
build / standalone 通过
```

P4-2 重点项状态：

- 管理员 TOTP 绑定、旧 Session 撤销、恢复码一次性：通过（p4-2-3）。
- 管理端点 429/Retry-After、管理员隔离：通过（p4-2-4-2）。
- SSE 离房/关房/封禁撤销：通过（p4-2-2-1）；A3/A4/A5 新增覆盖未回归。
- 游客/长期游戏权限、投影不泄漏：通过（permission-matrix、persistent-*）。
- `logout-all` / room close / leave 限流：通过（全量既有测试）。
- 生产 Cookie/CSP/HTTPS、真实 Caddy/SSE/重启：仍属 P4-4，未在本轮验证。

测试前创建 `docs/team/locks/test.lock`，完成后已删除（`Test-Path` 为 false）。

---

## 6. 剩余风险 / 未验证

- **CLI 撤销、自然过期仍依赖 A4 60 秒心跳**，不是即时断连；A5 只覆盖 HTTP sign-out。
- A5 只包装 `/sign-out`；其他 Session 管理入口未扩大。
- `getCurrentSession` 在 sign-out 前失败时无法精确断连；sign-out 仍成功，A4 兜底。
- `revokeSessionById` 事务失败时 route 不把 sign-out 变失败；此路径未单独注入测试（A4 兜底）。
- Better Auth 失败测试用 `auth.handler` mock 500；未做真实网络/框架异常注入。
- 未做真实浏览器/Caddy/VPS/重启验证；P4-4 仍需实测。
- 未改 schema/migration、未新增依赖、未 commit/push、未部署、未连生产、未读 `.env`/密钥。

---

## 7. 结论

A5 已把 HTTP sign-out 接到统一撤销 service：

- 成功时按 sessionId 精确断连；
- 失败/重复/无效时不提前断连、不报 500；
- 同用户其他设备不受影响；
- 事务提交后才断连；
- listener/timer 清理有测试。

P4-2 最终重新验收尚未通过；本轮不宣称安全收尾完成。
