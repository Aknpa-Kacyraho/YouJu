# T-067 Rematch P4-2 专项权限矩阵回归

> 日期：2026-11-27
> 范围：`POST /api/rooms/:code/rematch` 引入的权限、状态、并发、撤销与日志面
> 依据：`docs/verification/p4-2-2-permission-matrix.md`、`docs/verification/t-062-rematch-platform.md`、P2 ADR 第 9 节
> 状态：专项矩阵完成；未发现 rematch 权限漏洞；未重开整个 P4-2
> 代码改动：**无**（仅新增测试与文档）

## 1. 结论

- 新增 `tests/integration/rematch-permission-matrix.test.ts`，**11/11 通过**。
- 未发现真实权限/状态/并发漏洞，因此未改认证、TOTP、限流或 rematch 实现。
- 专项确认：
  - 房主判定来自数据库 `Room.hostId`，非房主/旧房主不能借 rematch 提权。
  - Session 撤销或用户封禁后，rematch 与房间/对局读取均为 401；同房间其他成员的 Session 不受影响。
  - rematch 成功后回到普通 `IN_GAME`，join/leave/close 仍拒绝；权限边界没有放宽。
  - 旧局保持 `FINISHED` 且 URL 可访问，`roomCode=null`；新局 `ACTIVE`，Room 指向新局。
  - 限流 429 + `Retry-After`，被限流的请求不会写入任何 Game/Room 变化。
  - 日志仅 `http_request` 摘要，不含 state/payload/chat/seed/房间名。

## 2. 覆盖矩阵

| # | 身份 / 场景 | 预期 | 用例 | 结果 |
|---|---|---|---|---|
| 1 | 未登录 rematch | 401 `UNAUTHENTICATED` | 用例 1 | 通过 |
| 2 | 未登录 GET room / GET game | 401（现有 requireUser 契约） | 用例 1 | 通过 |
| 3 | 非房主成员 rematch | 403 `FORBIDDEN`，host/game/version 不变 | 用例 2 | 通过 |
| 4 | 房主在 FINISHED + 旧局 FINISHED | 200，新 gameId、version+1 | 用例 5 | 通过 |
| 5 | LOBBY | 409，提示上一局未结束，不创建 Game | 用例 3 | 通过 |
| 6 | IN_GAME | 409 `ROOM_IN_GAME` | 用例 3 | 通过 |
| 7 | CLOSED | 409 `ROOM_CLOSED` | 用例 3 | 通过 |
| 8 | Room FINISHED 但旧局 ACTIVE | 409，旧局仍 ACTIVE | 用例 4 | 通过 |
| 9 | Room FINISHED 但 `gameId=null` | 409，不创建 Game | 用例 4 | 通过 |
| 10 | 房间不存在 | 404 `NOT_FOUND` | 用例 4 | 通过 |
| 11 | 跨源 / 缺少 Origin | 403，无写入 | 用例 6 | 通过 |
| 12 | 限流（每用户每房间 5/分钟） | 前 5 次 409，第 6 次 429 + `Retry-After` | 用例 7 | 通过 |
| 13 | 顺序重复提交 | 第一次 200，第二次 409 `ROOM_IN_GAME`，仅一个新局 | 用例 8 | 通过 |
| 14 | 并发 rematch | 1×200 + 1×409，仅一个新局，version 只 +1 | 用例 8 | 通过 |
| 15 | 成员/座位快照 | 新 GamePlayer 与 RoomMember 的 user/seat/displayName/isAnonymous 一致 | 用例 5 | 通过 |
| 16 | 原成员访问新旧局 | 200 | 用例 5 | 通过 |
| 17 | 非成员访问新旧局 | 403 | 用例 5 | 通过 |
| 18 | 非成员查看房间 | 200，`isMember=false`、members 为空、hostId null | 用例 5 | 通过 |
| 19 | 旧局边界 | `FINISHED`、旧 URL 200、`roomCode=null` | 用例 5 | 通过 |
| 20 | 新局边界 | `ACTIVE`、`revision=0`、Room.gameId 指向新局 | 用例 5 | 通过 |
| 21 | rematch 后 IN_GAME 限制 | join/leave/close 仍拒绝 | 用例 5 | 通过 |
| 22 | 房主转移 | 旧房主 rematch 403；新房主 200；新局 createdBy 新房主 | 用例 9 | 通过 |
| 23 | 旧房主访问新局 | 403（已离房且非 GamePlayer） | 用例 9 | 通过 |
| 24 | Session 撤销 | 旧 Cookie rematch / GET room / GET game 均 401 | 用例 10 | 通过 |
| 25 | Session 撤销隔离 | 同房间其他成员仍可读旧局（200） | 用例 10 | 通过 |
| 26 | 用户封禁 | 保留 Session 行但 rematch / GET game 均 401 | 用例 10 | 通过 |
| 27 | 日志 | 1 条 rematch `http_request`，无 state/payload/chat/seed/房间名 | 用例 11 | 通过 |

