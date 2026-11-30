# P4-3.1 可观测性只读盘点

> 日期：2026-11-26
> 状态：**只读盘点完成；未改代码/配置；P4-3 实现未开始；P4-1 冻结；play 仍 404**
> 范围：应用日志、请求可定位性、健康检查、迁移/备份/恢复失败可见性、通知、日志轮转、SSE 5 连接短测
> 不包含：Prometheus/Grafana/Sentry、付费监控、VPS、生产配置、P4-1

---

## 1. 盘点方法

- 静态检查 `src/`、`scripts/`、`Dockerfile`、`docker-compose.yml`、`Caddyfile`、`deploy/`。
- 搜索 `console.error`、`LOG_LEVEL`、`requestId`、`health`、`alert`、`logrotate`、SSE 测试。
- 读取 P4-1 验收记录与 `docs/decisions/p4-2-p4-3-scope.md` 的 P4-3 最低要求。
- 未启动服务、未注入失败、未连接 VPS、未修改任何文件。

---

## 2. 现状

### 2.1 应用日志

- 没有 `src/lib/logger.ts`（`ARCHITECTURE.md` 中的目录说明已过期）。
- 应用使用 **15 处 `console.error` 事件名**，主要分布在：
  - `src/lib/api.ts`：`unhandled_api_error`
  - `src/app/error.tsx`：`app_error`
  - `src/app/api/auth/guest/route.ts`
  - `src/app/api/auth/register/route.ts`
  - `src/platform/auth/totp.ts`
  - `src/platform/engine/definitions.ts`
  - `src/platform/persistent/settlement/settle.ts`
  - `src/platform/persistent/create-game.ts`
- 输出为普通文本/对象，不是统一 JSON；没有 `level`、`route`、`requestId`、`status`、`durationMs`、`errorCode`。
- `LOG_LEVEL` 存在于 `.env.example` / `ARCHITECTURE.md`，但代码**没有读取**。
- 没有应用请求日志，也没有请求 ID。
- Caddyfile 没有显式 `log` 指令；Caddy 访问日志未启用。
- Docker `json-file` 日志驱动会收集 stdout/stderr，但不能把文本自动变成结构化字段。

### 2.2 健康检查

- `/api/health` 存在，执行 `SELECT 1` 并返回：
  - `ok`、`db.ok`、`db.latencyMs`、`version`、`uptimeSeconds`。
- Dockerfile/Compose 有容器 healthcheck，调用内部 `http://127.0.0.1:3000/api/health`。
- Caddy 在根域显式拦截 `/api/health` → 404；play 全路径 404；app 端口不公网暴露。
- `host-routing.test.ts` 覆盖 loopback 健康检查路由。
- 当前健康检查只验证 DB 可连接；不检查 migration 版本、`SETTLING` 遗留或备份新鲜度。

### 2.3 迁移 / 备份 / 恢复失败可见性

已有：

- `scripts/p4-1-lib.mjs` 的 `log()` 输出 JSON：`at/event/...`。
- `migrate-deploy-safe.mjs`：
  - 迁移前备份；
  - 失败写 `migration_failed` / `migration_safe_failed`；
  - 调用 `sendAlert`；
  - 退出码非 0。
- `runBackup`：
  - 成功 `backup_succeeded`；
  - 失败 `backup_failed` + `sendAlert`。
- `runRestore`：
  - 成功 `restore_succeeded`；
  - 失败 `restore_failed` + `sendAlert`。
- `restore-smoke.mjs`：
  - 成功/失败 JSON；
  - **失败不调用 `sendAlert`**。
- `sendAlert`：
  - 读取 `BACKUP_ALERT_WEBHOOK`；
  - POST 扁平 JSON `{ at, event, reason }`；
  - 5 秒超时，无重试；
  - 失败只写 `alert_failed`。
- P4-1 验收已覆盖 `backup_failed` / `restore_failed` / `migration_failed` / `migration_safe_failed` webhook。

尚未覆盖：

- 飞书自定义机器人要求 `msg_type` / `content` 结构，当前 payload 不能直接发送到飞书；需要适配器或通用 relay。
- `restore-smoke` 失败无通知。
- 部署失败没有统一脚本/告警，依赖人工看 Compose 日志。
- 迁移时 `prisma migrate deploy` 的原始输出会直接进入 stdout，非 JSON。

### 2.4 日志轮转

已有：

- Compose `x-logging`：`json-file`，`max-size: 10m`，`max-file: 3`；
- 应用于 app、caddy、migrate、backup 容器。
- 磁盘/容器检查在 `deploy/README.md` 中为人工步骤。

缺口：

