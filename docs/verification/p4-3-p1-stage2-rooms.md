# P4-3 P1 阶段二：Rooms Route 请求完成日志

> 日期：2026-11-26
> 状态：**仅 rooms mutation 批次；games 未做；P2 未做；未改 Caddy/VPS/生产**
> 范围：6 个房间 mutation handler；只读与 SSE 跳过
> 依据：`docs/verification/p4-3-p1-stage2-admin-acceptance.md`、`src/lib/with-api-logging.ts`、方案 §2.4

---

## 1. 覆盖 / 跳过矩阵

| Route / handler | 是否加 | 理由 |
|---|---|---|
| `POST /api/rooms`（创建） | **加** | 创建房间、限流、房主设置；高价值 mutation |
| `POST /api/rooms/[code]/join` | **加** | 加入/座位/状态变更；高价值 |
| `POST /api/rooms/[code]/leave` | **加** | 离开、房主转移/关房；高价值 |
| `POST /api/rooms/[code]/close` | **加** | 关房、SSE 清理；高价值 |
| `POST /api/rooms/[code]/start` | **加** | 开局事务、游戏创建；高价值 |
| `POST /api/rooms/[code]/messages` | **加** | 聊天写入、限流；高价值（不记录正文） |
| `GET /api/rooms/[code]` | 不加 | 只读详情；无状态变更 |
| `GET /api/rooms/[code]/messages` | 不加 | 只读消息列表；无状态变更 |
| `GET /api/rooms/[code]/stream` | **不加** | SSE 长连接；现有 `sse_*` 日志负责连接生命周期，HTTP 完成日志不适用 |
| 删除消息 | 不新增 | rooms 下无独立 delete handler；`admin/messages/[id]/delete` 已在 admin 批次覆盖 |

覆盖：**6 个 mutation handler**；未包装 3 个 rooms GET/SSE + 无独立删除 handler。

---

## 2. 修改文件

| 文件 | 改动 |
|---|---|
| `src/app/api/rooms/route.ts` | 包装 POST |
| `src/app/api/rooms/[code]/join/route.ts` | 包装 POST |
| `src/app/api/rooms/[code]/leave/route.ts` | 包装 POST |
| `src/app/api/rooms/[code]/close/route.ts` | 包装 POST |
| `src/app/api/rooms/[code]/start/route.ts` | 包装 POST |
| `src/app/api/rooms/[code]/messages/route.ts` | 只包装 POST；GET 保持未包装 |
| `tests/integration/p4-3-p1-stage2-rooms.test.ts`（新增） | 成功 6 handler + 失败矩阵 |
| `STATUS.md` / `MEMORY.md` | 进度与长期事实 |

未改：API 响应、权限、限流、审计、业务逻辑、SSE 路由、Caddy、schema/migration、依赖、UI。

---

## 3. SSE 未重复包装

`GET /api/rooms/[code]/stream` 不接 `withApiLogging`：

- SSE 不是一次性 HTTP 完成响应，`http_request` 的 status/duration 语义不适用。
- 连接生命周期已有 A3/A4 的 `sse_session_revalidation_*`、`sse_session_heartbeat_*`、Hub 清理日志。
- 包装 SSE 还会引入对长连接的计时/Response 处理风险；按方案跳过。
- 现有 SSE 测试（A3/A4）保持通过。

---

## 4. 测试与覆盖

`tests/integration/p4-3-p1-stage2-rooms.test.ts`（2 项）+ 复用 `tests/unit/with-api-logging.test.ts`（4 项）→ **6/6 通过**。

| 场景 | 证据 |
|---|---|
| 成功：创建 | `POST /api/rooms` 200；`http_request` route/status/requestId |
| 成功：加入 | join 200；摘要 |
| 成功：发消息 | message 200；摘要；正文不进日志 |
| 成功：开始游戏 | start 200；摘要 |
| 成功：离开 | leave 200；摘要 |
| 成功：关闭 | close 200；摘要 |
| 失败：未授权/不存在/非成员/已关闭 | create 401、join 不存在 404、message 非成员 403、close 非房主 403、加入已关房 409；均只记 `http_request` warn，无 `unhandled_api_error` |
| 异常 | wrapper 单测：throw → `http_request` 500 + `unhandled_api_error` 各 1 次；AppError → 4xx 无 detail |
| requestId | 所有摘要与请求 `x-request-id` 一致 |
| 敏感字段 | 房间名、聊天正文、query、Cookie 不出现；wrapper 单测覆盖 email/password/token |
| 响应/权限不变 | 成功响应 shape 断言；失败状态码断言；全量既有 rooms 测试通过 |

日志样例（成功）：

```json
{"at":"2026-11-26T12:00:00.000Z","level":"info","event":"http_request","requestId":"req-rooms-batch-1","route":"/api/rooms/[code]/messages","method":"POST","status":200,"durationMs":3.2}
```

业务失败（warn）：

```json
{"at":"2026-11-26T12:00:01.000Z","level":"warn","event":"http_request","requestId":"req-rooms-batch-1","route":"/api/rooms/[code]/messages","method":"POST","status":403,"durationMs":0.9}
```

---

## 5. 验证

```text
npm.cmd run verify
lint 通过
typecheck 通过
49 个测试文件 / 258 项通过
build / standalone 通过
```

测试前创建 `docs/team/locks/test.lock`，完成后已删除。

---

## 6. 未覆盖 / 边界

- 仅 rooms mutation 批次；games 未做，等待用户重新评估。
- 只读 `GET /api/rooms/[code]`、`GET /api/rooms/[code]/messages` 未包装；SSE 未包装。
- rooms 下无独立删除消息 handler；`admin/messages/[id]/delete` 已在 admin 批次覆盖，本批未改。
- P2（告警/logrotate/飞书/Caddy 访问日志/ALS）未做。
- 未做真实浏览器/Caddy/VPS；未改 Caddy。
- 未 commit/push、未部署、未执行 production migration、未新增依赖、未读 `.env`/密钥。
- 未改响应/权限/限流/审计/业务；全量测试通过。

---

## 7. 结论

Rooms mutation 批次完成：6 个高价值 handler 均有 `http_request` 摘要，只读与 SSE 明确跳过；请求 ID 贯穿，敏感正文不落日志，响应/权限/限流不变。完成后暂停，等待 games 评估。
