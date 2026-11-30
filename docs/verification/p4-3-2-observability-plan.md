# P4-3.2 可观测性实施方案

> 日期：2026-11-26
> 状态：**P0/P1 已实施并冻结；P2 未实施；未改 Caddy/VPS；P4-1 冻结；play 仍 404**
> 最终验收：`docs/verification/p4-3-p1-final-acceptance.md`
> 依据：`docs/verification/p4-3-1-observability-inventory.md`、`docs/decisions/p4-2-p4-3-scope.md`、`AGENTS.md` §5/§8、Next.js 16.4.6 本地文档
> 范围：应用日志、请求上下文、健康检查、SSE 5 连接短测、备份/恢复告警、日志轮转、分阶段计划
> 不包含：Prometheus/Grafana/Sentry、付费监控、日志外送平台、VPS 操作、生产部署、P4-1

---

## 0. 目标、非目标与约束

### 0.1 目标

1. 建立**零新增依赖**的统一 JSON logger，字段可定位一次请求/错误，且从 API 设计上阻止敏感字段进入日志。
2. 为每个请求注入可追踪的 `requestId`，覆盖 Route Handler、RSC 页面和未来 Server Action；明确 Next 16 的边界，不依赖未公开的运行时上下文。
3. 扩展 `/api/health`：保留 DB `SELECT 1` 与延迟，增加 migration 状态、遗留/卡住的 `SETTLING`；不把公网 health 打开。
4. 提供可重复、仅本机运行的 SSE 5 连接短测脚本，输出 JSON，覆盖连接上限、心跳、断开清理与重连。
5. 补齐 `restore-smoke` 失败告警；给出通用 webhook 与飞书机器人 payload 的适配方案，不新增依赖。
6. 补齐主机 `/var/log/youju-backup.log` 的 logrotate 示例；明确 Caddy 访问日志当前是否启用。
7. 按 P0/P1/P2 分阶段实施，每阶段有验收、风险和回滚，不一次性扩大范围。

### 0.2 非目标

- 不引入 pino/winston/OpenTelemetry/Sentry/Prometheus/Grafana/日志外送。
- 不做分布式追踪、指标聚合、告警平台、值班体系。
- 不开启多实例假设；SSE Hub/限流器仍是进程内状态。
- 不改 P4-1 备份/恢复策略、不连接 VPS、不改生产 Caddy/Compose。
- 不对所有请求记录正文、Cookie、Session token、IP 或邮箱。
- 不把 `/api/health` 暴露到公网；根域/play 的 404 行为保持。

### 0.3 约束

- 日志写入 stdout/stderr，由 Docker `json-file` 轮转；不新增应用日志文件。
- logger 只接受**允许列表字段**，不序列化任意对象/Error/Headers/请求体。
- `requestId` 只用于关联，不作为身份或授权依据；客户端传入的值必须校验并覆盖。
- 健康检查的附加字段不暴露数据库错误详情、SQL、路径或 Secret。
- 所有新代码需遵守 `AGENTS.md`：API `no-store`、不记录敏感数据、单实例假设、无新依赖。

---

## 1. 统一日志（零依赖）

### 1.1 选型

新增 `src/lib/logger.ts`，只使用 Node/Web 标准能力，不新增依赖：

- 输出一行 JSON 到 stdout/stderr；容器日志驱动负责收集与轮转。
- 为什么不用 pino/winston：单实例、低流量、无日志外送；引入依赖会增加体积、transport/worker 生命周期和配置面。当前需求用约 100 行 logger 即可满足。
- logger 不读取请求对象、Cookie、Headers 或 Prisma 对象；调用方只传显式字段。

### 1.2 JSON 契约

固定字段：

| 字段 | 必填 | 类型 | 说明 |
|---|---|---|---|
| `at` | 是 | ISO string | `new Date().toISOString()` |
| `level` | 是 | `debug\|info\|warn\|error` | 由 `LOG_LEVEL` 过滤 |
| `event` | 是 | string | 稳定事件名，如 `http_request`、`unhandled_api_error` |
| `requestId` | 否 | string | 请求关联 ID；后台任务/CLI 可为空 |
| `route` | 否 | string | 路由模板或 pathname，不含 query |
| `method` | 否 | string | HTTP 方法 |
| `status` | 否 | number | HTTP 状态码 |
| `durationMs` | 否 | number | 单调时钟计算的耗时，保留 1 位小数 |
| `errorCode` | 否 | string | 稳定错误码，如 `INTERNAL`、`VALIDATION_FAILED` |
| `errorName` | 否 | string | 错误类名/构造名，不是 message |
| `errorDigest` | 否 | string | Next/React error digest（如有） |
| `count` | 否 | number | 聚合数量，如连接数、删除数 |
| `reason` | 否 | string | 已脱敏、截断的原因；仅用于运维事件 |

约束：

- `http_request` 事件必须包含 `requestId/route/method/status/durationMs`；后台/脚本事件可按需省略。
- 不允许嵌套任意对象；`fields` 的值只允许 `string | number | boolean | null`。
- 字符串统一去除 CR/LF/控制字符，截断到 500 字符；`reason` 最多 1000 字符。
- 不输出 `undefined`、函数、类实例、BigInt、Map/Set。
- 错误默认只记录 `errorCode`/`errorName`/`errorDigest`；`errorMessage` 仅在 `LOG_LEVEL=debug` 下记录且截断，不记录 stack（生产）。
- 事件名保持稳定；新增事件在本文档/代码注释登记，避免同一语义多个名字。

