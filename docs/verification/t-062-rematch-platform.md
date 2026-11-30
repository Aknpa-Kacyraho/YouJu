# T-062 Rematch 平台实现与验证

> 日期：2026-11-27
> 范围：`POST /api/rooms/:code/rematch`、共用开局事务 helper、平台测试
> 依据：`docs/decisions/p2-room-game-lifecycle.md` 第 9 节
> 状态：平台实现与定向测试完成，等待总设计师验收 / T-066 集成验收

## 1. 结论

- 已实现房主同房间再来一局：复用上一局 `gameType/config` 与当前 RoomMember 座位快照，新 seed、新 Game ACTIVE，Room 条件更新 `FINISHED → IN_GAME`。
- 旧 Game 保留 `FINISHED`，旧局 URL 仍可读取；Room.gameId 指向新 Game。
- **无 schema 迁移**；未改 UI、个人站、游戏规则；未改认证语义。
- `startGame` 与 rematch 共用“创建 Game + GamePlayer + Room 条件更新”事务 helper，`/start` 的幂等与错误契约由原测试回归覆盖。

## 2. 改动文件

| 文件 | 改动 |
|---|---|
| `src/platform/engine/room-game.ts` | 新增共用 helper：Room 成员 include、参与者快照、事务内创建 Game/GamePlayer 并条件更新 Room |
| `src/platform/engine/start-game.ts` | 改用共用 helper；保留原有幂等/并发/错误分支 |
| `src/platform/engine/rematch.ts` | 新增 rematch service：房主/状态/旧局/人数/config 校验，事务与并发重试，提交后广播 |
| `src/platform/engine/types.ts` | 新增 `RematchGameResult` |
| `src/platform/engine/constants.ts` | 新增 `rematchPerMinute: 5` |
| `src/platform/realtime/room-hub.ts` | `RoomEvent.data` 增加可选 `gameId`（向后兼容） |
| `src/app/api/rooms/[code]/rematch/route.ts` | 新增 POST handler：同源、requireUser、房间码、限流、withApiLogging |
| `tests/integration/rematch.test.ts` | 新增 9 项平台/API 测试 |

未改：`prisma/schema.prisma`、迁移、`src/games/**`、`src/app/**` 页面 UI、`src/app/site/**`、认证实现、限流器实现。

## 3. API 契约

`POST /api/rooms/:code/rematch`（无请求体）

- 鉴权：`requireUser`（游客可用）；仅 `Room.hostId === Session userId`。
- 同源：`assertSameOrigin`。
- 限流：`game:rematch:<userId>:<规范化房间码>`，5 次/分钟；超限 429 + `Retry-After`。
- 日志：`withApiLogging("/api/rooms/[code]/rematch")`，只记 `http_request` 摘要（route/method/status/duration/requestId）。

成功 200：

```json
{ "ok": true, "data": { "gameId": "...", "roomCode": "...", "roomVersion": 4 } }
```

错误（均沿用 `apiError`，`Cache-Control: no-store`）：

| 场景 | 状态 | code |
|---|---|---|
| 未登录 | 401 | `UNAUTHENTICATED` |
| 非房主 | 403 | `FORBIDDEN` |
| 跨源 | 403 | `FORBIDDEN` |
| 房间不存在 | 404 | `NOT_FOUND` |
| LOBBY（上一局未开始） | 409 | `CONFLICT` |
| IN_GAME（对局进行中） | 409 | `ROOM_IN_GAME` |
| CLOSED | 409 | `ROOM_CLOSED` |
| 上一局未结束 / 无旧局 / 旧局类型或配置不可复用 | 409 | `CONFLICT` |
| 当前成员数超出 `meta.players.min/max` | 422 | `VALIDATION_FAILED` |
| 并发/双击失败方、条件更新冲突 | 409 | `CONFLICT` 或 `ROOM_IN_GAME` |
| 限流 | 429 | `RATE_LIMITED` |

## 4. 事务、并发与回滚

共用 helper `createRoomGameInTransaction(tx, input)` 在调用方事务内：

1. 按 seat 排序生成玩家快照（`userId/seat/displayName/isAnonymous`）。
2. `createGameState` + `readRuntimeStatus`；创建 `Game`（`mode=QUICK`、`status=ACTIVE`、`revision=0`、新 seed、复用 config）与 `GamePlayer`。
3. 条件更新 Room：
   - start：`where { id, status=LOBBY, gameId=null, version }`
   - rematch：`where { id, status=FINISHED, gameId=oldGameId, version }`
   - `data { status=IN_GAME, gameType, gameId=newGameId, version+1 }`
