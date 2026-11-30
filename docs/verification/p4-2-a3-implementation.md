# P4-2 A3 SSE 建连续验实施记录

> 日期：2026-11-26
> 状态：**A3 本机实现与验证完成；A4/A5/T-029 未做；P4-2 仍需单独重新验收；play 保持 404**
> 范围：房间 SSE、对局 SSE（QUICK/PERSISTENT）的 `subscribe → 二次校验 → ready`
> 不包含：60 秒心跳（A4）、sign-out 包装（A5）、统一日志/requestId（T-029）、生产部署

---

## 1. 修改文件

| 文件 | 改动 |
|---|---|
| `src/platform/realtime/stream-access.ts`（新增） | Session、房间、对局的一次性复核；DB 异常重试一次后降级放行 |
| `src/app/api/rooms/[code]/stream/route.ts` | 建连改为 `subscribe → 二次校验 → ready`；终态/失败路径处理 |
| `src/app/api/games/[gameId]/stream/route.ts` | 同上；覆盖 QUICK/PERSISTENT 的 ready 字段与终态事件 |
| `tests/integration/p4-2-a3-sse-revalidation.test.ts`（新增） | 11 个定向测试，覆盖 9 项矩阵 + QUICK/PERSISTENT 分支 |
| `docs/team/platform/STATUS.md` | 进度、验证结果、未验证项 |
| `docs/team/platform/MEMORY.md` | 长期事实：A3 流程、DB 异常策略、A4/A5 未做 |

未修改：Hub 精确断连语义、A2 四个撤销入口、封禁/离房/关房、CLI、sign-out、schema、migration、依赖、UI。

---

## 2. 并发边界：subscribe、二次校验、ready

### 2.1 房间

```text
requireUser
→ requireRoomMember（初始）
→ 连接上限
→ 创建 ReadableStream
→ 初始已 CLOSED：ready + room.closed + close（不订阅）
→ roomHub.subscribe(code, userId, sessionId, listener, close)
→ Promise.all([
     revalidateStreamSession(headers, userId),
     revalidateRoomStreamAccess(code, userId)
   ])
→ 通过：send ready → 启动 15s ping
→ 终态：unsubscribe → ready + room.closed → close
→ 失效：unsubscribe → close（不发 ready）
```

### 2.2 对局

与房间同构：

```text
requireUser → 初始 mode/access → 连接上限
→ 创建 stream
→ 初始已 FINISHED：ready + game.updated(FINISHED) + close（不订阅）
→ gameHub.subscribe(...)
→ 二次校验 Session + 玩家关系 + finished
→ 正常：ready（QUICK/PERSISTENT 原字段）→ 启动 15s ping
→ 终态：unsubscribe → ready + game.updated(FINISHED) → close
→ 失效：unsubscribe → close（不发 ready）
```

### 2.3 为什么 subscribe 必须先于二次校验

- 如果先校验再 subscribe：校验通过后、订阅前发生撤销/离房/关房，Hub 里还没有 listener，撤销方无法 close；随后路由仍会 subscribe，留下撤权连接。
- 现在 subscribe 先登记 listener：
  - 撤销方在 subscribe 后断连时，能命中 listener；
  - 二次校验再发现会话/成员失效，仍会 unsubscribe + close；
  - 两边都覆盖，缩小到“订阅已登记或校验会失败”的闭合区间。

### 2.4 校验通过到 ready 之间的竞态

- `closed` 是 stream 级别的同步标志；Hub `close` 回调、`request.signal.abort`、`cancel()` 都会置位。
- 在发送 `ready` 前检查 `closed`；`send()` 内部也检查 `closed`。
- 因此即使二次校验刚通过，撤销/离房/关房已经调用 Hub `close`，也不会再发送 `ready`。
- 终态路径先 `unsubscribe` 再发 `ready` + 终态事件；事件字段保持旧协议。

### 2.5 失败清理与计数

- 失败路径统一 `unsubscribe()` + `close()`；`close()` 幂等，内部 `cleanup()` 再次 unsubscribe 不会重复通知。
- `unsubscribe` 从 Hub 移除 listener；`close` 设置 `closed` 并关闭 controller。
- 测试在每个失败场景断言 `roomHub.roomConnectionCount` / `gameHub.roomConnectionCount` 为 0。
- 终态路径先 unsubscribe，再发送终态事件，再 close；不会留下 listener。

---

## 3. DB 查询失败策略

