# 游局 UI P1-A：连接与反馈实现记录

> 日期：2026-11-27
> 状态：**实现完成，等待 A 验收；未进入 B/C/D/E**
> 范围：`RoomLobby`、`DemoQuickBoard`、`RoomForms` 的连接反馈、网络状态、写操作结果不确定保护
> 边界：未改 API/权限/限流/业务、未改个人站、未改 `globals.css`、未新增依赖、未部署、未 commit/push；play 仍 404

## 1. 修改文件

- `src/components/rooms/RoomLobby.tsx`
  - 离线状态、断网横幅、`online` 恢复后重新建连/对账。
  - `connectionIssue` 与普通 `error` 分离渲染；429/不可用说明不会被一次成功 `reconcileRoom` 清空。
  - 房间写操作使用 `fetchWrite` 超时封装；超时/网络中断显示“结果未知，请刷新确认”，禁用写操作直到手动确认。
  - 加入、离开、关闭、开始、发送消息均不自动重试。
  - 复制邀请码、加载更早消息失败可见；SSE 401/403/429 分类。
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
  - 离线状态、断网横幅、恢复后重新建连/对账。
  - `connection` 使用共享的连接阶段文案；429/不可用说明独立渲染。
  - 出牌使用 `fetchWrite`；超时/网络中断进入 `actionUncertain`，禁用出牌，必须手动“刷新确认”。
- `src/components/rooms/RoomForms.tsx`
  - 创建/加入/登出使用 `fetchWrite`；超时/网络中断提示结果未知，不自动重试。
  - 登出检查 HTTP 结果并显示错误，不再静默跳转。
  - 离线横幅；离线时禁用创建/加入/登出。
- 新增共享模块：
  - `src/components/rooms/use-network-status.ts`：`useSyncExternalStore` + `navigator.onLine` + `online`/`offline`。
  - `src/components/rooms/connection-feedback.ts`：连接阶段文案、连接问题说明、T-027 状态转移。
  - `src/components/rooms/write-request.ts`：15 秒写请求超时，不重试。
- 测试：`tests/unit/sse-client-sync.test.ts` 扩展为 12 项（新增连接状态映射、T-027 保留、写超时只调用一次 fetch）。
- 文档：`docs/team/play/STATUS.md`、`docs/team/play/MEMORY.md`。

## 2. 网络状态

- `useNetworkStatus` 使用 `useSyncExternalStore`：
  - `getSnapshot()` 读取 `navigator.onLine`；`getServerSnapshot()` 返回 `true`，避免 SSR/首屏 hydration 不一致。
  - 订阅 `window` 的 `online` / `offline` 事件，卸载时移除。
- `RoomLobby`、`DemoQuickBoard`、`RoomForms` 在离线时显示明确横幅：
  - “网络已断开。恢复后会自动重新同步；写操作不会自动重试。”
- `RoomLobby` / `DemoQuickBoard` 的 SSE effect 依赖 `isOnline`：离线时关闭当前 EventSource；恢复在线后重新建连，`onopen`/`ready` 重新对账。
- 离线导致的 SSE 断开不会进入 401/403/429 分类；`handleSseFailure` 先检查 `navigator.onLine === false`，避免把断网误报成 Session/权限问题。
- 写操作在离线时禁用（`RoomLobby` 的 `canWrite`、`DemoQuickBoard` 的 `canPlay`、`RoomForms` 的提交/登出）。

## 3. 统一连接重试与恢复

- 自动恢复只用于幂等 GET/SSE：
  - `onopen` / `ready` / `visibilitychange` / 网络恢复后重新拉取投影。
  - EventSource 网络错误由浏览器 `reestablish`；客户端只把状态标为 `reconnecting`。
  - **写操作没有自动重试队列**。
- 手动恢复入口：
  - `RoomLobby`：连接问题横幅提示刷新页面；结果不确定时显示“刷新确认”按钮（执行 GET 对账，不重放写）。
  - `DemoQuickBoard`：“刷新/刷新确认”按钮；结果不确定时禁用出牌，确认成功后解除。
  - `RoomForms`：错误提示；用户手动再次提交由用户决定，代码不自动重发。
