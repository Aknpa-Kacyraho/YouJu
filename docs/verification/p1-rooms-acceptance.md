# P1 房间子阶段验收报告

> 日期：2026-11-23
> 范围：平台通用 Lobby 房间、成员生命周期、文字聊天、SSE、最小 UI
> 状态：**完成，等待负责人验收**。未进入 P2，未实现任何游戏玩法，未 commit/push。

---

## 1. 房间状态机

第一版只有：

```
创建 → LOBBY → CLOSED
```

- 没有 `IN_GAME` / `FINISHED`；开局与游戏逻辑留到 P2。
- `LOBBY`：可加入、离开、聊天、房主关闭。
- `CLOSED`：拒绝加入、聊天、关闭和管理写操作；成员仍可只读历史。
- 房主离开：按 `joinedAt ASC, id ASC` 转移给最早加入且仍有效的成员；无人则自动关闭。
- 关闭房间不删除成员或聊天记录，`closedAt` 记录时间，`version` 递增。
- 所有房主判断从数据库 `Room.hostId` 读取。

## 2. Schema 变更

迁移：`20261123112128_p1_rooms`

| 表 | 字段/约束 |
| --- | --- |
| `Room` | `code` 唯一、`name`、`hostId`、`status`、`maxPlayers`、`version`、`createdAt`、`closedAt` |
| `RoomMember` | `(roomId,userId)` 唯一、`(roomId,seat)` 唯一、`joinedAt` |
| `ChatMessage` | `roomId` 必填、`body`、`createdAt`、`deletedAt`、`deletedById` |

- 房间码：8 位 Crockford Base32（40 bits），唯一约束，冲突重试；不使用数据库 ID。
- 座位：事务内选择最小空位；唯一约束兜底；并发加入测试不超额。
- 聊天：软删除；管理员删除写 `AdminAuditLog`。