- `revalidateStreamSession`：`getCurrentSession` 返回 `null` = 确定失效（关闭）；抛错 = DB/查询异常，重试一次；仍失败记录 `sse_session_revalidation_failed`（不含秘密）并返回 `degraded`。
- `revalidateRoomStreamAccess` / `revalidateGameStreamAccess`：`AppError` = 成员/玩家/房间/对局确定失效（关闭）；其他异常 = 重试一次；仍失败记录 `sse_room_revalidation_failed` / `sse_game_revalidation_failed` 并返回 `degraded`。
- 路由收到 `degraded` 时使用首次校验得到的 room/access 数据发送 ready，继续连接。
- 这不是“把 DB 故障当作撤权”，而是可用性优先的放行；**A4 心跳尚未实现**，因此不能在报告中宣称撤权在所有故障场景下即时闭环。

---

## 4. 测试结果（11/11）

文件：`tests/integration/p4-2-a3-sse-revalidation.test.ts`

| # | 场景 | 结果 | 断言 |
|---|---|---|---|
| 1 | subscribe 先于二次校验，正常 ready | 通过 | gate 挂起时 Hub 计数为 1、auth 第二次调用已发起；放行后收到 ready |
| 2 | subscribe 后 Session 被撤销 | 通过 | 无 ready；流关闭；计数 0 |
| 3 | subscribe 后离房 | 通过 | 无 ready；流关闭；计数 0 |
| 4 | subscribe 后关房 | 通过 | 无 ready；流关闭；计数 0 |
| 5 | 二次校验时发现房间 CLOSED | 通过 | 收到 ready + room.closed；计数 0 |
| 6 | 二次校验时成员消失 | 通过 | 无 ready；流关闭；计数 0 |
| 7 | 二次校验 Session 查询异常 | 通过 | 重试后降级放行；收到 ready；连接保持 |
| 8 | 建连时房间已终态 | 通过 | 收到 ready + room.closed；未订阅；计数 0 |
| 9 | QUICK 对局二次校验时 FINISHED | 通过 | 收到 ready + game.updated(FINISHED)；计数 0 |
| 10 | QUICK 对局玩家在二次校验时消失 | 通过 | 无 ready；流关闭；计数 0 |
| 11 | PERSISTENT 对局玩家在二次校验时消失 | 通过 | 无 ready；流关闭；计数 0 |

覆盖矩阵对应：

- 1–4：subscribe 后撤销/离房/关房、失败不发 ready；
- 5、8、9：房间/对局终态兼容；
- 6、10、11：成员/玩家丢失；
- 7：DB 查询异常；
- 1：正常 ready；
- 2–7、10、11：失败路径计数归零。

PERSISTENT 覆盖：第 11 项覆盖玩家关系复核；PERSISTENT 终态路径与 QUICK 共用 `access.finished` 分支，未单独写 PERSISTENT terminal 测试。QUICK 已覆盖终态与玩家丢失。

---

## 5. 全量验证

命令：

```text
npm.cmd run verify
```

结果：

```text
lint 通过
typecheck 通过
38 个测试文件 / 212 项通过
build 通过（Next 16.4.6，standalone 准备成功）
```

测试前创建 `docs/team/locks/test.lock`，验证后删除（`Test-Path` 为 false）。

---

## 6. 未验证 / 风险

- **A4 未做**：没有 60 秒心跳续验；跨进程撤销、sign-out、自然过期仍不能即时断 SSE。60 秒是计划中的兜底上限，不是当前行为。
- **A5 未做**：Better Auth sign-out 没有包装断连。
- 未做真实浏览器 EventSource/生产 Caddy/代理缓冲/重启验证；P4-4 仍需实测。
- DB 异常测试通过 mock `auth.api.getSession` 抛错模拟；“重试一次后降级放行”未接入真实 SQLite 故障注入。
- `degraded` 放行时使用首次校验的 room/access 数据，可能在 DB 抖动期间显示旧状态；后续 A4 心跳负责回收。
- PERSISTENT 终态未单独测试；其分支与 QUICK 共用 `finished` 判断。
- 未改 schema/migration、未新增依赖、未连 VPS、未部署、未 commit/push。

---

## 7. 结论

A3 已按“subscribe → 二次校验 → ready”实现：

- 建连时已终态保持旧协议；
- 二次校验发现终态时先 unsubscribe，再发 ready + 终态事件；
- 会话/成员/玩家失效时直接 close，不发送 ready；
- 校验通过到 ready 之间的撤销由 `closed` 标志和 `send` 检查兜底；
- 失败路径 listener 清理、计数归零有定向测试证据。

P4-2 仍需单独重新验收；本轮不宣称安全收尾完成。
