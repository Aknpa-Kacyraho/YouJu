# T-031 A4 60 秒心跳验收

> 日期：2026-11-26
> 结论：**A4 通过，可进入 A5；P4-2 尚未重新验收，不宣称安全收尾完成。**
> 范围：仅 A4。A5 sign-out、T-029 未做。

## 1. 实现审查

- 新增 `src/platform/realtime/session-heartbeat.ts`：
  - `checkSessionForStream` 只查 `Session` 存在、`expiresAt`、`User.status === ACTIVE`。
  - 全局最多 10 个并发查询，避免 500 连接同相位打满 SQLite。
  - `disconnectSessionEverywhere(sessionId)` 按 `sessionId` 断房间 + 对局连接。
- 两个 SSE stream route：
  - 60 秒 `setInterval` **在 ready 发送成功后**启动；15 秒 ping 不变。
  - `sessionCheckInFlight` 防止 60 秒检查重叠。
  - 失效或连续 3 次查询失败 → `disconnectSessionEverywhere` + `close`。
  - 任一次成功 → 失败计数归零。
  - `cleanup` 同时清理 ping timer、session timer、listener、abort 监听；`close` 幂等。
- 不新增事件契约；未改 A1/A2/A3 语义。

## 2. 三个关键数字

### 撤销后最迟多久断开

| 场景 | 时间 |
|---|---|
| A2 同进程撤销 | 事务提交后即时 |
| CLI 删 Session / 自然过期 | 下一次 60s 心跳；正常 ≤60s |
| 500 连接同相位 | 60s 窗口后受 10 并发排队；测试模拟 500 次查询 <5s，但**不能把 60s 说成严格上界** |
| DB 持续不可用 | 第 1、2 次跳过，第 3 次约 180s 后关闭；受 SQLite `busy_timeout=5000` 与 10 并发影响可能顺延 |

### 500 连接成本

- DB：每连接每 60 秒 1 次，**500 次/分钟（8.33 QPS）**；全局最多 10 并发。
- Timer：每连接 1 个 15s ping + 1 个 60s 续验，约 **1000 个 timer**；估算 timer 内存约 0.5–1MB，加 stream/closure 预计低个位数 MB。
- 模拟：500 次 `checkSessionForStream`，最大并发 ≤10，耗时 <5s；**未做 500 条真实 SSE 长压测**。

### DB 持续不可用收敛

- 单次失败：记录 `sse_session_heartbeat_failed`，跳过，连接保持。
- 连续 3 次：记录 `sse_session_heartbeat_failed_limit`，按 `sessionId` 关闭。
- 任一次成功：计数归零。
- 约 180s 收敛；单次查询受 `busy_timeout=5000` 限制，不会无限挂起。

## 3. 测试

独立复跑：

```text
tests/integration/p4-2-a4-session-heartbeat.test.ts
→ 9 tests passed
```

覆盖：CLI 删 Session（房间 + 对局）、自然过期、多 Session 隔离、封禁全断、DB 单次/连续 3 次失败、心跳中取消、timer/listener 清理、500 查询并发模拟。

全量 `npm run verify`：**通过**（lint / typecheck / 39 文件 221 项 / build / standalone，退出码 0）。

## 4. 已知边界

- 500 条真实 SSE 长压测未做；成本是查询模拟 + timer 估算。
- DB 故障用 mock 注入，不是真实 SQLite 故障。
- PERSISTENT 心跳未单独测试，与 QUICK 共用同一逻辑。
- 真实浏览器 EventSource、Caddy 代理、重启未验证。
- A5 sign-out 未做；当前 sign-out 靠 Session 删除后的 60 秒心跳，**非即时**。
- 未连 VPS、未部署、未执行生产 migration、未 commit/push。

## 5. 结论

A4 的 60 秒兜底、精确 Session 隔离、封禁全断、DB 失败收敛、timer/listener 清理均已验证。可以进入 A5，但：

- A5 必须单独批准、单独验收；
- 60 秒是**兜底上限，不是所有场景的严格上界**；
- **P4-2 重新验收通过前，不得宣称安全收尾完成。**