- `backup.cron.example` 写入 `/var/log/youju-backup.log`，只写“建议配置 logrotate”，仓库未提供 logrotate 配置。
- Caddy 访问日志未启用，Docker 轮转只覆盖进程 stdout/stderr。
- 没有应用日志文件轮转需求（当前 stdout），但一旦引入文件日志需要定义。

### 2.5 SSE 5 连接短测

- 房间/对局 SSE 有连接上限、心跳、断开清理、权限撤销。
- `deploy/README.md` 只提供浏览器手工检查：`Content-Type`、15 秒 `: ping`、事件及时性、重连。
- 没有 `scripts/` 下可重复执行的 5 连接短测脚本。
- P4-3 验收要求“5 连接短测通过”，当前未满足自动化证据。

### 2.6 测试与文档

- 健康检查仅有 host-routing 测试，没有 `/api/health` 本身的路由/DB 失败测试。
- 日志没有测试。
- P4-1 有备份/恢复/迁移失败注入验收，但不是 P4-3 的应用日志验证。
- `ARCHITECTURE.md` 写有 `logger.ts`，实际不存在；`LOG_LEVEL` 也未读取。

---

## 3. 与 P4-3 最低要求的差距

| P4-3 要求 | 现状 | 差距 |
| --- | --- | --- |
| JSON 日志含时间、级别、route、requestId、状态、耗时、错误码 | 无统一 logger；仅事件名 | **主要缺口** |
| 不记录密码/Token/Cookie/state/payload/聊天/邮箱/IP | 现有日志基本遵守；无统一过滤机制 | 需要 logger 层面约束与测试 |
| Docker 日志轮转 | 已配置 10m × 3 | 通过 |
| 内部 health + DB | 已有；公网 404 | 基本通过；可决定是否增加 migration/SETTLING 检查 |
| 迁移/备份/恢复失败日志/通知 | 已有 JSON + 通用 webhook | restore-smoke 未告警；飞书需适配 |
| 磁盘/容器/证书人工检查 | 文档已有 | 可接受 |
| SSE 5 连接短测 | 仅手工浏览器检查 | **缺脚本/自动证据** |
| 重启后日志/健康可用 | 未验证 | P4-3 验收阶段补 |

---

## 4. 建议的最小实现范围（P4-3.2）

1. **统一 JSON logger**
   - 新增 `src/lib/logger.ts`；
   - 字段：`at`、`level`、`event`、`route`、`requestId`、`status`、`durationMs`、`errorCode`；
   - `LOG_LEVEL` 生效；
   - 禁止字段由 helper 控制，不传原始 payload/state/token/Cookie。
2. **请求 ID**
   - 在 `src/proxy.ts` 为请求生成/透传 `x-request-id`，并写回响应头；
   - API/页面错误日志读取该 ID；
   - 不记录 IP 原文。
3. **替换现有 15 处 console 事件**
   - 保持事件名，迁移到 logger；
   - `apiError` 记录 route/requestId/status/errorCode；
   - 不改变 API 错误响应内容。
4. **健康检查**
   - 保持 DB `SELECT 1`；
   - 是否增加 migration 完成度/SETTLING 检查，需确认；建议先只加 migration 版本可观测字段，不改变 200/503 语义。
5. **失败通知**
   - `restore-smoke` 失败调用 `sendAlert`；
   - 增加飞书适配器或明确“只支持通用 webhook”；
   - 保持无 webhook 时静默并记录日志。
6. **日志轮转**
   - 增加主机 `/var/log/youju-backup.log` 的 logrotate 示例；
   - Docker 轮转保持。
7. **SSE 5 连接短测**
   - 新增本机脚本：5 条并发 SSE、心跳、事件、断开清理、连接计数；
   - 不记录 Cookie/Token。
8. **测试**
   - logger 字段/level/敏感字段过滤；
   - requestId 生成与透传；
   - health 200/503；
   - 5 连接脚本或等价集成测试。

---

## 5. 待确认决策

1. `LOG_LEVEL` 保留并实现，还是从配置中移除？建议保留并实现。
2. 健康检查是否只做 DB `SELECT 1`，还是增加 migration/SETTLING 检查？建议先保持 DB 可用性，附加 migration 版本字段。
3. 飞书通知采用：
   - 通用 webhook（现状，外部 relay 适配）；或
   - 新增极小的飞书 payload 适配器（无新依赖）。
4. Caddy 访问日志是否启用？若应用 logger 已覆盖请求，可先不启用。
5. SSE 5 连接短测放在本机脚本还是集成测试；建议脚本 + 手动记录。

---

## 6. 边界

- 本盘点只读；未改代码、配置、schema、migration 或数据库；
- 未连接 VPS、未部署、未开放 play、未接入 P4-1；
- 未 commit / push。