建议事件：

- `http_request`：请求完成摘要（P1 wrapper）。
- `http_error` / `unhandled_api_error`：未预期错误。
- `sse_connected` / `sse_closed`：SSE 连接生命周期（不记录每个事件）。
- `health_degraded`：健康检查降级。
- `alert_failed`：告警投递失败。
- 既有事件名保留：`invite_release_failed`、`invite_consume_failed`、`persistent_game_create_failed`、`game_state_create_failed`、`settle_fail_transition_failed` 等。

### 1.3 API 与级别

```ts
logger.debug(event, fields?)
logger.info(event, fields?)
logger.warn(event, fields?)
logger.error(event, fields?)
logRequest({ requestId, route, method, status, durationMs, errorCode? })
createLogger({ level }) // 测试用；默认单例读取 LOG_LEVEL
```

- `LOG_LEVEL`：`debug|info|warn|error`；缺省/非法回退 `info`；`silent` 可选，仅测试使用。
- `warn`/`error` 写 stderr，`info`/`debug` 写 stdout；Docker 两者都收集。
- 级别过滤在写之前完成，避免高流量 debug 字符串开销。
- 不在模块加载时读取 `.env` 文件；只读 `process.env.LOG_LEVEL`（现有 `.env.example` 与 `deploy/youju.env.example` 已声明）。

### 1.4 脱敏与禁止字段

logger 层面做**双重防线**：

1. 调用方只传允许列表字段；
2. logger 对 key 做denylist，命中即丢弃或替换为 `[redacted]`。

禁止记录：

| 类别 | 示例 key/内容 |
|---|---|
| 密码/哈希 | `password`、`passwordHash`、`hash`、`secret`、`totpSecret`、`backupCodes` |
| Session/凭证 | `token`、`sessionToken`、`cookie`、`set-cookie`、`authorization`、`headers` |
| 完整 state/秘密 | `state`、`gameState`、`snapshot`、`view`、`secretState` |
| 动作/请求 payload | `payload`、`actionPayload`、`body`、`requestBody`、`details`（原始） |
| 聊天正文 | `message`、`chat`、`content`、`text`（正文语义时） |
| 邮箱明文 | `email`、`userEmail`、`recipientEmail` |
| IP 原文 | `ip`、`remoteAddress`、`x-forwarded-for`、`x-real-ip`、`remote_ip` |
| 其他 | 完整 URL query、Cookie、邀请码原文、恢复码、age 私钥 |

允许的关联标识：`userId`、`targetId`、`gameId`、`roomCode`、`dayNumber`、`actionId`、`requestId`；这些不是秘密，但仍避免与邮箱/IP 组合成可识别日志。

实现建议：

- `sanitizeText()`：去除 `\r\n` 和控制字符、截断；值级兜底替换邮箱、IPv4/IPv6、`Bearer ...`、`AGE-SECRET-KEY`、`session_token=` 等模式（只作为兜底，不依赖）。
- `safeError(error)`：只提取 `name`、`code`（若为字符串）、`digest`；不返回 `error.stack`。
- 单元测试直接断言输出字符串不包含构造的密码/token/Cookie/邮箱/IP/state 片段。

### 1.5 替换现有 15 处 `console.error`

| 文件:行 | 事件 | 迁移字段 |
|---|---|---|
| `src/lib/api.ts:101` | `unhandled_api_error` | `requestId`、`route`、`method`、`status:500`、`errorCode:"INTERNAL"`、`durationMs`（由 wrapper/上下文提供） |
| `src/app/error.tsx:14` | `app_error` | **客户端组件**：保留浏览器 console 或引入仅客户端的 `client-logger`；不 import 服务端 logger。digest 可记录。 |
| `src/app/api/auth/guest/route.ts:70` | `guest_name_update_failed` | `requestId`、`userId`（可选）、`errorCode`；不记录昵称 |
| `src/app/api/auth/register/route.ts:77,91,94,107,114` | `invite_release_failed` / `invite_consume_failed` / `signup_succeeded_without_user_id` | `requestId`、`reservationId`（如非秘密）、`userId`、`errorCode`；不记录邮箱/邀请码原文 |
| `src/platform/auth/totp.ts:161` | `admin_totp_post_auth_failed` | `requestId`、`userId`、`errorCode`；不记录 TOTP/恢复码/URI |
| `src/platform/engine/definitions.ts:54,70,87,104` | `game_state_create_failed` 等 | `gameType`、`errorCode`；不记录 state |
| `src/platform/persistent/create-game.ts:196` | `persistent_game_create_failed` | `gameType`、`errorCode`；不记录 participants/config |
| `src/platform/persistent/settlement/settle.ts:444` | `settle_fail_transition_failed` | `gameId`、`dayNumber`、`errorCode`；不记录 submission/state/snapshot |

`src/app/error.tsx` 是客户端错误边界，不能直接使用服务端 logger；P0 保持现状或新增不依赖 Node 的客户端 console helper，不改变用户可见错误页。

### 1.6 日志测试

