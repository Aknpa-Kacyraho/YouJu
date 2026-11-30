# P4-2 A4 SSE 60 秒心跳续验实施记录

> 日期：2026-11-26
> 状态：**A4 本机实现与验证完成；A5/T-029 未做；P4-2 仍需单独重新验收；play 保持 404**
> 范围：房间/对局 SSE 长连接的 60 秒低频 Session 续验
> 不包含：A5 sign-out 包装、T-029 日志/requestId、成员/玩家关系周期续验、生产部署

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/platform/realtime/session-heartbeat.ts`（新增） | `checkSessionForStream`（Session 存在/过期/User ACTIVE）；全局 10 并发上限；`disconnectSessionEverywhere` 按 sessionId 断连 |
| `src/app/api/rooms/[code]/stream/route.ts` | ready 成功后启动 60s 续验；失败计数；清理 timer；失效按 sessionId 断连 |
| `src/app/api/games/[gameId]/stream/route.ts` | 同上，覆盖 QUICK/PERSISTENT 的 game stream |
| `tests/integration/p4-2-a4-session-heartbeat.test.ts`（新增） | 9 个定向测试 |
| `docs/team/platform/STATUS.md` | 进度、验证、未验证项 |
| `docs/team/platform/MEMORY.md` | 长期事实：A4 行为、失败策略、并发上限 |

未修改：A1 Hub 精确断连语义、A2 撤销入口、A3 建连续验/终态协议、封禁/离房/关房、CLI、sign-out、schema、migration、依赖、UI。

---

## 2. 实现行为

### 2.1 周期与起点

- 15 秒 `: ping` 保持不变。
- 60 秒 Session 续验在 **ready 发送成功之后**启动（`sendReady` 后检查 `closed`，再 `startSessionHeartbeat`）。
- 初始终态、二次校验失败、终态路径不启动续验。

### 2.2 查询范围

`checkSessionForStream(sessionId)` 只查：

- `Session` 是否存在；
- `expiresAt` 是否已过期；
- `User.status === ACTIVE`。

不查房间成员/对局玩家关系；成员变化由离房/关房/封禁主动断连与 A3 建连续验处理。

### 2.3 失效与失败

- 查询返回 `invalid`：立即按 `sessionId` 关闭房间/对局的所有同 Session 连接；同用户其他 Session 不受影响。
- 查询抛错：单次失败跳过并记录 `sse_session_heartbeat_failed`；连续 3 次失败记录 `sse_session_heartbeat_failed_limit` 后关闭。
- 查询成功：失败计数归零。
- 封禁：`status` 路由仍全断；心跳发现 `status !== ACTIVE` 也会关闭。

### 2.4 清理与竞态

- stream `cleanup()` 同时清理 15s ping 与 60s 续验 timer。
- `close()` 幂等；Hub close、abort、cancel、心跳失效都走同一 close。
- 心跳执行中连接被主动关闭：`closed` 标志阻止后续 close/事件；查询返回后 `finally` 释放 in-flight 标志；timer 已清理。
- 按 `sessionId` 断连使用 A1 的 `disconnectSession`，不按 `userId` 全断。

---

## 3. 8 项测试结果

文件：`tests/integration/p4-2-a4-session-heartbeat.test.ts`，**9/9 通过**。

| 要求 | 测试 | 结果 |
|---|---|---|
| CLI 撤销（直接删 Session，不走 Hub）后 60s 窗口内断开 | 房间流：删 Session → 推进 60s → 流关闭、计数 0 | 通过 |
| 同上，覆盖对局流 | 对局流：删 Session → 推进 60s → 流关闭、计数 0 | 通过 |
| Session 自然过期 | `expiresAt` 改为过去 → 60s 后关闭 | 通过 |
| 同用户多 Session 隔离 | 删除 Session 1 → 只关闭其连接；Session 2 仍连接 | 通过 |
| 封禁仍全断 | `status=SUSPENDED` → 两个 Session 连接都关闭 | 通过 |
| DB 暂时失败/持续失败 | 第 1、2 次失败保持；第 3 次失败关闭；查询调用 3 次 | 通过 |
| 心跳执行期间主动关闭 | 查询挂起时 `reader.cancel()`；释放后计数 0、timer 0 | 通过 |
| listener/timer 清理 | ready 后至少 2 个 interval；cancel 后计数 0、`getTimerCount()` 0 | 通过 |
| 500 连接成本模拟 | 500 次 `checkSessionForStream`：500 查询、最大并发 ≤10、耗时 <5s | 通过 |

---

## 4. 性能评估（500 连接）

### 4.1 DB 查询

- 每个连接每 60 秒 1 次 Session 查询 = **8.33 次/秒**（500/60），**500 次/分钟**。
- 15 秒 ping 不查库；不会出现每 15 秒查库。
- 查询是 `Session.id` 主键单行读 + `User.status` 关联；SQLite WAL，单实例。
- 全局并发上限 **10**；500 个同相位心跳最多 10 个并发查询，其余排队。
- 500 次模拟查询（mock 单行读 + `setImmediate`）在测试中 <5 秒完成；真实 SQLite 单行主键读预计更快，但受 WAL/磁盘/DB 锁影响。

### 4.2 Timer 与内存

- 每个连接：1 个 15s ping interval + 1 个 60s 续验 interval。
- 500 连接：**1000 个 timer**。
- Node timer 估算约 0.5–1KB/个 → 约 **0.5–1MB**；加 stream/closure/state，预计低个位数 MB。
- app 容器内存上限 768MB；该量级可接受。
- CPU：500/15 ≈ 33 次 ping/秒 + 8.33 次续验/秒；回调本身很轻，主要成本是 DB 查询。
- 不引入共享调度器；500 连接下独立 interval 可接受。若未来 5000 连接，再考虑共享 tick/分片。

### 4.3 最迟断开口径

- A2 同进程撤销：即时（事务提交后按 sessionId 断连）。
- CLI/跨进程撤销、自然过期：心跳发现，正常在**下一次 60 秒检查**内关闭；即撤销发生在刚检查后时，约 60 秒。
- 500 连接同相位突发：60 秒窗口后受 10 并发上限排队；按单行读估算增加数秒，测试模拟 <5 秒。**不能把 60 秒说成所有场景的严格上界**。
- DB 持续不可用：每次检查失败后等待下一个 60 秒；连续 3 次约 **180 秒（3 分钟）** 后关闭。SQLite `busy_timeout=5000`，查询不会无限等待；若查询悬挂，受该超时约束。

---

## 5. 全量验证

```text
npm.cmd run verify
```

结果：

```text
lint 通过
typecheck 通过
39 个测试文件 / 221 项通过
build 通过（Next 16.4.6，standalone 准备成功）
```

测试前创建 `docs/team/locks/test.lock`，验证后删除（`Test-Path` 为 false）。

---

## 6. 未验证 / 风险

- **A5 未做**：Better Auth sign-out 没有包装断连；sign-out 仍靠 Session 删除后的心跳（若同进程 sign-out 后没有 A2 钩子，最迟 60 秒）。
- **T-029 未做**：没有统一 logger/requestId；心跳失败只用事件名 `console.error`，不含 Session ID/token/Cookie/正文。
- 未做 500 条真实 SSE 连接的 10 分钟压测；500 成本是 500 次查询模拟 + timer 估算，不是生产压测。
- 未做真实浏览器 EventSource、生产 Caddy/代理缓冲、重启恢复验证；P4-4 仍需实测。
- DB 故障测试用 mock `prisma.session.findUnique` 抛错；未做真实 SQLite 锁/磁盘故障注入。
- 对局心跳只测了 QUICK；PERSISTENT 与 QUICK 共用同一 `startSessionHeartbeat` 逻辑，但未单独跑 PERSISTENT 心跳测试。
- `disconnectSessionEverywhere` 会关闭同 Session 的房间+对局连接；同用户其他 Session 不受影响，已有测试。
- 未改 schema/migration、未新增依赖、未连 VPS、未部署、未 commit/push。

---

## 7. 结论

A4 已在 A3 建连续验之后增加 60 秒 Session 续验：

- 只查 Session/expiresAt/User status；
- 按 sessionId 精确断连，封禁全断；
- 单次 DB 失败跳过，连续 3 次关闭；
- ready 成功后启动，cleanup 清理两个 timer；
- 500 连接约 1000 timer、8.33 QPS、最多 10 并发查询。

P4-2 仍需单独重新验收；本轮不宣称安全收尾完成。
