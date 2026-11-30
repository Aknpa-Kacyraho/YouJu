# P4-3 P1 阶段一验收（Health + SSE 5 连接脚本）

> 日期：2026-11-26
> 结论：**阶段一通过；阶段二（42 route 日志）与 P2 未做。**
> 边界：仅本机；未改 Caddy、未连 VPS、未部署、未执行生产 migration、未 commit/push；play 仍 404。

## 1. Health

### 测试

独立复跑：

```text
tests/integration/health-enhanced.test.ts
→ 6 tests passed
```

全量 `npm run verify`：**通过**，退出码 0（45 文件 / 248 项 + build + standalone）。

### 语义

| 场景 | HTTP | 状态 |
|---|---|---|
| DB 可用、migration 完成、无 stale | 200 | `ok` |
| stale SETTLING（>5 分钟或 `settleStartedAt` 为空） | 200 | `degraded` + `SETTLING_STALE` |
| DB 不可用 | 503 | `DB_UNAVAILABLE` |
| migration 未完成/查询失败 | 503 | `MIGRATION_UNFINISHED` / `MIGRATION_UNAVAILABLE` |
| settling 查询失败/表缺失 | 503 | `SETTLING_UNAVAILABLE` |

- stale 阈值 5 分钟；正常短时 SETTLING 不算 stale。
- health 只读，测试断言 GET 后 SETTLING 状态与 `settleStartedAt` 未变。
- 响应不含 `DATABASE_URL`、`file:`、SQL、错误文本、路径、连接串、game 内容。
- Caddy 根域/play `/api/health` 404 未改。

## 2. SSE 5 连接脚本

补丁后实际运行（专用临时库 `.tmp/sse-check/youju.db` + 独立 standalone，运行后清理）：

```json
{"ok":true,"baseUrl":"http://127.0.0.1:3100","checks":{"health":{"status":200},"guestCount":2,"roomCount":2,"connections":{"requested":5,"ready":5},"perUserLimit":{"status":429,"code":"RATE_LIMITED"},"heartbeat":{"seen":true,"timeoutMs":20000},"reconnect":{"status":200,"ready":true},"cleanup":{"closed":true}},"durationMs":15910}
```

验证：

- 2 游客 + 2 房间、5 条 SSE 全部 ready。
- 每用户每房间第 3 条 → 429 `RATE_LIMITED`。
- 15 秒 `: ping` 收到。
- abort 后 500ms 重连成功。
- 全部连接关闭；`closeAll` 幂等。
- 非 loopback 拒绝：`NON_LOOPBACK`，退出码 1。
- `Content-Type: text/event-stream` 断言已补。
- ready 失败时连接主动 abort/cancel，不进入 `connections`，不泄漏。
- 输出不含 Cookie/token/请求头/完整响应体。

重复运行受本地游客/房间限流影响；脚本提示重启本地进程或换临时库。未指向开发库/生产。

## 3. 已知边界

- Health 的 DB/migration 故障用 mock 注入，不是真实 SQLite 故障。
- SSE 脚本不覆盖对局 SSE、房间 50 / 对局 100 / 全局 500 容量压测、真实 Caddy/代理/网络断开；这些属于 P4-4 或后续容量测试。
- 脚本运行依赖专用临时库；未做自动化跨进程编排（需人工启动 standalone）。
- 未改 Caddy；根域/play `/api/health` 仍 404。
- 未部署、未连 VPS、未 commit/push、未新增依赖。

## 4. 结论

阶段一通过。可进入阶段二：42 route 请求完成日志，按 auth/admin/rooms/games 分批。阶段二需单独批准。
