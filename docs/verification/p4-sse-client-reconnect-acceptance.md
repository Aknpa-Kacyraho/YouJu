# T-024 SSE 方案 A 客户端重连验收

> 日期：2026-11-26
> 结论：**通过，转 DONE**；多标签提示遗留 P2（T-027）。

## 验收环境

- `npm run build` 产物 + standalone，临时预览库 `.tmp/preview-t024.db`（验收后删除），端口 3104。
- 本地验收注入 `APP_URL=http://127.0.0.1:3104`、`TRUSTED_ORIGINS=http://127.0.0.1:3104`，**未改 `.env`**。
- 浏览器：Playwright Chromium。

## 代码审查

- `RoomLobby`：`onopen` / `ready` 都调用 `reconcileRoom()`；`ready` 解析 `status/version`；`CLOSED` 立即收尾。
- `DemoQuickBoard`：`onopen` / `ready` 都调用 `reconcile()`；解析 `status/finished/revision`；`FINISHED` 收尾。
- 版本守卫：`acceptRoomSnapshot` / `acceptGameSnapshot` 只接受不低于当前的版本；等值允许覆盖。
- 消息合并：`mergeRoomMessages` 把 `deleted` 视为终态，旧响应不能复活已删除消息。
- 错误分类：`EventSource` 仅 `readyState === CLOSED` 时用普通 GET 探测；401 跳 `/enter`，403 清空旧状态，429 提示连接上限，网络错误保留自动重连。
- 未改 `src/app/api/**`、`src/platform/**`、Hub、P4-2、个人站。

## 测试

- `tests/unit/sse-client-sync.test.ts`：**9/9 通过**（本次复跑）。
- ui/play 的全量测试：36 文件 / 188 项通过（play 执行）。
- `lint` / `typecheck` / `build`：play 执行通过。

## 真实浏览器重连

测试步骤：

1. 游客进入，创建房间，进入 `RoomLobby`。
2. 初始连接：SSE `/stream` 200；`onopen` / `ready` 触发 `GET /api/rooms/{code}` + `/messages` 200。
3. 停止服务器约 2 秒：SSE 出现两次 `ERR_CONNECTION_REFUSED`。
4. 重启服务器：浏览器自动重连；重连后再次出现 `GET /api/rooms/{code}` + `/messages` 200。
5. 页面恢复“实时已连接”，无“重连中”残留。

结论：**重连后重新拉投影在真实浏览器中生效**，断线期间事件丢失不再导致长期旧状态。

## 多标签

- 第 1 标签：实时已连接。
- 第 2 标签：实时已连接（命中每用户每房间 2 连接上限）。
- 第 3 标签：显示“实时连接不可用”，**但没有显示“可能是连接数上限 / 请刷新”说明**。

原因：`handleSseFailure` 设置错误说明后立即调用 `reconcileRoom()`；普通 GET 成功会把 `error` 清空，只留下连接文案。核心行为正确（没有停在“重连中”），提示信息不足。登记 T-027。

## 未验证

- 401/403 的真实浏览器场景（单元测试覆盖分类，代码审查通过）。
- 真机、屏幕阅读器、生产 Caddy 代理下的长连接。
- SSE 端点自身 429 无法精确分类；当前退化为“实时连接不可用”。

## 结论

方案 A 的核心目标达成：重连对账、版本守卫、删除消息保护、401/403/429 分支、网络错误保留自动重连。T-024 通过。

遗留 T-027（P2）：多标签第 3 连接时保留“可能是连接数上限 / 刷新”说明，不被成功对账清空。