- JSON 可解析；字段类型/必填正确。
- `LOG_LEVEL` 过滤：debug 不输出 info 以上之外的噪声；非法值回退。
- denylist：密码、token、Cookie、email、IP、state、payload、聊天正文不出现。
- `safeError` 不输出 stack；`errorDigest` 保留。
- 字符串换行/控制字符被清理。
- 不 mock 真实日志平台；只 spy `console.log/error` 或注入 sink。

---

## 2. 请求上下文（requestId）

### 2.1 方案选择：header 优先，不依赖 AsyncLocalStorage

Next 16 的边界（本地文档）：

- `proxy.ts` 在渲染代码之前单独执行，**不应依赖共享模块/全局变量**；向应用传信息应使用 headers/cookies/rewrite/URL（`node_modules/next/dist/docs/.../proxy.md` 13-23）。
- `NextResponse.next({ request: { headers } })` 可把请求头传给上游；`NextResponse.next({ headers })` 是发给客户端，不应滥用（`next-response.md` 141-173）。
- `instrumentation.ts` 只提供 `register`（服务启动一次）与 `onRequestError`（捕获服务端错误），没有“每个请求执行”的官方 hook（`instrumentation.md` 16-41）。
- `headers()` 在 Server Component 中异步（`headers.md` 6、43-49）；Route Handler 直接使用 `request.headers`。
- Next 文档中的 `AsyncLocalStorage` 示例是用于平台 `waitUntil` 请求上下文（`after.md` 274-293），不是 App Router 通用的请求日志上下文；不能假设 proxy 的 ALS 会传播到 Route Handler。

因此推荐：

1. **`proxy.ts` 生成/校验 `x-request-id`**，写入上游请求头与响应头。
2. **Route Handler** 从 `request.headers` 读取；**RSC** 用 `await headers()` 读取。
3. **logger 显式接收 requestId**；服务层函数按需透传，不依赖隐式全局。
4. `AsyncLocalStorage` 仅作为 P2 可选项：用 `withRequestContext` 包装 Route Handler/Server Action，在 Node runtime 内运行；不作为 P0 依赖，也不在 proxy 中使用。

### 2.2 requestId 生成与校验

- 生成：`crypto.randomUUID()`（Web Crypto，Node 26 可用）。
- 默认**不信任客户端传入的 `x-request-id`**：一律生成新 ID，避免伪造/日志关联污染。
- 可选 `TRUST_REQUEST_ID=true`（仅受信反代/本地调试）才接受透传，且必须匹配 `/^[A-Za-z0-9_-]{8,64}$/`；非法则重新生成。
- 不把 requestId 当作身份/授权；只用于日志关联。
- 设置：
  - 请求头 `x-request-id`（上游可见）；
  - 响应头 `x-request-id`（客户端/代理可见）。
- 对所有分支设置：`next`、`rewrite`、`redirect`、`notFound`；404/redirect 也要带响应头，便于用 curl 定位。
- 不记录 query string；`route` 用 pathname/路由模板，避免 query 中的敏感参数。

### 2.3 注入位置

`src/proxy.ts` 当前 switch（35-58 行）改为：

1. 进入函数先解析/生成 `requestId`；
2. 克隆 headers 并 `set("x-request-id", requestId)`；
3. `next`：`NextResponse.next({ request: { headers } })`；设置响应头；
4. `rewrite`：`NextResponse.rewrite(url, { request: { headers } })`（实现时用 Next 16 类型确认；若该重载不支持，则退回 `next` 可用的请求头转发方式并验证）；
5. `redirect`/`notFound`：创建响应后设置 `x-request-id` 响应头；
6. Route Handler / wrapper 在返回的 Response 上也设置同一个 `x-request-id`，不依赖 proxy 响应头一定与路由响应合并；SSE route 同样设置；
7. 不在此处做结构化请求日志（proxy 与渲染代码分离，且无法可靠拿到最终 status/duration）。

`src/lib/request-id.ts`（新，纯函数）：

```ts
export function normalizeRequestId(value: string | null | undefined): string | null;
export function requestIdFromHeaders(headers: Headers): string | null;
export function newRequestId(): string;
```

Route Handler：

```ts
const requestId = requestIdFromHeaders(request.headers);
```

RSC：

```ts
const requestId = (await headers()).get("x-request-id");
```

Server Action（当前代码没有 `"use server"`，为未来预留）：

- 同样从 `await headers()` 读取；若需要服务层隐式上下文，使用 P2 的 `withRequestContext` 包装，不依赖 Next 内部实现。

`src/instrumentation.ts`：

- 保留现有 `register` 启动恢复（1-10 行）。
- 增加 `onRequestError`：记录 `request.path`、`method`、`routePath`、`routeType`、`error.digest`、`x-request-id`；不记录 Cookie/headers/body。
- 该 hook 覆盖未捕获的 RSC/Route/Action/Proxy 错误；已被 `apiError` 捕获的错误不会重复进入。

### 2.4 请求完成日志（P1）

新增 `src/lib/with-api-logging.ts` 或在 `logger.ts` 内提供 wrapper：

```ts
export function withApiLogging(
  handler: (request: Request, context?: unknown) => Promise<Response>,
  route: string,
): (request: Request, context?: unknown) => Promise<Response>;
```

