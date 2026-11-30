# P4-3 P1 阶段二：Admin Route 请求完成日志（按排障价值筛选）

> 日期：2026-11-26
> 状态：**仅 admin 批次；rooms/games 未做；P2 未做；未改 Caddy/VPS/生产**
> 范围：`src/app/api/admin/**` 16 文件 / 18 handler 中，选择 12 个高排障价值 handler 包装
> 依据：`docs/verification/p4-3-p1-stage2-auth-acceptance.md`、`src/lib/with-api-logging.ts`、`docs/verification/p4-3-2-observability-plan.md` §2.4

---

## 1. 加/不加矩阵

| Route / handler | 是否加 | 理由 |
|---|---|---|
| `users/[id]/status` POST | **加** | 用户状态变更、Session 全删、SSE 全断；高影响、需 requestId/耗时定位 |
| `users/[id]/role` POST | **加** | 权限提升/降级；高影响 |
| `users/[id]/sessions/revoke` POST | **加** | Session 撤销、SSE 断连；A2 链路排障 |
| `security/revoke-all-sessions` POST | **加** | 全站 Session 撤销；最高风险操作 |
| `messages/[id]/delete` POST | **加** | 内容删除/隐私相关；需确认是否成功、耗时 |
| `admin/games` POST（创建长期游戏） | **加** | 创建事务、参与者校验、可能超时；高影响 |
| `games/[gameId]/days/[dayNumber]/lock` POST | **加** | 生命周期状态变更；结算链路 |
| `.../preview` POST | **加** | 结算预览、哈希/规则版本排障 |
| `.../settle` POST | **加** | 最终结算；失败/重试关键 |
| `.../rollback` POST | **加** | 回滚；高风险、需审计/请求关联 |
| `.../pause` POST | **加** | 长期游戏暂停；状态一致性 |
| `.../resume` POST | **加** | 长期游戏恢复；状态一致性 |
| `admin/games` GET（列表） | 不加 | 只读分页；无状态变更，日志价值低；已有 API 数据 |
| `games/[gameId]` GET（详情） | 不加 | 只读详情；排障价值有限 |
| `invites` GET（列表） | 不加 | 只读列表；低价值 |
| `invites` POST（创建） | 不加 | `AdminAuditLog` 已记录 `INVITE_CREATED`；失败主要是 400/429，影响面小；不重复包装 |
| `invites/[id]` GET | 不加 | 只读详情；低价值 |
| `invites/[id]/revoke` POST | 不加 | `AdminAuditLog` 已记录 `INVITE_REVOKED`；影响面小；不重复包装 |

覆盖：**12 个 handler / 12 个文件**（`admin/games` 文件只包装 POST，GET 不加）。
未覆盖：6 个 handler（4 个只读 + 2 个邀请 mutation，理由如上）。

---

## 2. 修改文件

| 文件 | 改动 |
|---|---|
| `admin/users/[id]/status/route.ts` | 包装 POST |
| `admin/users/[id]/role/route.ts` | 包装 POST |
| `admin/users/[id]/sessions/revoke/route.ts` | 包装 POST |
| `admin/security/revoke-all-sessions/route.ts` | 包装 POST |
| `admin/messages/[id]/delete/route.ts` | 包装 POST |
| `admin/games/route.ts` | 只包装 POST；GET 保持未包装 |
| `admin/games/[gameId]/days/[dayNumber]/lock/route.ts` | 包装 POST |
| `.../preview/route.ts` | 包装 POST |
| `.../settle/route.ts` | 包装 POST |
| `.../rollback/route.ts` | 包装 POST |
| `.../pause/route.ts` | 包装 POST |
| `.../resume/route.ts` | 包装 POST |
| `tests/integration/p4-3-p1-stage2-admin.test.ts`（新增） | 成功 + 全 12 handler + requestId |
| `STATUS.md` / `MEMORY.md` | 进度与长期事实 |

未改：API 响应、权限、限流、审计、业务逻辑、Caddy、schema/migration、依赖、UI。

---

## 3. Wrapper 行为

复用 `withApiLogging`：

- `http_request`：`requestId/route/method/status/durationMs`。
- 2xx/3xx `info`；4xx `warn`；5xx `error`。
- 不读 body/query/Cookie；不记录 email/token/state/payload/聊天正文。
- 已捕获 `AppError`/Zod/业务错误只记摘要；未捕获异常由 `apiError` 记录一次 `unhandled_api_error`，wrapper 不重复。
- `AdminAuditLog` 保持不变；wrapper 不替代审计、不记录业务详情。

---

## 4. 测试与覆盖

`tests/integration/p4-3-p1-stage2-admin.test.ts`（2 项）+ 复用 `tests/unit/with-api-logging.test.ts`（4 项）→ **6/6 通过**。

| 场景 | 证据 |
|---|---|
| 成功 mutation | `users/[id]/status` 200，响应 `{userId,status}` 不变；`USER_STATUS_CHANGED` 审计存在，actor/target 正确，无邮箱 |
| 业务失败 | 12 个选中 handler 无 admin Session 均 401；`http_request` warn，无 `unhandled_api_error` |
| 异常 | wrapper 单测：handler 抛错 → `http_request` 500 + `unhandled_api_error` 各 1 次；AppError → 4xx，无 detail |
| requestId | 12 个摘要的 `requestId` 均为请求头值 |
| 敏感字段 | wrapper 单测 body/email/password/token/Cookie/query 不出现；审计 detail 无邮箱 |
| API/权限/审计不变 | status 响应/审计断言；12 handler 无权限均 401；全量测试通过 |

日志样例（成功）：

```json
{"at":"2026-11-26T12:00:00.000Z","level":"info","event":"http_request","requestId":"req-admin-batch-1","route":"/api/admin/users/[id]/status","method":"POST","status":200,"durationMs":2.4}
```

业务失败（warn）：

```json
{"at":"2026-11-26T12:00:01.000Z","level":"warn","event":"http_request","requestId":"req-admin-batch-1","route":"/api/admin/games/[gameId]/days/[dayNumber]/settle","method":"POST","status":401,"durationMs":0.7}
```

---

## 5. 验证

```text
npm.cmd run verify
lint 通过
typecheck 通过
48 个测试文件 / 256 项通过
build / standalone 通过
```

测试前创建 `docs/team/locks/test.lock`，完成后已删除。

---

## 6. 未覆盖 / 边界

- 仅 admin 批次；rooms/games 批次未做。
- 6 个 admin handler 未包装：4 个只读 + 2 个邀请 mutation（理由见矩阵）。
- P2（告警/logrotate/飞书/Caddy 访问日志/ALS）未做。
- 未做真实浏览器/Caddy/VPS；未改 Caddy。
- 未 commit/push、未部署、未执行 production migration、未新增依赖、未读 `.env`/密钥。
- 未改响应/权限/审计/业务；全量既有测试通过。

---

## 7. 结论

Admin 批次按排障价值选择性覆盖 12/18 handler：高风险状态变更、Session 撤销、内容删除、游戏创建/结算/回滚均有 `http_request` 摘要；只读和低影响邀请 mutation 跳过并说明理由。完成后暂停，等待 rooms 批次确认。
