# T-030 A3 建连续验验收

> 日期：2026-11-26
> 结论：**A3 通过，可进入 A4/A5；P4-2 尚未重新验收，不宣称安全收尾完成。**
> 范围：仅 A3。A4 60s 心跳、A5 sign-out、T-029 均未做。

## 1. 实现审查

- 新增 `src/platform/realtime/stream-access.ts`：
  - `revalidateStreamSession`：重建 Session，确认未过期且 `User.status=ACTIVE`；`null` = 失效，抛错 = DB 异常。
  - `revalidateRoomStreamAccess`：重新查成员关系与 `CLOSED`。
  - `revalidateGameStreamAccess`：QUICK / PERSISTENT 都重查玩家关系与 `finished`。
  - DB 异常重试一次；仍失败返回 `degraded`，记录事件名，不当作撤权误杀。
- 房间 / 对局 stream route：
  - `subscribe` 先登记 listener；随后 `Promise.all` 二次校验；`ready` 最后发。
  - `send()` 与 `ready` 前都检查 `closed`。
  - 失败路径统一 `unsubscribe + close`；`close` 幂等；15s ping 只在 ready 后启动。
  - 终态：建连时已终态保持旧协议（ready + closed/finished，不订阅）；二次校验才发现终态时先 unsubscribe，再发 ready + 终态事件。
  - 成员/玩家/会话失效：直接 close，不发 ready。

## 2. 并发边界

| 时刻 | 处理 |
|---|---|
| 初始校验前撤销 | `requireUser` / 成员校验直接 401/403/404，不建流 |
| 初始校验后、subscribe 前 | 二次校验失败，unsubscribe + close，不发 ready |
| subscribe 后、二次校验前 | Hub `disconnectSession` 能命中 listener；二次校验也会失败；`closed` 阻止 ready |
| 二次校验通过、ready 前 | 撤销/离房/关房调用 Hub `close`，`closed=true`；`send("ready")` 前检查，不发 |
| ready 后 | Hub 精确断连仍会 close；A4 心跳兜底 CLI/过期（未实现） |

## 3. 测试

独立复跑：

```text
tests/integration/p4-2-a3-sse-revalidation.test.ts
→ 11 tests passed
```

覆盖：
1. subscribe 后、ready 前通过校验才发 ready
2. subscribe 后 Session 撤销 → 无 ready、计数 0
3. subscribe 后离房 → 无 ready、计数 0
4. subscribe 后关房 → 无 ready、计数 0
5. 二次校验发现房间终态 → ready + room.closed、计数 0
6. 成员消失 → 无 ready、计数 0
7. Session 查询异常 → 重试后降级放行、ready、计数 1
8. 建连时已关房 → 旧协议 ready + room.closed、计数 0
9. QUICK 对局终态 → ready + game.updated(FINISHED)、计数 0
10. QUICK 玩家移除 → 无 ready、计数 0
11. PERSISTENT 玩家移除 → 无 ready、计数 0

全量 `npm run verify`：**通过**（lint / typecheck / 38 文件 212 项测试 / build / standalone）。

## 4. 已知边界

- PERSISTENT **终态**未单独测试，与 QUICK 共用 `finished` 分支；玩家关系丢失已覆盖。
- DB 异常用 mock 抛错，不是真实 SQLite 故障注入。
- `degraded` 放行可能短时显示旧状态；需要 A4 心跳回收。
- 真实浏览器 EventSource、Caddy 代理缓冲、重启未验证。
- CLI/sign-out/自然过期仍不会即时断 SSE；A4/A5 未做，60 秒兜底未实现。
- 未连 VPS、未部署、未执行生产 migration、未 commit/push。

## 5. 结论

A3 的建连续验、竞态处理、失败清理、终态协议、DB 异常降级均已验证。可以进入 A4/A5，但：

- A4/A5 必须单独验收；
- 60 秒兜底未实现前，不得描述为所有撤销即时；
- **P4-2 重新验收通过前，不得宣称安全收尾完成。**