- 读取 requestId、开始计时；调用 handler；记录 `http_request`（method、route、status、durationMs、requestId）。
- 不读取响应体、不缓冲流、不重建 Response；保留原 status/headers/stream。SSE route 返回 Response 后 wrapper 只记录“连接已建立”的摘要，实际关闭由 SSE 路由自己的 `sse_closed` 记录。Better Auth catch-all 与 SSE 必须原样透传，不能因日志包装改变 Cookie/流。
- 4xx：`warn`/`info`（按状态分级）；5xx：`error`；避免把预期玩家错误全部写成 error。
- 健康检查成功：`debug`（每 30 秒一次，避免噪声）；失败：`warn`/`error`。
- 逐步覆盖 `src/app/api/**` 的 42 个 route 文件；P1 验收要求至少所有 mutation 与 SSE 路由覆盖，读取型路由同批完成。若一次改完风险大，可按 admin/auth/rooms/games 分批，但最终验收必须全覆盖。
- 不改 API 响应 envelope、不读取 body、不改变缓存头。

### 2.5 Next 16 限制与注意

- `proxy.ts` 的 matcher 当前覆盖除 `_next` 外的所有路径（60-63 行）；设置 requestId 不会影响 Host 路由决策，但需回归双域。
- 代理设置请求头时避免复制所有 header 到客户端；使用 `request: { headers }` 只向上游传递，响应头只加 `x-request-id`。
- RSC 请求会剥离部分 Flight 内部头（proxy.md 474-478）；`x-request-id` 是普通自定义头，可透传，但需在实际 RSC 导航/刷新中验证。
- `headers()` 会使页面进入动态渲染；本项目页面已依赖认证/动态数据，新增读取不应改变静态页面（个人站 `src/app/site/**` 不接认证，若在根 layout 读取 headers 会导致个人站动态化，需避免在 site layout 使用）。
- 不让 `src/app/site/**` 依赖 `@/lib/logger`/`@/platform/*`；个人站不写服务端请求日志。

### 2.6 requestId 测试

- `normalizeRequestId`：合法值保留、非法值拒绝、超长拒绝、空值生成。
- 默认忽略伪造的 `x-request-id`；`TRUST_REQUEST_ID=true` 时才接受合法透传。
- `proxy`：next/rewrite/redirect/notFound 都带请求头/响应头；Host 路由测试保持通过。
- Route Handler：401/403/500 日志包含同一 requestId；响应头一致。
- RSC：页面读取到 `x-request-id`；个人站布局不因读取 headers 意外动态化。
- 不把 requestId 当作权限；伪造 requestId 不影响鉴权。

---

## 3. 健康检查

### 3.1 当前实现

- `src/app/api/health/route.ts`：`checkDatabase()`，返回 `ok/db.ok/db.latencyMs/version/uptimeSeconds`；DB 失败 503（1-26 行）。
- `src/platform/db/health.ts`：只执行 `SELECT 1` 并计时（8-25 行）。
- `src/instrumentation.ts`：启动时 `recoverSettlingDays()`（1-10 行）；恢复逻辑把 `SETTLING → LOCKED`，不自动 apply（`recovery.ts` 9-77 行）。
- Caddy：根域 `/api/health` 显式 404（Caddyfile 25-27）；play 全路径 404（43-52）；app 3000 不发布。
- Compose/Docker healthcheck：`http://127.0.0.1:3000/api/health`（docker-compose 35-46；Dockerfile 65-66）。

### 3.2 目标响应

```json
{
  "ok": true,
  "data": {
    "status": "ok",
    "db": { "ok": true, "latencyMs": 3 },
    "migrations": {
      "applied": 9,
      "latest": "20261126120000_p4_2_3_admin_totp",
      "unfinished": 0
    },
    "settling": { "active": 0, "stale": 0 },
    "version": "0.1.0",
    "uptimeSeconds": 123,
    "latencyMs": 5
  }
}
```

字段说明：

- `db.latencyMs`：`SELECT 1` 的耗时；`latencyMs`：整个健康检查耗时。
- `migrations.applied`：`_prisma_migrations` 已完成且未回滚的数量（实现时按表实际列查询）。
- `migrations.latest`：最近完成的 migration 名称；不含路径/SQL。
- `migrations.unfinished`：`finished_at IS NULL` 的数量。
- 可选 `migrations.expected`：由部署环境 `EXPECTED_MIGRATION` 提供；设置后 `latest !== expected` 视为未就绪（503）。不设置时只报告最新已应用版本，不假设仓库迁移列表已进入运行时。
- `settling.active`：当前 `GameDay.status = SETTLING` 数量。
- `settling.stale`：`SETTLING` 且 `settleStartedAt` 早于阈值（建议 5 分钟）的数量；`settleStartedAt` 为空也视为 stale（数据异常）；正常结算进行中的短时 `SETTLING` 不算 stale。
- 不返回 DB 错误、SQL、文件路径、连接串、Secret。

### 3.3 状态与 HTTP 语义

- `ok = db.ok && migrations.unfinished === 0 && (expected 未设置或 latest === expected)`。
- HTTP 200：`ok` 为 true；即使 `settling.stale > 0` 也返回 200，但 `status: "degraded"` + `warnings`（避免容器因业务异常反复重启）。
- HTTP 503：DB 不可用、migration 查询失败/存在未完成 migration、schema 关键表缺失。
- `warnings` 只放稳定代码和计数，例如 `["MIGRATION_UNFINISHED"]`、`["SETTLING_STALE"]`；不放错误文本。
- 如果 `_prisma_migrations` 或 `GameDay` 表不存在（未迁移），视为 schema 不可用 → 503，不抛堆栈。
- `settling.stale > 0` 时 logger 记录 `health_degraded`（`event`、`stale`、无 game 内容）；同时运维告警可另行读取。

