# T-028 A1+A2 验收（Hub sessionId + 统一撤销 service）

> 日期：2026-11-26
> 结论：**A1+A2 通过，可进入 A3；P4-2 尚未重新验收，不宣称安全收尾完成。**
> 范围：仅 A1+A2。A3 建连续验、A4 60s 心跳、A5 sign-out、T-029 均未做。

## 1. 代码审查

### A1：Hub `sessionId`

- `RoomListener` / `GameListener` 增加 `sessionId`；`subscribe(code, userId, sessionId, listener, close)` 更新。
- 新增 `disconnectSession(sessionId)` / `disconnectSessions(ids)`；按 `sessionId` 精确匹配，未知/空 ID 返回 0。
- 保留 `disconnectUser` / `disconnectRoom` / `disconnectUserEverywhere`；`remove` 幂等，`close` 异常被捕获，不阻塞其他订阅者。
- 两个 SSE stream route 传入 `current.sessionId`；**未改建连时序**（A3 才做二次校验）。

### A2：统一撤销 service

- `src/platform/auth/session-revocation.ts`：`revokeUserSessions` / `revokeAllSessions` / `revokeOtherSessions`。
- 事务内 `findMany` 拿 IDs → `deleteMany` → 可选同事务审计；**提交后才调用两个 Hub**。
- Hub 断连失败被捕获，不把已成功的撤销变成 500；删除失败不断连。
- 4 个入口已接入：`logout-all`、admin 单用户撤销、admin 全量撤销、TOTP `revokeOtherAdminSessions`。
- 封禁 `status` 路由未改，继续 `disconnectUserEverywhere`。
- TOTP `keepToken` 来自 DB 实际 token（`finalizeTwoFactorResponse` 已回库确认），`revokeOtherSessions` 用 `token: { not: keepToken }`；新 Session 保留。
- 审计动作名、响应形状、限流阈值保持不变；`logout-all` 仍不写 AdminAudit。

## 2. 测试

本次独立复跑：

```text
tests/integration/session-revocation.test.ts
tests/integration/room-hub.test.ts
tests/integration/p4-2-2-1-sse-revocation.test.ts
→ 3 files / 20 tests passed
```

platform 汇报的全量结果：37 文件 / 201 项通过；lint / typecheck / build 通过。

## 3. 三条关键证据

| 证据 | 结果 |
|---|---|
| 精确断连 | `logout-all` 同时关闭该用户的房间 SSE 与对局 SSE，两个 Hub 计数归零；旧 Cookie 重连均 401 |
| 多设备隔离 | 同用户两个 `sessionId`，只断目标 Session；另一 Session 保持并可继续收 `room.updated`；TOTP 保留新 Session |
| 封禁全断 | `p4-2-2-1-sse-revocation` 5/5 保持通过；封禁关闭全部房间/对局 SSE |

审计/响应/限流：4 个入口的返回结构、审计动作名、限流配置均未变。

## 4. 已知边界

- **CLI 撤销、Better Auth sign-out、自然过期仍不会即时断 SSE**；A4/A5 未做。当前不能宣称所有撤销即时生效。
- `findMany` 与 `deleteMany` 之间存在极小的并发新建 Session 窗口；新建 Session 不在 IDs 中时不会被精确断连。A3 二次校验 / A4 心跳会兜底，但 A1+A2 单独不解决。
- 事务失败测试使用 mock `$transaction` 拒绝，未做真实 SQLite 写失败注入。
- Hub `close` 异常有单元测试覆盖，生产写入失败场景未实测。
- 未连 VPS、未部署、未执行生产 migration、未改 schema、未新增依赖。

## 5. 结论

A1+A2 的精确断连、多设备隔离、封禁全断、审计/响应/限流保持均已验证。可以进入 A3（建连续验），但：

- A3 必须单独验收；
- A4/A5 未完成前，不得描述为“所有撤销即时”；
- **P4-2 重新验收通过前，不得宣称安全收尾完成。**
