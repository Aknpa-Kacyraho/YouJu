# P4-2.2.1 SSE 权限撤销修复与验收

> 日期：2026-11-26
> 状态：**本机修复与测试通过；未部署；play 仍 404；P4-1 冻结**
> 范围：房间 SSE、对局 SSE 的 listener 生命周期、离房/关房/封禁撤销、重连鉴权
> 不包含：生产部署、TOTP、Cookie/CSP、管理端点限流、P4-1

---

## 1. 修复内容

### 1.1 连接生命周期

- `room-hub` / `game-hub`：
  - listener 增加 `active` 标记和 `close` 回调；
  - `publish` 只向 active listener 分发；
  - 新增 `disconnectUser` / `disconnectRoom` / `disconnectUserEverywhere`（game hub 为 `disconnectUserEverywhere`）；
  - 断开时主动调用 SSE 的 `close`，不只删除 map 记录。
- 房间流：
  - `leaveRoom` 先撤销离开者在本房间的 SSE，再通知剩余成员；
  - `closeRoom` 先发 `room.closed`，再强制清理该房间全部 listener；
  - 最后一名成员离开导致关房时，清理整个房间 listener。
- 封禁：
  - 管理员把用户设为非 ACTIVE 时，删除 Session 后同时撤销该用户在所有房间和对局的 SSE。
- 重连：
  - 继续由 `requireUser` + `requireRoomMember` / 玩家校验执行；已离开/被封禁用户重连得到 401/403。

### 1.2 多房间隔离

- `disconnectUser(code,userId)` 只影响指定房间；
- 用户离开一个房间，不会关闭其在其他房间的连接；
- 封禁使用 `disconnectUserEverywhere`，才关闭全部房间/对局连接。

---

## 2. 新增测试

`tests/integration/p4-2-2-1-sse-revocation.test.ts`，5/5 通过：

1. 成员离房：原 SSE 关闭；重连返回 403。
2. 房间关闭：收到 `room.closed`，全部 listener 清理。
3. 封禁用户：其两个房间的 SSE 全部关闭。
4. 多房间隔离：离开房间 A 只关闭 A，房间 B 仍可收到 `room.chat`。
5. 封禁用户：其对局 SSE 也关闭。

全量回归：

```text
npm run verify
32 个测试文件 / 166 项测试通过
lint / typecheck / build 通过
```

---

## 3. 验收结论

- 已离开房间的用户不能继续接收该房间后续 SSE；
- 房间关闭后连接清理；
- 封禁后旧 Session 和已建立的房间/对局 SSE 都失效；
- 多房间连接互不误伤；
- 重连重新执行完整身份与成员/玩家校验。

---

## 4. 边界

- 未改数据库 schema；
- 未连接 VPS、未部署、未开放 play；
- 未接入 P4-1；
- 未 commit / push。
