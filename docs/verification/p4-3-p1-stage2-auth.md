# P4-3 P1 阶段二：Auth Route 请求完成日志

> 日期：2026-11-26
> 状态：**仅 auth 批次完成；admin/rooms/games 未做；P2 未做；未改 Caddy/VPS/生产**
> 范围：`src/app/api/auth/**` 10 个 route 文件、11 个 handler
> 依据：`docs/verification/p4-3-2-observability-plan.md` §2.4、`docs/verification/p4-3-p0-acceptance.md`

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/lib/with-api-logging.ts`（新增） | 请求完成摘要 wrapper；requestId、route、method、status、durationMs；不读 body/不重建 Response |
| `src/app/api/auth/[...all]/route.ts` | 包装 GET/POST；保留 Better Auth handler/Cookie/响应原样 |
| `src/app/api/auth/me/route.ts` | 包装 GET |
| `src/app/api/auth/register/route.ts` | 包装 POST |
| `src/app/api/auth/guest/route.ts` | 包装 POST |
| `src/app/api/auth/logout-all/route.ts` | 包装 POST |
| `src/app/api/auth/two-factor/enable/route.ts` | 包装 POST |
| `src/app/api/auth/two-factor/get-totp-uri/route.ts` | 包装 POST |
| `src/app/api/auth/two-factor/generate-backup-codes/route.ts` | 包装 POST |
| `src/app/api/auth/two-factor/verify-totp/route.ts` | 包装 POST |
| `src/app/api/auth/two-factor/verify-backup-code/route.ts` | 包装 POST |
| `tests/unit/with-api-logging.test.ts`（新增） | wrapper 成功/4xx/5xx/抛错/AppError/响应透传 |
| `tests/integration/p4-3-p1-stage2-auth.test.ts`（新增） | auth 成功/失败/全 handler/requestId/敏感字段 |
| `STATUS.md` / `MEMORY.md` | 进度与长期事实 |

未改：认证逻辑、权限判断、限流、审计、API 响应 envelope、Better Auth 配置、schema/migration、依赖、Caddy、UI。

---

## 2. 10 个 Route / 11 个 handler 清单

| # | Route 文件 | handler | 包装 route 字符串 |
|---|---|---|---|
| 1 | `auth/[...all]` | GET | `/api/auth/[...all]` |
| 2 | `auth/[...all]` | POST | `/api/auth/[...all]` |
| 3 | `auth/me` | GET | `/api/auth/me` |
| 4 | `auth/register` | POST | `/api/auth/register` |
| 5 | `auth/guest` | POST | `/api/auth/guest` |
| 6 | `auth/logout-all` | POST | `/api/auth/logout-all` |
| 7 | `auth/two-factor/enable` | POST | `/api/auth/two-factor/enable` |
| 8 | `auth/two-factor/get-totp-uri` | POST | `/api/auth/two-factor/get-totp-uri` |
| 9 | `auth/two-factor/generate-backup-codes` | POST | `/api/auth/two-factor/generate-backup-codes` |
| 10 | `auth/two-factor/verify-totp` | POST | `/api/auth/two-factor/verify-totp` |
| 11 | `auth/two-factor/verify-backup-code` | POST | `/api/auth/two-factor/verify-backup-code` |

---

## 3. Wrapper 行为

`withApiLogging(route, handler)`：

1. 从 `request.headers` 读 `x-request-id`；开始计时。
2. 调用原 handler，**原样返回 Response**（status/headers/Set-Cookie/body/stream 不变）。
3. 记录 `http_request`：`requestId/route/method/status/durationMs`。
4. 状态分级：2xx/3xx `info`；4xx `warn`；5xx `error`。
5. 不读取 body、不 clone/重建 Response、不记录 query/headers/Cookie。
6. handler 抛错且未自行捕获：wrapper 调用 `apiError(error, { requestId, route, method, durationMs })`，返回标准 500/4xx；`unhandled_api_error` 只由 `apiError` 记录一次；`http_request` 只记摘要。
7. handler 已用 `apiError` 捕获：wrapper 只记 `http_request`，不重复记录错误详情。

---

## 4. 覆盖矩阵

| 场景 | 测试 | 结果 |
|---|---|---|
| 成功：`/api/auth/me` 登录后 200 | auth 集成 | 通过；`http_request` 200/requestId |
| 成功：guest 创建 200 | auth 集成 | 通过；`http_request` 200 |
| 业务失败：未登录 me 401 | auth 集成 | 通过；`http_request` warn 401；无 `unhandled_api_error` |
| 业务失败：无效 register 400 | auth 集成 | 通过；`http_request` warn 400；无错误详情 |
| 抛错：handler 直接 throw | wrapper 单测 | 通过；`http_request` 500 + `unhandled_api_error` 各 1 次；无第二次详情 |
| 抛错：AppError | wrapper 单测 | 通过；403；无 `unhandled_api_error` |
| 全部 10 文件/11 handler | auth 集成 | 每个 route 都出现 `http_request`；GET/POST catch-all 均覆盖 |
| requestId 贯穿 | wrapper/auth 测试 | `http_request.requestId` 与请求 `x-request-id` 一致 |
| 敏感字段 | wrapper/auth 测试 | body/email/password/token/Cookie/query 不出现在摘要 |
| API 响应不变 | wrapper/auth + 既有 auth 测试 | status/body/Set-Cookie 原样；全量测试通过 |

---

## 5. 日志样例（脱敏）

成功：

```json
{"at":"2026-11-26T12:00:00.000Z","level":"info","event":"http_request","requestId":"req-auth-batch-1","route":"/api/auth/me","method":"GET","status":200,"durationMs":2.1}
```

业务失败（warn）：

```json
{"at":"2026-11-26T12:00:01.000Z","level":"warn","event":"http_request","requestId":"req-auth-batch-1","route":"/api/auth/me","method":"GET","status":401,"durationMs":0.8}
```

异常（两次记录，摘要 + 详情各一次）：

```json
{"at":"2026-11-26T12:00:02.000Z","level":"error","event":"http_request","requestId":"req-wrapper-1234","route":"/api/auth/throw","method":"POST","status":500,"durationMs":1.2}
{"at":"2026-11-26T12:00:02.001Z","level":"error","event":"unhandled_api_error","requestId":"req-wrapper-1234","route":"/api/auth/throw","method":"POST","status":500,"errorName":"Error","errorCode":"INTERNAL"}
```

- `http_request` 不包含 `errorMessage/stack/errorName`。
- 敏感字段检查：构造 body `a@example.com password=secret token=abc`、query `secret=query`，日志不含这些值；guest body 昵称不出现。

---

## 6. API 响应 / 权限 / 业务未变

- Wrapper 不修改 Response 对象；单测断言 status/body/Set-Cookie 原样。
- `me` 未登录响应 body 保持 `{ok:false,error:{code:"UNAUTHENTICATED",message:"请先登录"}}`。
- 认证/权限/限流/审计代码未改；Existing auth tests 全量通过。
- Better Auth catch-all 仅增加外层计时与摘要，`handlers.GET/POST` 原样调用；响应透传。

---

## 7. 验证

定向：

```text
tests/unit/with-api-logging.test.ts
tests/integration/p4-3-p1-stage2-auth.test.ts
6/6 通过
```

全量：

```text
npm.cmd run verify
lint 通过
typecheck 通过
47 个测试文件 / 254 项通过
build / standalone 通过
```

测试前创建 `docs/team/locks/test.lock`，完成后已删除。

---

## 8. 未覆盖 / 边界

- 仅 auth 批次；admin/rooms/games 请求完成日志未做。
- P2（告警/logrotate/飞书/Caddy 访问日志/ALS）未做。
- `withApiLogging` 对未捕获抛错会返回标准 JSON 500（`apiError`），而不是 Next 默认错误页；正常/业务失败响应不变。此路径有单测。
- 未做真实浏览器/Caddy/VPS；未改 Caddy。
- 未 commit/push、未部署、未执行 production migration、未新增依赖、未读 `.env`/密钥。

---

## 9. 结论

Auth 批次完成：10 文件/11 handler 均有 `http_request` 完成摘要，requestId 贯穿，4xx/5xx 分级，异常详情不重复；API 响应、权限与业务行为保持，47 文件/254 项全量验证通过。下一批 admin 需单独确认。
