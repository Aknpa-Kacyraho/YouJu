# P4-3 P0 结构化 JSON logger + requestId 实施记录

> 日期：2026-11-26
> 状态：**P0 本机实现与验证完成；P1/P2 未做；未改 Caddy/VPS/生产；play 仍 404**
> 范围：`src/lib/logger.ts`、`x-request-id`、方案 §1.5 的 15 处 `console.error` 迁移
> 不包含：P1 健康检查/全量 42 route 请求日志/SSE 5 连接脚本；P2 告警/轮转/飞书/ALS；T-029 之外未要求的功能

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/lib/logger.ts`（新增） | 零依赖 JSON logger；级别过滤、允许列表、denylist、值级脱敏、`safeError`、`createLogger` |
| `src/lib/request-id.ts`（新增） | `newRequestId` / `normalizeRequestId` / `requestIdFromHeaders` |
| `src/proxy.ts` | 每个请求生成 `x-request-id`，写上游请求头与响应头；覆盖 next/rewrite/redirect/notFound |
| `src/instrumentation.ts` | `onRequestError` 记录未处理服务端错误；只读 requestId/route/method/error，不含 Cookie/body |
| `src/lib/api.ts` | `apiError` 可选 `requestId/route/method/durationMs` 上下文；未预期错误迁移到 logger |
| `src/app/api/auth/guest/route.ts` | `guest_name_update_failed` 迁移，带 requestId |
| `src/app/api/auth/register/route.ts` | 5 处邀请/注册错误迁移，带 requestId；不记录邮箱/邀请码 |
| `src/platform/auth/totp.ts` + 2 个 verify route | `admin_totp_post_auth_failed` 迁移；verify route 传入 requestId |
| `src/platform/engine/definitions.ts` | 4 处游戏状态/投影错误迁移；只带 gameType |
| `src/platform/persistent/create-game.ts` | `persistent_game_create_failed` 迁移；只带 gameType |
| `src/platform/persistent/settlement/settle.ts` | `settle_fail_transition_failed` 迁移；只带 gameId/dayNumber/errorCode |
| A2–A5 新增日志（额外迁移） | `session-revocation.ts`、`session-heartbeat.ts`、`stream-access.ts`、两个 stream route、auth catch-all signout |
| 测试 | `tests/unit/logger.test.ts`、`tests/unit/request-id.test.ts`、`tests/integration/request-id-proxy.test.ts`、`tests/integration/p4-3-p0-request-id.test.ts` |
| 文档 | `STATUS.md`、`MEMORY.md`、本文件 |

未改：API 响应 envelope、认证/权限/SSE 撤销语义、schema、migration、依赖、Caddy、UI、个人站。

---

## 2. 15 处迁移映射

| # | 文件:行 | 事件 | requestId |
|---|---|---|---|
| 1 | `src/lib/api.ts:112` | `unhandled_api_error` | 可选 context；P0 现有调用不传，P1 wrapper 再补 |
| 2 | `src/app/error.tsx:14` | `app_error` | **客户端组件**，保留浏览器 console，不 import 服务端 logger |
| 3 | `src/app/api/auth/guest/route.ts:73` | `guest_name_update_failed` | 是（`x-request-id`） |
| 4 | `src/app/api/auth/register/route.ts:80` | `invite_release_failed` | 是 |
| 5 | `src/app/api/auth/register/route.ts:100` | `invite_consume_failed` | 是 |
| 6 | `src/app/api/auth/register/route.ts:110` | `signup_succeeded_without_user_id` | 是（warn） |
| 7 | `src/app/api/auth/register/route.ts:128` | `invite_consume_failed_after_exception` | 是 |
| 8 | `src/app/api/auth/register/route.ts:139` | `invite_release_failed` | 是 |
| 9 | `src/platform/auth/totp.ts:162` | `admin_totp_post_auth_failed` | 是（verify route 传入；直接调用可为空） |
| 10 | `src/platform/engine/definitions.ts:55` | `game_state_create_failed` | 否（引擎层无请求上下文） |
| 11 | `src/platform/engine/definitions.ts:74` | `game_state_parse_failed` | 否（同上） |
| 12 | `src/platform/engine/definitions.ts:94` | `game_runtime_status_invalid` | 否（同上） |
| 13 | `src/platform/engine/definitions.ts:114` | `game_projection_failed` | 否（同上） |
| 14 | `src/platform/persistent/create-game.ts:197` | `persistent_game_create_failed` | 否（service 无 request） |
| 15 | `src/platform/persistent/settlement/settle.ts:445` | `settle_fail_transition_failed` | 否（结算 service 无 request） |

### 额外迁移（A2–A5 新增日志）

| 文件:行 | 事件 | requestId |
|---|---|---|
| `src/app/api/auth/[...all]/route.ts:58` | `signout_revocation_failed` | 是 |
| `src/platform/auth/session-revocation.ts:63,69` | `session_revocation_*_hub_failed` | 否（service 无 request） |
| `src/platform/realtime/stream-access.ts:58,87,127` | `sse_*_revalidation_failed` | 否（helper 无 request） |
| `src/platform/realtime/session-heartbeat.ts:65,70` | `sse_session_heartbeat_*_disconnect_failed` | 否（helper 无 request） |
| `src/app/api/rooms/[code]/stream/route.ts:127,135` | `sse_session_heartbeat_failed[_limit]` | 是 |
| `src/app/api/games/[gameId]/stream/route.ts:143,151` | `sse_session_heartbeat_failed[_limit]` | 是 |

### 剩余 `console.error`

- `src/app/error.tsx:14`：客户端错误边界；按任务要求保留浏览器 console，不 import 服务端 logger。
- `src/lib/logger.ts:232`：logger 自身写 stderr 的实现点。

服务端业务代码没有剩余 `console.error`。

---

## 3. requestId 从 proxy 到日志

```text
Caddy → Next proxy
  → newRequestId()（默认覆盖客户端 x-request-id）
  → requestHeaders.set("x-request-id", id)
  → NextResponse.next/rewrite({ request: { headers: requestHeaders } })
  → 响应头 x-request-id
  → Route Handler request.headers.get("x-request-id")
  → logger fields.requestId