### 3.4 Caddy / 公网边界

- **不调整**：根域 `/api/health` 继续 404；play 轨道 A 继续全路径 404；app 3000 不发布。
- 内部健康检查继续走容器内 `127.0.0.1:3000`；不通过 Caddy。
- 未来 play 开放（P4-4）时，Caddy 仍应在反代前对 play 的 `/api/health` 返回 404；这是 P4-4 的校验项。
- 不因为新增字段而把 health 变成公开状态页。

### 3.5 健康检查测试

- 正常：200，`ok/status/db/migrations/settling/version/uptime` 字段存在，migration 数量与测试库一致。
- DB 不可用：503，`ok:false`，不泄露连接串/错误。
- 未完成 migration：503 + warning；通过测试库插入/模拟 `finished_at=null`（测试专用，不碰生产）。
- 可选 expected migration：设置 `EXPECTED_MIGRATION` 且与 latest 不一致时 503；未设置时不比较。
- stale SETTLING：200 + `degraded` + `settling.stale>0`；正常短时 SETTLING 不计 stale。
- Caddy 公网 404：保留现有 host-routing/部署验收；P4-3 不新增公网测试脚本。
- 启动恢复：已有 `recoverSettlingDays` 测试保持；health 与启动恢复不重复修改状态（health 只读）。

---

## 4. SSE 5 连接短测脚本

### 4.1 目标与边界

- 新增 `scripts/sse-5-connection-check.mjs`（或 `scripts/p4-3-sse-5-check.mjs`）。
- 只在本机运行；默认 `http://127.0.0.1:3000`，拒绝非 loopback 主机（`localhost`、`127.0.0.1`、`::1`）。
- 不连接 VPS/生产；不读取 `.env`/密钥；不把 Cookie/token 写入输出。
- 输出一行 JSON，退出码 0/1；可重复执行（注意本地限流，见 4.5）。
- 不新增依赖；使用 Node 26 内置 `fetch`、`AbortController`、`performance`、`crypto.randomUUID()`。

### 4.2 流程

1. Preflight：`GET /api/health`，要求 200；失败输出 `{stage:"health"}` 并退出。
2. 创建 2 个游客：`POST /api/auth/guest`，`{name}`，带 `Origin: <baseUrl>`；捕获 `Set-Cookie`（只在内存使用，不输出）。
3. 创建 2 个房间：`POST /api/rooms`，`{name, maxPlayers:2}`；记录房间码（内部使用，输出可脱敏）。
4. 连接 5 条 SSE：
   - 房间 A：游客 1 ×2、游客 2 ×1；
   - 房间 B：游客 1 ×2。
   - 每条用 `fetch` + `Accept: text/event-stream` + Cookie + Origin；断言 200、`Content-Type: text/event-stream`、读到 `event: ready`。
5. 连接上限：
   - 游客 1 在房间 A 第 3 条连接 → 期望 429；JSON `error.code === "RATE_LIMITED"`；不把响应 body 原样打到日志。
   - 说明：每用户每房间 2 条是当前 `ROOM_LIMITS.maxConnectionsPerUser`（`rooms/constants.ts` 16）。
6. 心跳：
   - 选一条连接等待 `: ping`，超时 20 秒；默认执行；可用 `SSE_CHECK_SKIP_PING=1` 跳过。
7. 断开/重连：
   - Abort 一条连接；等待 200-500ms 让服务端清理；
   - 在同一用户/房间重新建立 1 条连接，期望 200 + `ready`（证明计数释放、清理正确）。
   - 再关闭全部连接，等待清理；脚本结束。
8. 清理：所有 AbortController.abort()；不删除房间/数据（本地测试库可丢弃）。
9. 输出 JSON：

```json
{
  "ok": true,
  "baseUrl": "http://127.0.0.1:3000",
  "checks": {
    "health": { "status": 200 },
    "guestCount": 2,
    "roomCount": 2,
    "connections": { "requested": 5, "ready": 5 },
    "perUserLimit": { "status": 429, "code": "RATE_LIMITED" },
    "heartbeat": { "seen": true, "timeoutMs": 20000 },
    "reconnect": { "status": 200, "ready": true },
    "cleanup": { "closed": true }
  },
  "durationMs": 12345
}
```

失败时输出 `{ ok:false, stage, error:{code,status}, durationMs }`；不输出 Cookie/请求头/完整响应体。

### 4.3 覆盖范围与不覆盖

覆盖：

- 5 条并发 SSE 建立；
- 每用户每房间 2 条上限（第 3 条 429）；
- `ready` + 15 秒心跳；
- 主动断开后的服务端清理与重连；
- 输出可机读 JSON。

不覆盖（明确写在脚本帮助/文档）：

- 房间 50、对局 100、全局 500 的容量压测；不做 50 连接/10 分钟压测；
- 对局 SSE（脚本可先做房间 SSE；对局需创建游戏，P1 可加可选分支）；
- 生产 Caddy/代理缓冲/真实网络断开；P4-4 验证；
- 浏览器 EventSource 行为；客户端 T-024 有单测。

### 4.4 限流与可重复性

