# P4-3 P1 阶段二 auth 批次验收

> 日期：2026-11-27
> 结论：**auth 批次通过；admin / rooms / games 未做。**
> 边界：仅本机；未改响应/权限/业务；未做 P2/Caddy/VPS/部署/commit。

## 1. 覆盖范围

10 个 Route 文件 / 11 个 handler：

- `auth/[...all]` GET、POST
- `auth/me` GET
- `auth/register` POST
- `auth/guest` POST
- `auth/logout-all` POST
- `two-factor/enable` POST
- `two-factor/get-totp-uri` POST
- `two-factor/generate-backup-codes` POST
- `two-factor/verify-totp` POST
- `two-factor/verify-backup-code` POST

全部通过 `withApiLogging` 记录 `http_request`。

## 2. Wrapper 行为

- 读取 `x-request-id`、计时、记录 `http_request`：`requestId/route/method/status/durationMs`。
- 2xx/3xx `info`；4xx `warn`；5xx `error`。
- 不读 body、不 clone/重建 Response、不记录 query/headers/Cookie；Set-Cookie/stream 原样透传。
- `http_request` 不含 `errorMessage/stack/errorName`。
- 未捕获抛错由 `apiError` 记一次 `unhandled_api_error`；wrapper 只记摘要，不重复详情。
- 已捕获的 AppError/Zod/业务错误只记 `http_request` 摘要。

## 3. 测试结果

独立复跑：

```text
tests/unit/with-api-logging.test.ts
tests/integration/p4-3-p1-stage2-auth.test.ts
→ 2 files / 6 tests passed
```

全量 `npm run verify`：**通过**，退出码 0（47 文件 / 254 项 + build + standalone）。

覆盖证据：

- 成功：`/api/auth/me` 200、guest 200。
- 业务失败：未登录 401、无效 register 400；均无 `unhandled_api_error`。
- 异常：handler 抛错 → `http_request` 500 + `unhandled_api_error` 各 1 条。
- requestId：所有摘要与请求 `x-request-id` 一致。
- 敏感字段：email/password/token/Cookie/query/guest 昵称不出现在日志。
- API 响应/Set-Cookie/权限行为未变；既有 auth 测试通过。

## 4. 已知边界

- catch-all 统一使用 route 模板 `/api/auth/[...all]`，日志中无法区分 `sign-in`/`sign-up`/`sign-out` 具体子路径；这是固定模板的取舍，未记录 pathname/query。
- `http_request` 是完成摘要，不含错误详情；异常详情依赖 `unhandled_api_error` 一次记录。
- auth 无 SSE，本批不涉及流式响应。
- admin / rooms / games 未做；P2 未做。
- 未改 Caddy、未连 VPS、未部署、未 commit、未新增依赖。

## 5. 结论

auth 批次通过。可进入 admin 批次，需单独批准。