## 3. API 列表

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/rooms` | 登录（游客可） | 创建房间；名称/人数上限校验 |
| GET | `/api/rooms/:code` | 登录 | 成员看到成员列表；非成员只看到基础信息 |
| POST | `/api/rooms/:code/join` | 登录（游客可） | 加入；幂等/满员/关闭校验 |
| POST | `/api/rooms/:code/leave` | 成员 | 离开；房主转移/空房关闭 |
| POST | `/api/rooms/:code/close` | 房主 | 关闭房间；非房主 403 |
| GET | `/api/rooms/:code/messages` | 成员 | 最近消息，游标分页，最多 50 |
| POST | `/api/rooms/:code/messages` | 成员 | 纯文本，≤500 字，5 条/10 秒 |
| GET | `/api/rooms/:code/stream` | 成员 | SSE 房间通知 |
| POST | `/api/admin/messages/:id/delete` | ADMIN | 软删除消息 + 审计 |

自定义 mutation 均校验 Origin；限流：建房 5/小时、加入 30/分钟、查看房间 60/分钟、聊天 5/10 秒。

## 4. SSE 事件设计

端点：`GET /api/rooms/:code/stream`

- 建立前校验 Session + `RoomMember`；非成员 403。
- 每个用户每房间最多 2 连接；每房间 50；全局 500。
- 事件：
  - `ready`：`{ code, displayCode, status, version }`
  - `room.updated`：成员变化/房主转移/版本变化
  - `room.chat`：`{ code, messageId }`
  - `room.chat.deleted`：`{ code, messageId }`
  - `room.closed`：`{ code, status: "CLOSED", version }`，随后服务端关闭连接
  - 每 15 秒 `: ping` 心跳
- **只发信号，不发消息正文/成员数据/隐藏状态**；客户端收到后重新调用 GET。
- 频道为 `room:<code>`；跨房间隔离由 Hub 单测覆盖。
- 断线重连后客户端重新拉取房间/消息；不依赖服务端重放。
- 清理：`request.signal` + `ReadableStream.cancel` 双路径；连接数单元测试验证归零。

## 5. UI

- `/enter`：游客进入、邮箱登录；`/register`：邀请码注册。
- `/rooms`：创建房间（名称/人数上限）、邀请码加入、登出。
- `/rooms/[code]`：Lobby、成员列表、房主标识、邀请码复制、在线/重连状态、聊天、加载更早消息、离开、房主关闭、关闭只读提示。
- 刷新页面：服务端校验 Session，客户端重新拉取房间/消息并建立 SSE。
- 非成员可通过链接查看基础信息并加入；已关闭房间显示只读。
- 移动端单列布局；聊天输入/按钮触控目标 ≥44px。

## 6. 测试结果

### 6.1 Vitest

```text
Test Files  11 passed (11)
Tests       43 passed (43)
```

覆盖：

- 房间创建/随机码/房主成员。
- 加入/重复加入幂等/房间码错误/关闭/满员。
- 并发加入不超过人数上限。
- 房主离开转移、空房关闭、非房主关闭 403。
- 重复离开幂等。
- 非成员看不到成员；游客可加入。
- 聊天发送/读取/分页/超长/非成员/关闭后。
- 管理员删除 + 审计 + 删除后正文隐藏。
- 房间 Hub 跨房间隔离与监听器清理。
- HTTP 路由：伪造 hostId 被忽略、非成员聊天/SSE 403、成员 SSE 200 与 cleanup、聊天限流 429。
- 原有认证/邀请码/游客迁移测试保持通过。

### 6.2 独立验收库真实 HTTP

`scripts/p1-rooms-acceptance.mjs`：

```text
[rooms-acceptance] 42/42 checks passed
```

覆盖：

- 游客身份创建/加入房间。
- 房间码格式。
- 满员 409、重复加入幂等、非成员看不到成员。
- 非成员聊天 403、成员聊天/历史。
- 非成员 SSE 403、成员 SSE ready/chat 信号。
- 聊天限流 `200,200,200,200,200,429`。
- 关闭房间 SSE 信号、非房主关闭 403、关闭后加入/聊天 409。
- 房主离开转移给最早成员。
- 空房自动关闭。
- 管理员删除消息、正文隐藏、审计记录。

### 6.3 构建

```text
npm run verify
lint      ✅
typecheck ✅
test      ✅ 43/43
build     ✅
```

生产构建包含 `/enter`、`/register`、`/rooms`、`/rooms/[code]` 与全部房间 API。
未登录访问 `/rooms` / `/rooms/[code]` 实测 307 到 `/enter`；`/enter`、`/register` 返回 200。

## 7. 权限与安全检查

- Session + 数据库成员身份校验；不信任客户端 userId/hostId。
- 创建房间时伪造 `hostId` 被 Zod 忽略，实际房主为 Session 用户。
- 非成员读取成员/聊天、发送聊天、订阅 SSE 均 403。
- 房主关闭/转移从数据库判断。
- 关闭房间拒绝加入/聊天/管理写操作。
- 聊天纯文本，React 默认转义；不渲染 HTML；长度/控制字符/限频。
- 管理员删除写审计；删除后消息正文不返回。
- SSE 仅信号；不跨房间广播；连接上限与清理。
- 所有房间 mutation 校验 Origin。
- 房间码随机、唯一约束、加入/查看限流。

## 8. 遗留问题

1. **房间 UI 未做浏览器自动化 E2E**：构建、路由、HTTP API、SSE 已验证；建议后续人工点一遍桌面/移动端。
2. **没有房间列表/自动匹配**：按需求只做邀请码进入。
3. **没有踢人/准备/开局**：第一版 Lobby 不做，避免提前进入 P2。
4. **SSE 连接限制是进程内**：单实例假设；多实例需 Redis 等。
5. **限流是内存实现**：重启重置；单实例。
6. **管理员删除消息只有 API**：没有管理后台 UI。
7. **房间码 40 bits**：配合限流足够；如担心枚举可升级到 10 位。
8. **游客升级时房间归因**：P2 若把 GamePlayer 关联到房间，需要在 `GuestLink` 迁移步骤中迁移；当前无游戏表。
9. **`Session token` 明文策略 A 的 P4 补偿项仍未实际执行**（备份加密/文件权限/HTTPS/TOTP）。
10. **`npm audit` 3 个 high**：Prisma CLI `effect` ReDoS，构建期已知风险。

## 9. 主要文件变更

| 类别 | 文件 |
| --- | --- |
| Schema/迁移 | `prisma/schema.prisma`、`prisma/migrations/20261123112128_p1_rooms/` |
| 房间服务 | `src/platform/rooms/{service,codes,constants,schemas}.ts` |
| SSE Hub | `src/platform/realtime/room-hub.ts` |
| 房间 API | `src/app/api/rooms/**`、`src/app/api/admin/messages/[id]/delete/route.ts` |
| UI | `src/app/enter`、`src/app/register`、`src/app/rooms`、`src/components/auth/*`、`src/components/rooms/*` |
| 测试 | `tests/integration/{rooms,rooms-api,chat,room-hub}.test.ts` |
| 验收 | `scripts/p1-rooms-acceptance.mjs` |
| 文档 | `ARCHITECTURE.md`、`PROJECT_PLAN.md`、`AGENTS.md`、本报告 |

## 10. 结论

P1 房间子阶段完成，满足 Lobby 房间、成员生命周期、聊天、SSE、最小 UI 和测试要求。**等待负责人验收；不进入 P2，不实现游戏玩法，不 commit/push。**