## 3. 测试执行

```text
npm.cmd run test -- tests/integration/rematch-permission-matrix.test.ts
→ 1 file / 11 tests passed

npm.cmd run test -- tests/integration/rematch.test.ts tests/integration/rematch-permission-matrix.test.ts
→ 2 files / 20 tests passed

npm.cmd run test -- tests/integration/p4-2-2-permission-matrix.test.ts
→ 1 file / 4 tests passed（仅作现有矩阵 sanity，未重开 P4-2）

npm.cmd run test -- tests/integration/rematch-permission-matrix.test.ts -t "sequential duplicate submit"
→ 连续 3 次通过（并发/重复提交稳定性）

npm.cmd run lint      → 通过（仅 rules 所属 scripts/coop-sim.mjs 2 条既有 warning）
npm.cmd run typecheck → 通过
```

测试锁：创建 `docs/team/locks/test.lock`，全部跑完后删除。

## 4. 发现

未发现需要修复的权限或状态漏洞。以下行为是正面证据：

1. **房主校验不可伪造**：rematch 只使用 Session userId 与数据库 `Room.hostId`；非房主成员、外部用户、房主转移后的旧房主均 403。请求无 body/hostId 可注入。
2. **撤销/封禁即时生效**：`revokeUserSessions` 删除 Session 后，rematch、房间读取、对局读取均 401；`status=SUSPENDED` 且 Session 行仍存在时同样 401。撤销只影响目标用户，其他成员仍可读取。
3. **rematch 不放宽 IN_GAME 约束**：成功后 join/leave/close 仍按 IN_GAME 拒绝；旧局仍 FINISHED，非成员仍不能读取新旧局。
4. **旧局语义符合 T-062**：旧局 URL 可访问、`roomCode=null`；这是无 schema 变更下 Room 只能反指当前 Game 的已知代价。
5. **限流不产生副作用**：429 发生在 service 之前，Room 仍 LOBBY、Game 数为 0。
6. **日志无敏感内容**：rematch 摘要只有 route/method/status/duration/requestId；房间名、聊天正文、state/payload/seed 均未出现。

## 5. 未覆盖 / 风险

- 未单独构造“Session `expiresAt` 已过期”的时间边界；本轮覆盖了撤销与封禁，过期仍依赖 Better Auth + `getCurrentSession` 的既有逻辑。
- 未重跑完整 P4-2（TOTP、管理员、SSE 撤销、全部 42/46 路由）；本轮只验证 rematch 引入的权限面。
- 未跑全量 `npm run verify` / `npm run build`；未做浏览器验收。
- “缺失 Game”用 `Room.gameId=null` 模拟；外键约束下无法指向不存在的 gameId。
- 限流只验证了单用户单房间的 429/Retry-After/无写入，未重复验证跨用户隔离（限流器既有语义，T-062 已覆盖基本限额）。
- 无代码、schema、UI、site、rules 改动；未部署、未连 VPS、未 commit；play 仍 404。