- `reconcileRoom` / `reconcile` 复用进行中的 Promise，避免 `onopen` 与 `ready` 连续触发两次 GET；返回值表示本次对账是否成功，供“刷新确认”使用。

## 4. 401/403/429 与 T-027

### 401

- 普通 GET 401：跳转 `/enter`。
- SSE 已 `CLOSED` 后用 GET 探测到 401：跳转 `/enter`。
- 不把 401 当成房间/对局不存在。

### 403

- `RoomLobby`：清空 `room`、重置 version ref、显示“你已不在该房间，或没有访问权限”。
- `DemoQuickBoard`：清空 `game`、重置 revision ref、显示“你不是该对局玩家，或已失去访问权限”。
- 不使用旧的成员/对局 UI 继续操作。

### 429

- SSE 已 `CLOSED` 时用普通 GET 探测；GET 429 精确归为 `rate-limited`。
- 由于 EventSource 不暴露 HTTP 状态，SSE 端点自身 429 时探测 GET 可能 200；此时归为 `unavailable`，文案明确写“可能是连接数已达上限”，并建议关闭其他标签页/刷新，不启动自动重试。
- 第 3 个标签页的连接上限说明通过独立的 `connectionIssue` 状态渲染，不使用普通 `error`。

### T-027：说明不被成功对账清空

- `RoomLobby` 新增独立 `connectionIssue` state 与 `issueMessage` 横幅；`refreshRoom` 成功只清空普通 `error`，不触碰 `connectionIssue`。
- 只有以下情况清除连接问题：
  - 新的 SSE 连接成功（`onopen`/`ready`）；
  - 房间终止（`room.closed`）；
  - 页面重新加载/组件重新挂载。
- `nextConnectionIssue(current, { type: "reconcile-success" })` 明确保留当前问题；单元测试断言 `rate-limited` 不被它清除。
- `DemoQuickBoard` 的 `connection` 状态只在 `onopen`/`ready` 变回 `online`；普通 GET 成功不会把它从 `rate-limited`/`unavailable` 改回在线，因此说明不会被刷新清空。

## 5. 非幂等操作清单与重试策略

| 操作 | 位置 | 传输 | 超时/网络不确定时的行为 | 自动重试 |
|---|---|---|---|---|
| 发送聊天消息 | `RoomLobby.send` | POST | 保留正文，显示结果未知；禁用写操作；用户点“刷新确认”先做 GET | **否** |
| 加入房间 | `RoomLobby.join` | POST | 显示“加入结果未知，请刷新确认”；禁用写操作 | **否** |
| 离开房间 | `RoomLobby.leave` | POST | 显示“离开结果未知，请刷新确认”；禁用写操作 | **否** |
| 关闭房间 | `RoomLobby.close` | POST | 显示“关闭结果未知，请刷新确认”；禁用写操作 | **否** |
| 开始游戏 | `RoomLobby.startGame` | POST | 显示“开始游戏结果未知，请刷新确认”；禁用写操作 | **否** |
| 出牌动作 | `DemoQuickBoard.playCard` | POST | `actionUncertain=true`，禁用出牌；用户点“刷新确认”后 GET 对账 | **否** |
| 创建房间 | `RoomForms.create` | POST | 显示“创建结果未知，请刷新页面确认后再试” | **否** |
| 加入房间（入口页） | `RoomForms.join` | POST | 显示“加入结果未知，请刷新页面确认后再试” | **否** |
| 登出 | `RoomForms.logout` | POST | 显示“登出结果未知，请刷新页面确认”；不跳转成功页 | **否** |
| 登录/游客/2FA | `EnterForm.submit` | POST | 已有 `readError`/“网络异常”反馈；P4-2 冻结，本次未改 | **否**（原实现无自动重试） |
| 注册 | `RegisterForm.submit` | POST | 已有错误反馈；P4-2 冻结，本次未改 | **否**（原实现无自动重试） |
| 管理 TOTP 绑定/验证 | `AdminSecurityPanel` | POST | 已有错误反馈；P4-2 冻结，本次未改 | **否**（原实现无自动重试） |
| 加载更早消息 | `RoomLobby.loadOlder` | GET | 显示“加载更早消息失败，请重试” | GET，可由用户再次点击；无自动循环 |
| 复制邀请码 | `RoomLobby.copyCode` | Clipboard | 显示“复制失败，请手动选择邀请码” | 无 |
| SSE 重连 | 两个组件的 EventSource | SSE | 浏览器 reestablish；`onopen`/`ready` GET 对账 | **仅 SSE 重连** |
| 投影刷新 | `reconcileRoom`/`reconcile` | GET | 可重复执行；不重放写 | GET 可重复 |