```

- 默认不信任客户端传入 ID；`normalizeRequestId` 只接受 `[A-Za-z0-9_-]{8,64}`，当前 proxy 直接生成新 UUID。
- `notFound`/`redirect` 也带响应头；`next`/`rewrite` 同时带 middleware request override（测试断言 `x-middleware-request-x-request-id`）。
- 不使用 AsyncLocalStorage、模块级全局变量或 Next 内部上下文。
- RSC：proxy 会设置请求头；P0 没有 RSC 日志迁移，因此未新增 `await headers()` 调用；P1 需要时再读取。
- P0 覆盖的 requestId 日志：guest、register、totp verify、SSE 心跳失败、sign-out 清理失败。后台/引擎/结算/service 无请求上下文，字段为空，已在映射表列出。

---

## 4. 日志样例（脱敏）

HTTP 错误（`apiError` 带上下文）：

```json
{"at":"2026-11-26T14:00:00.000Z","level":"error","event":"unhandled_api_error","requestId":"req-error-1234","route":"/api/test","method":"POST","durationMs":4.6,"errorName":"Error","status":500,"errorCode":"INTERNAL"}
```

请求上下文错误（guest）：

```json
{"at":"2026-11-26T14:00:01.000Z","level":"error","event":"guest_name_update_failed","requestId":"req-guest-1234","route":"/api/auth/guest","method":"POST","errorName":"Error"}
```

后台事件（引擎）：

```json
{"at":"2026-11-26T14:00:02.000Z","level":"error","event":"game_state_create_failed","gameType":"demo-quick","errorName":"Error"}
```

脱敏值示例：

```json
{"at":"2026-11-26T14:00:03.000Z","level":"error","event":"redaction_test","reason":"mail [redacted-email] ip [redacted-ip] Bearer [redacted] session_token=[redacted] [redacted-secret] end"}
```

---

## 5. 脱敏与敏感字段检查

logger 双层防线：

1. **允许列表**：只接受 `requestId/route/method/status/durationMs/errorCode/errorName/errorDigest/errorMessage/count/reason/userId/targetId/gameId/roomCode/dayNumber/actionId/gameType/reservationId`。
2. **denylist**：password/哈希、token、cookie、authorization、headers、state、snapshot、payload/body、message/chat/content、email、IP 等 key 直接丢弃。
3. **值级脱敏**：邮箱、IPv4/IPv6、`Bearer ...`、`AGE-SECRET-KEY`、`session_token=` 替换为 `[redacted-*]`；CR/LF/控制字符替换为空格；字符串截断（reason 1000，其他 500）。
4. **错误**：`safeError` 只取 `errorName/errorCode/errorDigest/errorMessage`；不输出 stack；`errorMessage` 只在 `LOG_LEVEL=debug` 时保留并截断。

测试证据：

- `logger.test.ts` 构造 password/passwordHash/token/cookie/state/payload/message/email/ip，断言输出不含这些值；
- 构造邮箱/IP/Bearer/session_token/AGE-SECRET-KEY/CR/LF，断言被替换；
- guest route 测试断言昵称 `P0 Guest` 不出现在日志；
- `apiError` 测试断言 `internal detail` 不出现在 info 级日志；
- `onRequestError` 测试断言 query `secret-query` 不出现在日志。

---

## 6. 验证

定向：

```text
tests/unit/logger.test.ts
tests/unit/request-id.test.ts
tests/integration/request-id-proxy.test.ts
tests/integration/p4-3-p0-request-id.test.ts
14/14 通过
```

全量：

```text
npm.cmd run verify
lint 通过
typecheck 通过
44 个测试文件 / 242 项通过
build / standalone 通过
```

测试前创建 `docs/team/locks/test.lock`，完成后已删除（`Test-Path` 为 false）。

---

## 7. 未验证 / 风险

- P1 未做：没有全量 42 route 请求完成日志、health 增强、SSE 5 连接脚本。
- P2 未做：没有告警/轮转/飞书/Caddy 访问日志/AsyncLocalStorage。
- `apiError` 的 requestId 依赖调用方传 context；P0 现有路由未传，P1 wrapper 再补齐。
- RSC/Server Action 没有新增日志，仅有 proxy 请求头；未做真实 RSC 页面读取验证。
- 未做真实浏览器/Caddy/VPS/日志轮转验证；P4-4 仍需实测。
- 未测高流量日志量/性能；500 连接 SSE 日志未压测。
- 未改 Caddy、未连 VPS、未部署、未 commit/push、未新增依赖、未改 schema/migration、未读 `.env`/密钥。

---

## 8. 结论

P0 已建立零依赖 JSON logger 与 requestId 主链路，并迁移 15 处计划内日志及 A2–A5 新增服务端日志。API 响应与认证/权限/SSE 行为未改变；P1/P2 仍未开始。
