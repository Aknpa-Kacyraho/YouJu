# Play 开放预演（备案等待期）

- 日期：2026-12-01
- 状态：**LOCAL PREFLIGHT**（未改生产 Caddy；`play.kacyraho.site` 仍 404）
- 范围：身份/Cookie、SSE 状态同步、房间权威与权限

## 1. 身份与 Cookie

- Studio 使用独立 Better Auth 实例：`cookiePrefix=kacyraho-studio`、`path=/studio`、host-only；不设跨子域 Domain。
- 游局游客登录实测：`POST /api/auth/guest` 返回 200，`Set-Cookie` 为
  `better-auth.session_token=...; Path=/; HttpOnly; SameSite=lax`，**没有 Domain 属性**，生产应为 play 主机 host-only Cookie。
- 本地注意：`.env` 的 `APP_URL=http://localhost:3000`，所以游客登录要用 `http://localhost:3000/enter`；用 `play.localhost:3000` 会被同源校验拒绝（403）。这属于本地环境差异，不是生产问题。
- 未完成：生产 `play.kacyraho.site` 的真实浏览器登录/Cookie 链路；需要 play 反代开放后才能测。

## 2. SSE

已通过：

- `tests/unit/sse-client-sync.test.ts`：房间/游戏快照版本守卫、消息合并、连接反馈。
- `tests/integration/p4-2-a3-sse-revalidation.test.ts`：建连二次校验。
- `tests/integration/p4-2-2-1-sse-revocation.test.ts`：撤销 Session 后断连。
- `tests/integration/room-hub.test.ts`：房间隔离、按用户/会话计数、精确断连。

未完成：真实浏览器经 Caddy 的断网重连、代理超时和长连接；需要 play 开放或隔离反代环境。

## 3. 房间权威与权限

已通过：

- `tests/integration/coop-station-security.test.ts`：伪造 actor、错回合/他人线索、重复 actionId、并发、Session 撤销、结束态、人数校验。
- `tests/integration/rematch-permission-matrix.test.ts`：房主判定、状态、跨源、限流、并发、成员座位、旧局访问、Session 撤销。

未完成：真实两名玩家经反代的完整一局与房主退出/重连。

## 4. 验证命令与结果

```text
npm.cmd run test -- tests/integration/room-hub.test.ts tests/unit/sse-client-sync.test.ts tests/integration/coop-station-security.test.ts tests/integration/rematch-permission-matrix.test.ts tests/integration/p4-2-a3-sse-revalidation.test.ts tests/integration/p4-2-2-1-sse-revocation.test.ts
```

结果：**6 文件 / 52 项通过**。

## 5. 开放前仍未完成

- 生产反向代理下的真实浏览器 SSE、登录与 2p 完整一局。
- 真实备份/独立恢复门禁（P4-1 完整离线恢复、M2 首次含媒体备份）。
- 生产管理员 TOTP 最终登录确认。
- play 反向代理配置与回滚演练（需要单独授权）。
