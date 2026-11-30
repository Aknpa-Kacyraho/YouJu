# P4-3 P1 阶段一：Health 增强 + SSE 5 连接短测实施记录

> 日期：2026-11-26
> 状态：**阶段一本机实现与验证完成；阶段二（42 route 请求日志）与 P2 未做；未改 Caddy/VPS/生产**
> 范围：`/api/health` 扩展、`scripts/sse-5-connection-check.mjs`
> 依据：`docs/verification/p4-3-2-observability-plan.md` §3/§4、`docs/verification/p4-3-p0-acceptance.md`

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/platform/db/health.ts` | DB SELECT 1 + migration 状态 + SETTLING active/stale；stale 阈值 5 分钟 |
| `src/app/api/health/route.ts` | 200/503/degraded 语义、warnings、总延迟、health_degraded 日志；保持 no-store |
| `scripts/sse-5-connection-check.mjs`（新增） | 本机 loopback 5 连接短测；JSON 输出 |
| `tests/integration/health-enhanced.test.ts`（新增） | 6 个 health 测试 |
| `docs/verification/p4-3-p1-sse-check-result.json`（新增） | 实际运行 JSON 结果 |
| `STATUS.md` / `MEMORY.md` | 进度与长期事实 |

未改：Caddy、Compose、schema、migration、依赖、认证/权限/SSE 撤销行为、API 响应 envelope、UI。

---

## 2. Health 行为

### 2.1 响应样例（实际临时库）

```json
{
  "ok": true,
  "data": {
    "status": "ok",
    "db": { "ok": true, "latencyMs": 28 },
    "migrations": {
      "ok": true,
      "applied": 9,
      "latest": "20261126120000_p4_2_3_admin_totp",
      "unfinished": 0
    },
    "settling": { "ok": true, "active": 0, "stale": 0, "staleThresholdMs": 300000 },
    "warnings": [],
    "version": "0.1.0",
    "uptimeSeconds": 0,
    "latencyMs": 29
  }
}
```

字段：

- `db.ok/latencyMs`：`SELECT 1` 结果和耗时。
- `migrations.applied/latest/unfinished`：固定表名 `_prisma_migrations` 的只读查询；`latest` 只返回名称，不含 SQL/路径。
- `settling.active/stale`：`GameDay.status=SETTLING` 总数；`settleStartedAt` 早于 5 分钟或为空计为 stale。
- `warnings`：稳定代码，不返回错误文本。
- `latencyMs`：整个 health 请求耗时。
- `EXPECTED_MIGRATION` 未实现（方案中的可选项）；当前只报告最新的已应用 migration。

### 2.2 状态语义

- **200 `ok`**：DB 可用、migration 查询成功且 `unfinished=0`、settling 查询成功、无 stale。
- **200 `degraded`**：上述条件基本满足，但 `settling.stale > 0`；`warnings:["SETTLING_STALE"]`。
- **503**：DB 不可用 → `DB_UNAVAILABLE`；migration 查询失败 → `MIGRATION_UNAVAILABLE`；存在未完成 migration → `MIGRATION_UNFINISHED`；settling 查询失败/关键表缺失 → `SETTLING_UNAVAILABLE`。
- Health 只读，不修改 SETTLING；启动恢复仍由 `recoverSettlingDays` 负责。

### 2.3 不泄露

响应与日志不包含 DB 错误文本、SQL、路径、连接串、Secret、game 内容。测试：
- 强制 DB 失败响应不含 `forced db failure`、`secret path`、`file:`；
- 正常响应不含 `DATABASE_URL`、`SELECT`、`file:`；
- `health_degraded` 只记录 `count`，不含 gameId/state。

### 2.4 Caddy

Caddy 未改：根域 `/api/health` 继续 404；play 全路径 404；内部 health 仍只走容器内 `127.0.0.1:3000`。不把 health 变成公开状态页。

---

## 3. Health 测试结果

`tests/integration/health-enhanced.test.ts`，**6/6 通过**：

1. 正常 200：字段齐全、migration 数量/最新名、settling 0、warnings 空。
2. DB 失败 503：`DB_UNAVAILABLE`，不泄露错误/路径。
3. 未完成 migration：503 + `MIGRATION_UNFINISHED`。
4. migration 查询失败：503 + `MIGRATION_UNAVAILABLE`。
5. stale SETTLING：200 `degraded`、`active=1/stale=1`、`SETTLING_STALE`；日志 `health_degraded count=1`；GET 后 SETTLING 状态不变。
6. 正常短时 SETTLING：200 `ok`、`active=1/stale=0`、无 warning。

DB 故障/migration 查询失败通过 mock `prisma.$queryRaw` 注入；未做真实 SQLite 故障注入。

---

## 4. SSE 5 连接脚本

### 4.1 使用

```powershell
$env:SSE_CHECK_BASE_URL="http://127.0.0.1:3100"   # 默认 http://127.0.0.1:3000
node scripts/sse-5-connection-check.mjs
```

可选：

- `SSE_CHECK_TIMEOUT_MS=20000`（默认 20s）
- `SSE_CHECK_SKIP_PING=1`（跳过一次 `: ping`）
- 非 loopback（`localhost` / `127.0.0.1` / `::1` 以外）直接拒绝，输出 `stage:"base_url", code:"NON_LOOPBACK"`。

### 4.2 Content-Type 与失败清理补丁

- `openSse` 在 status 200 后检查 `content-type` 必须包含 `text/event-stream`；否则 `controller.abort()` + 取消 body，抛出 `INVALID_CONTENT_TYPE`，不读取/输出响应体。
- `open()` 只在 `ready` 成功后把 connection 放入 `connections`；`readUntil` 失败时在 catch 内 `controller.abort()` + `reader.cancel()`，避免连接/reader 泄漏；`closeAll()` 仍幂等。
- 本次补丁只改 SSE 脚本，未改 health、共享业务代码或测试。

### 4.3 实际运行 JSON

临时库：`.tmp/sse-check/youju.db`；独立 standalone 进程 `http://127.0.0.1:3100`；使用本地临时 `APP_URL` 和本地占位 `BETTER_AUTH_SECRET`，未指向开发库/生产。运行后已停止进程并清理临时库。