**超时实现：**`fetchWrite` 使用 15 秒 `AbortController`；超时抛出 `WriteTimeoutError`。网络中断和超时都视为“结果未知”，不自动重新提交。写操作只能由用户先刷新/确认，再手动发起。

## 6. 保留的既有机制

- T-024 的 `onopen`/`ready` 客户端对账、room `version` / game `revision` 单调守卫、删除消息单调合并保留。
- SSE 重连、A3 建连续验、A4 心跳、A5 sign-out 撤销的服务端语义未改。
- 401/403/429 分类仍只在 EventSource `readyState === CLOSED` 时触发；网络错误保留 `reconnecting`。
- 未修改任何 API、Session、Hub、权限、限流或业务逻辑。

## 7. 验证

- 定向：`npm.cmd run test -- tests/unit/sse-client-sync.test.ts`：**12/12 通过**。
- 全量：`npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **50 个测试文件 / 263 项通过**；
  - Next.js 16 生产构建通过。
- 测试前创建 `docs/team/locks/test.lock`，测试结束后已删除。
- 未做浏览器实机交互（离线/恢复、第 3 标签连接、复制失败、离开/关闭失败）；这些留给总设计师验收。

## 8. A 验收补丁（2026-11-27）

- 浏览器验收反馈：`RoomLobby` 的 `rate-limited` / `unavailable` 只有“请刷新页面”文字，没有可点按钮；`DemoQuickBoard` 已有“刷新”。
- 补丁：仅在 `RoomLobby` 的连接说明横幅内增加“刷新页面”按钮。
  - 显示条件：`connectionIssue === "rate-limited" || connectionIssue === "unavailable"`；`forbidden` / `closed` 不显示。
  - 行为：点击只执行 `window.location.reload()`，不自动重试、不重放任何写操作。
  - 离线时按钮保持可见并 `disabled`；T-027 的 `issueMessage` 文案不变，普通 GET 对账仍不会清空 `connectionIssue`。
- 本补丁只改 `RoomLobby.tsx`；未改其他 UI 行为、API、权限、业务或排版。

## 9. 已知边界 / 未验证

- EventSource 不暴露 HTTP 状态；SSE 端点自身 429 与探测 GET 200 的组合无法精确区分，文案为“实时连接不可用，可能是连接数已达上限”。
- `navigator.onLine` 只表示浏览器认为有网络，不保证服务端可达；服务端 5xx/代理层失败仍归为 `unavailable`。
- 组件行为通过代码审查、类型检查、构建和纯函数测试验证；没有 React 测试库，未做组件级自动测试。
- `EnterForm`/`RegisterForm`/`AdminSecurityPanel` 属于 P4-2 冻结范围，未加 `fetchWrite` 超时；本次只审计，确认已有错误反馈、无自动重试。
- 不做 B（`loading.tsx`）、C（全站 44px/label/aria-live/对比度）、D（首页文案）、E（排版）；未进入下一批。
- 未改 API/权限/业务/排版；未 commit/push；未部署；play 仍 404。
