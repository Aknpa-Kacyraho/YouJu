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

## 3. 隔离 Caddy 反代实测（2026-12-01）

在 WSL 内起独立栈：`youju:0.1.25` + `youju-tools:0.1.2` + `caddy:2.11.9-alpine`，`APP_URL=http://localhost:18080`，Caddy 配置为 health 404 + `reverse_proxy app:3000`。

结果：

- 根路径 200；`/api/health` 经 Caddy 返回 404
- 游客登录 200；`Set-Cookie` 无 `Domain`、`HttpOnly`，HTTP 环境下无 `Secure`
- `/api/auth/me` 200
- 创建房间 200；第二名游客加入 200
- `POST /rooms/:code/start` 启动 `coop-station` 200；房主与第二名玩家的 game view 均 200
- 房间 SSE 200，`Content-Type: text/event-stream`，5 秒内收到 `event: ready`，状态 `IN_GAME`、版本 2（未被 Caddy 缓冲）

未覆盖：生产 TLS/域名下的 Cookie、真实浏览器 UI 完整对局、Caddy reload/回滚。此结果证明反代链路可工作，但不替代生产维护窗口验收。

## 4. 房间权威与权限

已通过：

- `tests/integration/coop-station-security.test.ts`：伪造 actor、错回合/他人线索、重复 actionId、并发、Session 撤销、结束态、人数校验。
- `tests/integration/rematch-permission-matrix.test.ts`：房主判定、状态、跨源、限流、并发、成员座位、旧局访问、Session 撤销。

未完成：真实两名玩家经反代的完整一局与房主退出/重连。

## 5. 验证命令与结果

```text
npm.cmd run test -- tests/integration/room-hub.test.ts tests/unit/sse-client-sync.test.ts tests/integration/coop-station-security.test.ts tests/integration/rematch-permission-matrix.test.ts tests/integration/p4-2-a3-sse-revalidation.test.ts tests/integration/p4-2-2-1-sse-revocation.test.ts
```

结果：**6 文件 / 52 项通过**。

生产 TLS/域名下的受控 UI 2p 预演见 `play-ui-preflight-production.md`：临时 app + 独立 DB + IP 白名单，双浏览器完成登录/建房/加入/开局，已回滚且公众仍 404。

## 6. 开放前仍未完成

- 生产反向代理下的真实浏览器 SSE、登录与 2p 完整一局。
- 真实备份/独立恢复门禁（P4-1 完整离线恢复、M2 首次含媒体备份）。
- 生产管理员 TOTP 最终登录确认。
- play 反向代理配置与回滚演练（需要单独授权）。