```json
{"ok":true,"baseUrl":"http://127.0.0.1:3100","checks":{"health":{"status":200},"guestCount":2,"roomCount":2,"connections":{"requested":5,"ready":5},"perUserLimit":{"status":429,"code":"RATE_LIMITED"},"heartbeat":{"seen":true,"timeoutMs":20000},"reconnect":{"status":200,"ready":true},"cleanup":{"closed":true}},"durationMs":15910}
```

保存于 `docs/verification/p4-3-p1-sse-check-result.json`。

### 4.4 临时库步骤（本机）

```powershell
$tmp = Join-Path (Get-Location) ".tmp\sse-check"
New-Item -ItemType Directory -Force $tmp | Out-Null
$db = (Join-Path $tmp "youju.db").Replace('\','/')
$env:DATABASE_URL = "file:$db"
npx.cmd prisma migrate deploy
# 独立进程（示例，必须使用本机临时 APP_URL/SECRET，不要指向开发库/生产）
$env:APP_URL="http://127.0.0.1:3100"
$env:PORT="3100"
$env:HOSTNAME="127.0.0.1"
$env:NODE_ENV="production"
$env:BETTER_AUTH_SECRET="<local-only-placeholder>"
node scripts/start-standalone.mjs
```

运行后停止进程并删除 `.tmp/sse-check`。本次已清理；未使用开发库 `data/youju.db` 或生产。

### 4.5 覆盖与边界

覆盖：

- 2 游客、2 房间（房间 A：游客1×2 + 游客2×1；房间 B：游客1×2）；
- 5 条 SSE `ready`；
- 每用户每房间第 3 条 429 `RATE_LIMITED`；
- 15s `: ping`（默认 20s 超时）；
- abort 后 500ms 重连成功；
- 全部 abort 清理；JSON 输出。

不覆盖：

- 房间 50/对局 100/全局 500 容量压测；
- 对局 SSE；
- 生产 Caddy/代理缓冲/真实网络断开；
- 浏览器 EventSource 行为。

重复运行：脚本消耗 2 游客 + 2 房间；游客/房间限流为 5/小时/IP（房间另有 5/小时/用户），短时间重复可能 429。脚本输出 `stage:"rate_limited"` 和 hint；需重启本地进程或换临时库，不伪造 IP、不改限流阈值。

---

## 5. 全量验证

```text
npm.cmd run verify
lint 通过
typecheck 通过
45 个测试文件 / 248 项通过
build / standalone 通过
```

定向 health：6/6。脚本实际运行：`ok:true`，durationMs=15910。非 loopback 拒绝测试：`{"ok":false,"stage":"base_url","error":{"code":"NON_LOOPBACK"}}`，exit 1。

本次 Content-Type/失败清理补丁只改 `scripts/sse-5-connection-check.mjs`，未重跑 vitest/全量 verify（按任务要求）；`node --check` 与 `npm.cmd run lint` 通过。阶段一全量 verify 基线仍为之前的 **45 文件 / 248 项**（health 未变）。

测试前创建 `docs/team/locks/test.lock`，完成后已删除。

---

## 6. 未验证 / 风险

- 阶段二未做：42 route 请求完成日志（T-035）。
- P2 未做：告警、logrotate、飞书、Caddy 访问日志、AsyncLocalStorage。
- Health DB 故障/迁移失败用 mock 注入；未做真实 SQLite 故障。
- `health_degraded` 只在 stale 时记录；DB/migration 失败的告警不在本阶段。
- SSE 脚本只覆盖房间 SSE，不覆盖对局/容量；临时库启动方式在文档中，不在仓库自动化。
- 未改 Caddy、未连 VPS、未部署、未执行 production migration、未 commit/push、未新增依赖、未读 `.env`/密钥。
- 临时库 `.tmp/sse-check` 已清理；未污染开发库/生产库。

---

## 7. 结论

Health 增强与 SSE 5 连接脚本阶段一完成：200/503/degraded 语义、migration/SETTLING 可见性、只读边界、5 连接/限流/心跳/重连/清理均有本机证据。阶段二与 P2 仍待单独批准。
