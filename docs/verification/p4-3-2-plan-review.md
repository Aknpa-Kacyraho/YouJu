# P4-3.2 可观测性方案审查

> 日期：2026-11-26
> 审查对象：`docs/verification/p4-3-2-observability-plan.md`
> 结论：**方案完整，推荐 P0 先行；P1/P2 分批。当前不改代码。**

## 1. 关键判断

| 设计 | 判断 | 理由 |
|---|---|---|
| 零依赖 `src/lib/logger.ts` | 同意 | 单实例、低流量、无外送；pino/winston 的体积和生命周期成本不划算 |
| 单行 JSON + 允许列表字段 | 同意 | 比“序列化任意对象再脱敏”安全；denylist 作第二层 |
| `proxy.ts` 注入 `x-request-id` | 同意 | 符合 Next 16“proxy 不依赖共享模块”的约束；不假设 ALS 会传播 |
| 不依赖 `AsyncLocalStorage` | 同意 | Next 16 没有通用请求上下文 hook；ALS 只作为 P2 可选项 |
| health 200 `degraded`（stale SETTLING） | 有条件同意 | 避免容器反复重启；需确认 5 分钟阈值不会掩盖真实故障 |
| SSE 5 连接脚本 | 同意 | 本机、JSON、不输出 Cookie/Token；注意本地限流，一次成功运行即可 |
| 飞书 `BACKUP_ALERT_FORMAT=feishu` | 建议后置 | 当前 generic webhook 已够用；等实际接飞书再启用，避免提前扩大配置面 |
| Caddy 访问日志 | 同意 P4-3 不启用 | 访问日志含 IP/UA，需要额外脱敏；P4-4 再评估 |
| P1 全量 42 route | 分批实施、全量验收 | 先 auth/admin/rooms/games 的 mutation + SSE；最终验收必须全覆盖 |

## 2. 需要确认的口径

1. **P0 范围**：`logger.ts` + `requestId` + 15 处 `console.error` 迁移；不改业务行为。
2. **health**：stale SETTLING 阈值 5 分钟；DB 失败/未完成 migration 返回 503；stale 返回 200 `degraded`。
3. **告警**：首版保留 generic webhook，不启用 `BACKUP_ALERT_FORMAT=feishu`。
4. **Caddy 访问日志**：P4-3 继续不启用，P4-4 再评估。
5. **P1 分批**：先关键 mutation + SSE，最终验收覆盖全部 42 个 route。

## 3. 风险

- Next 16 的 `NextResponse.rewrite` 请求头透传、`onRequestError`、RSC `headers()` 需真实构建验证；方案已基于本地文档，但仍需 P0 实施时验证。
- 500 连接下 health/请求日志成本未测；P4-4 仍需真实 Caddy/SSE 验证。
- SSE 脚本受本地游客/房间限流影响；重复运行需重启本地进程或换测试库。
- P1 全量 42 route 的 wrapper 改造面较大；分批实施，避免一次改太多。

## 4. 建议

**批准 T-029 P0（统一日志 + requestId）先实施；P1/P2 等 P0 验收后再排。**

P0 验收：logger 单测（JSON/级别/脱敏/错误）、requestId 在 Route Handler 与 RSC 可见、15 处迁移、`verify` 通过、不新增依赖。

当前未改代码、未跑测试、未改数据库、未连 VPS、未 commit/push。
