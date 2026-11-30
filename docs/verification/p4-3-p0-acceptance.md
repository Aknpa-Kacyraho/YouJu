# P4-3 P0 结构化日志与 requestId 验收

> 日期：2026-11-26
> 结论：**P4-3 P0 通过；P1/P2 未做，不能宣称可观测性完成。**
> 范围：零依赖 JSON logger、requestId 注入、15 处迁移、脱敏、测试/文档。

## 1. 实现审查

- `src/lib/logger.ts`：零依赖，单行 JSON；字段允许列表；`LOG_LEVEL` 过滤；字符串去 CR/LF/控制字符并截断；`safeError` 不含 stack；`errorMessage` 仅 debug。
- `src/lib/request-id.ts`：`newRequestId` / `normalizeRequestId` / `requestIdFromHeaders`。
- `src/proxy.ts`：每个请求生成新 ID，忽略客户端传入；写入上游请求头与响应头；next/rewrite/redirect/notFound 都覆盖。
- `src/instrumentation.ts`：`onRequestError` 记录 requestId/route/method/error，不读 Cookie/body；route 去掉 query。
- `src/lib/api.ts`：`apiError` 接受可选 `requestId/route/method/durationMs`；未预期错误走 logger。
- 15 处迁移完成；服务端业务代码无剩余 `console.error`，仅客户端 `error.tsx` 与 logger 自身 stderr 写入点。

## 2. requestId 覆盖范围

**有 requestId：**

- guest 昵称更新失败
- register 邀请/注册错误
- TOTP verify 后处理失败
- SSE 心跳失败（房间/对局）
- sign-out 清理失败

**无 requestId（已逐条列出原因）：**

- `apiError` 默认调用（P0 未传 context；P1 全量 wrapper 补）
- engine definitions 4 处（引擎层无请求上下文）
- `persistent/create-game`
- `persistent/settlement/settle`
- session-revocation / stream-access / session-heartbeat 的服务层日志
- 客户端 `error.tsx`

不使用 AsyncLocalStorage 或模块级全局变量伪造关联。

## 3. 脱敏与日志样例

双层防线：允许列表 + denylist + 值级脱敏（邮箱、IPv4/IPv6、Bearer、`session_token=`、AGE secret）；CR/LF/控制字符清理；reason 1000、其他 500 字符截断。

HTTP 错误样例：

```json
{"at":"2026-11-26T14:00:00.000Z","level":"error","event":"unhandled_api_error","requestId":"req-error-1234","route":"/api/test","method":"POST","durationMs":4.6,"errorName":"Error","status":500,"errorCode":"INTERNAL"}
```

后台事件样例：

```json
{"at":"2026-11-26T14:00:02.000Z","level":"error","event":"game_state_create_failed","gameType":"demo-quick","errorName":"Error"}
```

测试构造 password/token/Cookie/邮箱/IP/state/payload/聊天正文，断言不出现；guest 测试断言昵称不出现；`onRequestError` 断言 query 不出现。

## 4. 测试

独立复跑：

```text
logger.test.ts
request-id.test.ts
request-id-proxy.test.ts
p4-3-p0-request-id.test.ts
→ 4 files / 14 tests passed
```

全量 `npm run verify`：**通过**（lint / typecheck / 44 文件 242 项 / build / standalone，退出码 0）。

## 5. 已知边界

- P0 **不是全量 42 route 请求日志覆盖**；`unhandled_api_error` 的 requestId 依赖调用方传 context，P1 wrapper 补齐。
- 引擎/结算/服务层日志无请求上下文，requestId 为空。
- RSC 未新增 P0 日志；`onRequestError` 的真实框架请求头透传未在真实构建中验证（测试为直接调用）。
- 客户端 `error.tsx` 保留浏览器 console。
- P1 未做：health 增强、全量 route 请求完成日志、SSE 5 连接脚本。
- P2 未做：告警、logrotate、飞书、Caddy 访问日志、ALS。
- 未做真实浏览器/Caddy/VPS/日志轮转/高流量性能验证。
- 未 commit/push、未部署、未改 Caddy、未执行 production migration、未新增依赖。

## 6. 结论

P0 的 logger、requestId、15 处迁移、脱敏与测试均通过。可以进入 P1，但 P1 需单独批准；当前不能宣称可观测性完成，也不能把 P0 等同于全量请求日志。