4. `count !== 1` 抛 `CONFLICT`；异常使整个事务回滚。

并发行为：

- 两个 rematch 同时到达：只有一个条件更新成功；第二个在事务内读到 `IN_GAME`（或条件更新失败）返回 409，不创建第二个新局。
- 已用 `Promise.all` 实测两次并发：状态为 `[200, 409]`，Room version 只 +1，Game 总数为 2（旧局 + 新局），新旧局各有 2 名 GamePlayer。
- 响应丢失时刷新房间即可看到 `IN_GAME` + 新 `gameId`（成功响应返回前已写库）。

回滚证据：

- 直接以“落后一个 version”的 Room 快照调用共享 helper，制造条件更新失败；事务抛 `CONFLICT` 后，`Game` / `GamePlayer` 数量与事务前一致，未出现 `seed=rollback-seed` 的孤儿局，Room 仍为 `FINISHED` 且 version 未变。

## 5. 权限、P4-2 与 P4-3

- P4-2：只复用 `requireUser` 与既有房主校验（`room.hostId`），未改认证、Session、TOTP、撤销语义。
- 新测试覆盖：无 Session 401、非房主 403、跨源 403、FINISHED 房主成功。
- **未修改** `p4-2-2-permission-matrix.test.ts`；建议 T-066/P4-2 重新验收时把“FINISHED 房主 rematch”作为矩阵新增分支复核。
- P4-3：新 handler 接入 `withApiLogging`；日志测试断言只出现 1 条 `http_request` 摘要，不含 `engine-fixture`、seed/state 或秘密值。

## 6. 测试结果

命令（已持有 `docs/team/locks/test.lock`，跑完已删除）：

```text
npm.cmd run test -- tests/integration/rematch.test.ts
→ 1 file / 9 tests passed
```

并发用例额外重复运行 5 次（`-t "allows only one of two concurrent rematches"`），5/5 通过，未出现 500/SQLite 锁泄漏。

覆盖：

1. 房主成功：新 gameId、Room IN_GAME、version+1、config/gameType 复用、新 seed、新局 ACTIVE/revision 0、GamePlayer 与 RoomMember 座位/成员一致、旧局 FINISHED 且 action/player 保留、旧局 URL 可访问、Room 指向新局、响应无 `state`。
2. 非房主 403；无 Session 401；跨源 403；LOBBY/IN_GAME/CLOSED 409。
3. 上一局实际未结束（Room 被人为置为 FINISHED）409。
4. 人数不足 / 超限 422，且不产生新局。
5. 两次并发 rematch 仅一个成功，另一个 409；无孤儿 Game/GamePlayer。
6. 事务回滚：条件更新失败后 Game/GamePlayer 计数不变。
7. SSE：房间流收到 `room.updated`，含 `status=IN_GAME`、新 `gameId`、`version`；取消后连接数归零。
8. 限流：前 5 次业务 409，第 6 次 429，`Retry-After` 存在。
9. 日志：仅 `http_request` 摘要，无敏感内容。

回归（确认 startGame 重构未改变契约）：

```text
npm.cmd run test -- tests/integration/engine.test.ts tests/integration/game-api.test.ts \
  tests/integration/p4-2-2-permission-matrix.test.ts tests/integration/p4-3-p1-stage2-rooms.test.ts
→ 4 files / 18 tests passed

npm.cmd run test -- tests/integration/demo-quick-engine.test.ts
→ 1 file / 2 tests passed

npm.cmd run lint      → passed
npm.cmd run typecheck → passed
```

## 7. 未验证 / 已知影响

- 未跑全量 `npm run verify` / `npm run build`（按任务要求留给总设计师统一）。
- 未做浏览器/UI 验收；play 的按钮、pending、409 刷新与成员跳转由 T-063 覆盖。
- 未部署、未连 VPS、未 commit。
- **旧局 `roomCode` 变化**：Room 改指向新局后，旧 Game 不再有 Room 反向关系，`GET /api/games/<旧局>` 的 `roomCode` 变为 `null`；旧局仍可访问，但现有游戏页“返回房间”链接会退到 `/rooms`。这是无 schema 变更下的既有代价，建议 T-063/T-066 在 UI 层确认可接受，或后续单独立项补历史房间关联。
- rematch 只支持 `mode=QUICK`；persistent 游戏返回 409（第 9.4 节范围外）。
- 未新增 `AppErrorCode`，LOBBY / 旧局未结束 / 数据异常统一使用 `CONFLICT` + 明确消息；客户端应以 HTTP 状态 + 刷新为准，不依赖新增错误码。
