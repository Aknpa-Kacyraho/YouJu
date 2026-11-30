# P4-3 P1 阶段二 rooms 批次验收

> 日期：2026-11-27
> 结论：**rooms 批次通过；games 未做，等待评估。**
> 边界：仅本机；SSE 未包装；未改响应/权限/业务；未做 P2/Caddy/VPS/部署/commit。

## 1. 覆盖 / 跳过

**加 6 个 mutation：**

- `POST /api/rooms`（创建）
- `POST /api/rooms/[code]/join`（加入）
- `POST /api/rooms/[code]/leave`（离开）
- `POST /api/rooms/[code]/close`（关闭）
- `POST /api/rooms/[code]/start`（开始）
- `POST /api/rooms/[code]/messages`（发送消息）

**跳过：**

- `GET /api/rooms/[code]`：只读详情
- `GET /api/rooms/[code]/messages`：只读列表
- `GET /api/rooms/[code]/stream`：SSE 长连接，`http_request` 不适用；现有 `sse_*` 日志负责连接生命周期
- 删除消息：rooms 无独立 delete handler；`admin/messages/[id]/delete` 已在 admin 批次覆盖

## 2. 测试结果

独立复跑：

```text
tests/unit/with-api-logging.test.ts
tests/integration/p4-3-p1-stage2-rooms.test.ts
→ 2 files / 6 tests passed
```

全量 `npm run verify`：**通过**，退出码 0（49 文件 / 258 项 + build + standalone）。

证据：

- 成功：创建、加入、发送消息、开始、离开、关闭均 200，均有 `http_request` info 摘要。
- 失败：未授权 401、房间不存在 404、非成员发消息 403、非房主关闭 403、加入已关闭房间 409；均只记 `http_request` warn，无 `unhandled_api_error`。
- 异常：wrapper 单测 `http_request` 500 + `unhandled_api_error` 各一次；AppError 4xx 无详情。
- requestId：所有摘要与请求头一致。
- 敏感字段：房间名、聊天正文、query、Cookie 不出现；wrapper 单测覆盖 email/password/token。
- 响应/权限：成功 shape、失败状态码断言通过；全量既有 rooms 测试通过。
- SSE：未包装；A3/A4 SSE 测试保持通过。

## 3. 已知边界

- 3 个 rooms GET/SSE 未包装；这是按排障价值的取舍。
- rooms 下无独立删除消息 handler；删除走 admin，已在 admin 批次覆盖。
- games 未做；P2 未做。
- 未改 Caddy、未连 VPS、未部署、未 commit、未新增依赖。

## 4. 结论

rooms 批次通过。按要求暂停，等待 games 是否继续的评估。