- 游客创建：5/小时/IP（`guest/route.ts` 16）；房间创建：5/小时/IP + 5/小时/用户（`rooms/route.ts` 17-29）。脚本用 2 游客 + 2 房间，单次运行消耗 2/2；短时间重复运行可能触发 429。
- 处理方式：
  - 默认输出明确 `stage:"rate_limited"`，提示“重启本地 app 以清空进程内限流，或等待窗口”；
  - 不伪造 IP、不修改限流阈值绕过；
  - 验收只要求一次成功运行；重复运行前重启本地进程（内存限流清零）或使用新的本地测试库/进程。
- 不连接生产，因此不涉及生产限流。

### 4.5 验收

- 在本机 `npm run dev` 或 `npm start`（本地测试库）运行脚本，输出 `ok:true`。
- 记录命令、输出 JSON、Node 版本、是否本地 production build。
- 失败注入：停掉 app → health 失败；关闭 app 中途 → 连接失败/重连失败；脚本应给出 stage，不挂起。
- 不跑 `npm run verify` 作为本方案阶段；实施阶段再跑。

---

## 5. 备份/恢复告警

### 5.1 当前实现

- `scripts/p4-1-lib.mjs`：
  - `log()` 输出 `{at,event,...}` JSON（33-37 行）。
  - `sendAlert()` 读 `BACKUP_ALERT_WEBHOOK`，POST 扁平 `{at,event,reason}`，5 秒超时，无重试；失败只 `log("alert_failed")`（130-151 行）。
  - `runBackup` 失败 `backup_failed` + `sendAlert`（421-434 行）。
  - `runRestore` 失败 `restore_failed` + `sendAlert`（509-520 行）。
- `scripts/restore-smoke.mjs`：成功/失败 JSON，但失败不调用 `sendAlert`（1-46 行）。
- `scripts/migrate-deploy-safe.mjs`：`migration_failed`/`migration_safe_failed` + `sendAlert`（15-37 行）。
- 飞书自定义机器人要求 `msg_type`/`content` 结构；当前扁平 payload 不能直接发送。

### 5.2 `restore-smoke` 失败告警

- 缺少 `RESTORE_DB_PATH`、校验失败、数据检查失败三种情况都调用：
  ```ts
  await sendAlert({ event: "restore_smoke_failed", reason });
  ```
- 成功继续 `log("restore_smoke_succeeded", ...)`；失败保留 JSON stderr + 非 0 退出码。
- 告警失败不影响原始失败退出码；`sendAlert` 内部已 catch。
- 不在告警里放完整 DB 路径？路径不是 Secret，但可只放 basename/`RESTORE_DB_PATH` 是否设置；建议 reason 使用错误分类，不包含连接串。
- 测试：`RESTORE_DB_PATH` 缺失、损坏 DB、缺少数据三种失败；mock `sendAlert`/fetch 断言调用一次；成功不告警。

### 5.3 webhook 与飞书适配

保留现状为默认：

- `BACKUP_ALERT_FORMAT` 未设置或 `generic`：继续 POST 扁平 JSON `{at,event,reason}`，兼容 P4-1 已有验收。
- `BACKUP_ALERT_FORMAT=feishu`：发送：
  ```json
  {
    "msg_type": "text",
    "content": {
      "text": "[youju] backup_failed at 2026-11-26T... reason ..."
    }
  }
  ```
- 不根据 URL 猜测平台；显式 env 更可控。
- 文本截断/清理换行；不包含 webhook URL、Secret、Cookie、DB 内容。
- 如果用户坚持使用现有通用 webhook，可在外置 relay 转飞书；本项目不新增 relay 服务。
- 可选 `BACKUP_ALERT_RETRY`（P2）：仅对网络错误/5xx 重试 1 次，间隔 1 秒；默认 0/1，需测试；不阻塞备份主流程。
- 飞书 webhook URL 放 VPS `.env`（600），不写仓库/日志；现有 `BACKUP_ALERT_WEBHOOK` 已声明在 `deploy/youju.env.example` 46-47。

### 5.4 失败可见性验收

- 人为制造一次 `restore-smoke` 失败（本地临时库/缺失路径），确认：
  - stderr JSON `restore_smoke_failed`；
  - `sendAlert` 被调用（本地 mock/临时 HTTP server 接收，不使用真实飞书）；
  - 退出码非 0；
  - 告警 payload 不含 Secret/路径敏感信息。
- 现有 P4-1 的 `backup_failed`/`restore_failed`/`migration_failed`/`migration_safe_failed` 注入保持通过。
- 没有配置 webhook 时，`restore-smoke` 失败仍有 stderr JSON + cron 日志；按 `deploy/README.md` 每周人工检查，不能把“无告警”当成“无失败”。
- 部署失败仍无统一脚本/告警：P4-3 不扩大；P4-4 部署验收处理。

---

## 6. 日志轮转

### 6.1 现状

- Compose `x-logging`：`json-file`，`max-size: 10m`，`max-file: 3`（docker-compose.yml 11-15），应用于 app/caddy/migrate/backup（52、73、91、109 行）。
- 主机备份 cron 追加写入 `/var/log/youju-backup.log`（backup.cron.example 4、9），没有 logrotate 配置。
- Caddy 没有显式 `log` 指令（Caddyfile 22-36、44-52），访问日志未启用。
- 应用当前只写 stdout/stderr，无文件日志。

