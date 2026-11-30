# P4-3 P1 阶段二 admin 批次验收

> 日期：2026-11-27
> 结论：**admin 批次通过；rooms / games 未做。**
> 边界：仅本机；未改响应/权限/审计/业务；未做 P2/Caddy/VPS/部署/commit。

## 1. 覆盖取舍

12 个高排障价值 handler 接入 `withApiLogging`：

- 用户 status / role
- 单用户 Session 撤销、全站 Session 撤销
- 消息删除
- 长期游戏创建（POST）
- lock / preview / settle / rollback / pause / resume

6 个未包装：

- `admin/games` GET、`admin/games/[gameId]` GET：只读列表/详情，排障价值有限
- `admin/invites` GET、`admin/invites/[id]` GET：只读
- `admin/invites` POST、`admin/invites/[id]/revoke` POST：已有 `INVITE_CREATED` / `INVITE_REVOKED` 审计，影响面较小，不重复包装

`admin/games` 文件只包装 POST，GET 保持未包装。

## 2. Wrapper 行为

- `http_request` 只记 `requestId/route/method/status/durationMs`。
- 2xx/3xx `info`；4xx `warn`；5xx `error`。
- 不读 body/query/Cookie；不记录 email/token/state/payload/聊天正文。
- 已捕获 AppError/Zod/业务错误只记摘要；未捕获异常保留一次 `unhandled_api_error`。
- `AdminAuditLog` 保持不变；wrapper 不替代审计、不记录业务详情。

## 3. 测试结果

独立复跑：

```text
tests/unit/with-api-logging.test.ts
tests/integration/p4-3-p1-stage2-admin.test.ts
→ 2 files / 6 tests passed
```

全量 `npm run verify`：**通过**，退出码 0（48 文件 / 256 项 + build + standalone）。

证据：

- 成功 mutation：`users/[id]/status` 200，响应 `{userId,status}` 不变；`USER_STATUS_CHANGED` 审计 actor/target 正确，无邮箱。
- 业务失败：12 个选中 handler 无 admin Session 均 401；只记 `http_request` warn，无 `unhandled_api_error`。
- 异常：wrapper 单测 500 + 详情各一次；AppError 4xx 无详情。
- requestId：12 个摘要与请求头一致。
- 敏感字段：body/email/password/token/Cookie/query 不出现。
- API/权限/审计：status 响应、审计断言、12 handler 401 均通过；全量既有测试通过。

## 4. 已知边界

- 6 个 admin handler 未包装：4 个只读 + 2 个已有审计的邀请 mutation；这是按排障价值的取舍，不是遗漏。
- admin 无 SSE，本批不涉及流式响应。
- rooms / games 未做；P2 未做。
- 未改 Caddy、未连 VPS、未部署、未 commit、未新增依赖。

## 5. 结论

admin 批次通过。按要求暂停，等待 rooms 批次确认。