### 6.2 主机备份日志

新增示例 `deploy/logrotate.youju-backup.example`：

```text
/var/log/youju-backup.log {
    daily
    rotate 14
    missingok
    notifempty
    compress
    delaycompress
    copytruncate
    create 0640 root adm
}
```

- `copytruncate`：cron 每次运行通过 shell 追加，可能有短时打开的 fd；copytruncate 避免需要重启进程。
- 安装步骤写入 `deploy/README.md`：复制到 `/etc/logrotate.d/youju-backup`，`chmod 644`，用 `logrotate -d` 干跑；不自动在生产执行。
- 不把日志放进 `data`/`backups` 卷；不新增应用文件日志。

### 6.3 Caddy 访问日志

- **P4-3 决策：暂不启用**。理由：
  - 应用 logger 覆盖 API 请求；个人站静态访问量低；
  - Caddy 访问日志默认包含 remote IP/UA 等，需额外脱敏；
  - Docker json-file 已轮转，但启用后增加日志量与隐私面。
- 如果 P4-4 需要，单独评审：
  - 只输出 JSON 到 stdout；
  - 删除/脱敏 `remote_ip`、`User-Agent` 等字段；
  - 依赖现有 Docker 10m×3 轮转；
  - 不把访问日志写主机文件。
- P4-3 验收不要求 Caddy 访问日志；在文档中明确“未启用”。

### 6.4 验收

- `docker compose config` 静态确认 json-file 配置不变（不启动生产）。
- 本机 `logrotate -d deploy/logrotate.youju-backup.example` 干跑通过（若本机有 logrotate；没有则记录未验证）。
- 不在生产安装/不触碰 `/var/log`。
- 日志轮转不删除 `data`/`backups`。

---

## 7. 分阶段计划

### P0：统一日志 + requestId（最小可用）

范围：

- 新增 `src/lib/logger.ts`、`src/lib/request-id.ts`。
- `proxy.ts` 注入 `x-request-id`（请求/响应头）。
- `apiError` 支持可选 context；替换 14 处服务端 `console.error`（客户端 `error.tsx` 例外）。
- `instrumentation.ts` 增加 `onRequestError`（只记录安全字段）。
- logger/requestId 单元测试；API 错误 requestId 集成测试。
- 更新 `ARCHITECTURE.md` 的 logger 描述（文档同步，需确认所有权）。

验收：

- 日志为单行 JSON；字段 `at/level/event` 必填。
- `LOG_LEVEL` 生效；非法值回退。
- 构造的密码/token/Cookie/email/IP/state/payload/聊天正文不出现在日志。
- 所有响应（含 404/redirect）带 `x-request-id`；已迁移的错误事件日志带同一 requestId。
- 未迁移的 Route Handler 在 P1 wrapper 后补齐 requestId/status/duration；P0 不假装全量覆盖。
- `npm run verify` 通过；双域 Host 路由回归。

风险/回滚：

- 风险：请求头复制/rewrite 影响 Host 路由；`headers()` 导致页面动态化。
- 回滚：移除 proxy 注入/logger 调用，恢复原 `console.error`；无数据库变更。

### P1：健康检查 + 请求完成日志 + SSE 5 连接脚本

范围：

- `src/platform/db/health.ts` 扩展 migration/SETTLING/latency；health route 新字段/503 语义。
- `withApiLogging` 覆盖 `src/app/api/**` 全部 route（当前 42 文件/46 处理函数）；可分 admin/auth/rooms/games 批次实施，但 P1 验收必须是全量。
- `scripts/sse-5-connection-check.mjs`。
- 健康检查、wrapper、SSE 脚本的测试/验收记录。
- Caddy 保持 404；内部 health 200。

验收：

- 正常 health 200 + 新字段；DB 失败 503；未完成 migration 503；stale SETTLING 200 degraded。
- 公网根域/play `/api/health` 404（部署/静态验证；P4-3 不连生产）。
- API 请求日志包含 route/method/status/duration/requestId；SSE 只记录 connect/close，不刷事件。
- 本机 5 连接脚本 `ok:true`，含 5 ready、429 上限、ping、重连。
- `npm run verify` 通过。

风险/回滚：

- 风险：health 额外查询影响 30 秒一次的容器健康检查；stale SETTLING 误报；wrapper 改变响应/流。
- 回滚：health 字段为 additive，可回退到 DB-only；wrapper 可按路由移除；脚本独立，可删除。
- 无 schema/migration。

### P2：告警/轮转/可选增强

范围：

- `restore-smoke` 失败 `sendAlert`。
- `BACKUP_ALERT_FORMAT=feishu` 适配；可选一次重试。
- `deploy/logrotate.youju-backup.example` + README 安装说明。
- 可选：Caddy 访问日志决策文档（默认不启用）。
- 可选：`AsyncLocalStorage` 包装（若 P0/P1 后仍有服务层隐式上下文需求）。

验收：

- restore-smoke 三种失败均调用告警（mock/临时 server）；成功不告警。
- generic payload 保持兼容；feishu payload 结构正确；无 Secret。
- logrotate 干跑通过/记录未验证。
- 现有 P4-1 失败注入不回归。
- `npm run verify` 通过。

风险/回滚：

- 风险：告警格式变化影响现有 webhook；logrotate 配置误装；feishu 文本截断。
- 回滚：`BACKUP_ALERT_FORMAT` 默认 generic；logrotate 不自动安装；告警失败不影响主流程。

### 阶段依赖

```text
P0 logger/requestId
  ↓
P1 health + request logs + SSE script
  ↓
P2 alerts + rotation + optional
```

P1 的健康检查不依赖 P0 的 requestId；但 P1 请求日志依赖 P0 logger。P2 独立于 P1，可在 P1 验收后并行文档工作。

---

## 8. 依赖

**本方案不新增任何运行时或开发依赖。**

- logger：Node/Web 标准 `crypto`、`performance`、`console`、`process.env`。
- requestId：`crypto.randomUUID()`。
- ALS（可选 P2）：`node:async_hooks`（内置）。
- SSE 脚本：Node 内置 `fetch`、`AbortController`、`ReadableStream`、`TextDecoder`。
- 飞书适配：`fetch` + JSON，无 SDK。
- 日志轮转：系统 `logrotate`，不打包进应用。

如未来必须新增依赖，先列出：

1. 用途与替代方案（标准库/脚本/外部 relay）；
2. 体积、维护状态、许可证、供应链风险；
3. 是否影响 standalone 镜像、Node 版本、构建时间；
4. 等总设计师批准后再加。

不引入 pino/winston/OpenTelemetry/Sentry/日志外送。

---

## 9. 与 P4-3 验收的映射

| P4-3 最低要求 | 阶段 | 证据 |
|---|---|---|
| JSON 日志含时间/级别/route/requestId/status/duration/errorCode | P0/P1 | logger 单测 + API 请求日志集成测试 |
| 不记录密码/Token/Cookie/state/payload/聊天/邮箱/IP | P0 | denylist 单测 + 代码审计 |
| 内部 health 200 + DB | 已有/P1 | health route 测试；Caddy 404 静态验证 |
| 公网根域/play health 404 | 已有 | Caddyfile 25-27、43-52；P4-4 复验 |
| migration/SETTLING 可见 | P1 | health 字段/测试 |
| 迁移/备份/恢复失败 JSON/通知 | 已有/P2 | P4-1 验收 + restore-smoke 告警测试 |
| 日志轮转 | 已有/P2 | Compose 11-15 + logrotate 示例 |
| SSE 5 连接短测 | P1 | 脚本 JSON 输出 + 本机记录 |
| 重启后日志/health 可用 | P1/P4-4 | 本机 restart smoke；P4-4 生产复验 |

---

## 10. 风险与开放决策

| 项 | 说明 | 建议 |
|---|---|---|
| 请求日志量 | 全量 API 日志 + 30 秒 healthcheck；可能噪声 | health 成功 debug；SSE 只记 connect/close；不记录每个事件 |
| health 503 语义 | unfinished migration 可能让容器重启 | 迁移在 app 启动前完成；503 只用于真实不可用；stale SETTLING 不用 503 |
| stale SETTLING 阈值 | 5 分钟是否合适 | 按结算耗时调整；先 5 分钟，可配置常量 |
| 飞书格式 | 通用 webhook vs 飞书 | 默认 generic；`BACKUP_ALERT_FORMAT=feishu` 显式切换 |
| Caddy 访问日志 | 启用会记录 IP/UA | P4-3 不启用；P4-4 需要时脱敏后再开 |
| requestId 透传 | RSC/rewrite/redirect 边界 | 实现时用 Next 16 真实构建回归双域；不依赖 ALS |
| ALS | 服务层隐式上下文 | P2 可选；不改变 P0/P1 设计 |
| SSE 脚本限流 | 2 游客+2 房间消耗限流 | 验收一次成功；重复前重启本地进程/换测试库；不伪造 IP |
| 日志中错误文本 | 可能含路径/SQL | 默认只记录 errorCode/name/digest；debug 才记录截断 message |
| 个人站边界 | site 不接 platform/logger | 不在 site layout 读 headers/写服务端日志 |
| P4-1 冻结 | 不改备份 cron/recipient | P2 只加示例/文档，不安装生产 |

需要总设计师确认：

1. P0/P1/P2 顺序与范围是否接受；
2. health 的 `stale SETTLING` 阈值（建议 5 分钟）与 200 degraded 语义；
3. 是否接受 `BACKUP_ALERT_FORMAT=feishu` 适配，还是只保留通用 webhook + 外置 relay；
4. Caddy 访问日志保持关闭是否可接受；
5. 请求完成日志是否要求 P1 一次性覆盖全部 42 个 route，还是按 admin/auth/rooms/games 分批验收；
6. logger 文档/`ARCHITECTURE.md` 更新由谁改（共享文件需批准）。

---

## 11. 边界与未验证

- 本文件是方案，不是实施授权；**未改代码、未改配置、未改数据库、未跑测试、未跑 migration、未连 VPS、未 commit/push**。
- 未实际运行 5 连接脚本、未注入 webhook、未安装 logrotate、未验证 Caddy 访问日志。
- 未验证 Next 16 在 standalone/Docker 下 `onRequestError`、RSC `headers()`、`NextResponse.rewrite` 请求头转发的实际行为；实施时需真实构建 + 双域回归。
- 未测量 500 连接/健康检查查询成本；P1/P4-4 实测。
- 当前 `play.kacyraho.site` 全路径 404；P4-3 不改变开放状态。
