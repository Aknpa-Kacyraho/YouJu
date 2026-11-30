# T-063 Rematch UI

> 日期：2026-11-27
> 状态：UI 实现完成，等待平台接口与最终集成验收
> 边界：未改 platform/API/schema/rules/site/root error/globals；未部署/commit；play 仍 404

## 1. 修改文件

- `src/components/rooms/RoomLobby.tsx`
  - FINISHED 房主：“再来一局”按钮（44px、共享 FOCUS_RING、pending 禁用/“开局中…”）。
  - FINISHED 非房主：“等待房主开新局。”短说明，不加 live region。
  - 保留“查看对局结果”“关闭房间”。
  - rematch 错误：本地 `role="alert"` + `aria-atomic`，并刷新房间状态。
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
  - 结算横幅附近增加“返回房间，再来一局”Link（44px、FOCUS_RING），房主/成员都可用；不显示无法判断的房主专属按钮。
- `docs/verification/t-063-rematch-ui.md`（本文件）
- `STATUS.md`、`MEMORY.md`

## 2. API 对接

调用契约：
`POST /api/rooms/{code}/rematch`（房主 only）

成功信号（实际只依赖 gameId 跳转）：
```json
{ "ok": true, "data": { "gameId": "...", "roomCode": "...", "roomVersion": 1 } }
```

- 使用现有 `fetchWrite`（15 秒超时、不自动重试）。
- 成功后 `router.push("/games/{gameId}")`。
- 其他成员依赖 `room.updated` → IN_GAME → 现有“进入对局”入口。
- 不创建客户端假 gameId、不乐观修改 room。

## 3. 状态与错误

| 响应 | 行为 |
|---|---|
| 200 + gameId | 跳转新对局 |
| 200 但缺 gameId | alert“开局响应不完整，请刷新确认。”+ 刷新房间 |
| 403/409/422 | 显示服务端通用 message + 刷新房间；不自动重试 |
| 401 | 服务端/刷新房间路径跳 `/enter` |
| 网络超时/中断 | alert“开局结果未知，请刷新确认。”+ 刷新房间；不重放写 |
| pending | 按钮 disabled，文案“开局中…”，避免双击 |

- rematch 错误使用独立 `rematchError`，不覆盖普通房间 `error`；只在非空时渲染一个 alert。
- 如果 409 是因为其他请求已开新局，刷新后房间为 IN_GAME，错误仍可见，且“进入对局”入口出现。
- 不改变 FINISHED 的关闭/结果/只读语义。

## 4. 布局 / 触控 / 焦点

- “再来一局”为结果操作区内的全宽 44px 按钮，位于“查看对局结果”之前；不改变房间页面结构。
- 非房主短说明与错误均在操作区，375 可换行。
- 结算页链接 `inline-flex min-h-11 items-center`，位于结算横幅之后，不影响 role=status 结算区域。
- 共享 `FOCUS_RING`；未新增 `outline-none`/`min-h-10`。

## 5. 验证

按任务要求只运行：

- `npm run lint`：通过。
- `npm run typecheck`：通过。

未运行全量 verify/test/build；平台 rematch 接口可能尚未完成，需总设计师集成后做真实 4 人连续开局、成员视角、旧局可查、375/1440 验收。

静态检查：

- 无 platform/API/schema/game rules 改动；
- 新按钮 44px/FOCUS_RING；
- 403/409/422 与网络失败均有可见 alert + 刷新路径；
- 结算页返回房间入口 44px；
- C1–C4 的 alert/status/焦点语义未改。

## 6. 未验证 / 边界

- 未实际调用 rematch 端点（平台可能未完成）；若端点未就绪，UI 会显示服务端错误并刷新，不会静默。
- 旧对局页仍可查看；房间只指向新 gameId，旧局入口依赖已知 URL/历史（T-058 已记录）。
- 旧局 `roomCode=null` 时，顶部返回链接显示“← 返回大厅”，结算区链接显示“返回大厅”；`href` 仍为 `/rooms`，不再把“返回房间/再来一局”指向大厅而误导。新局 `roomCode` 存在时保持“← 返回房间”/“返回房间，再来一局”。
- 非房主不显示按钮，只显示等待房主说明；无房主判断在前端以外的授权逻辑，最终由服务端 403 保证。
- 未改业务/API/规则/SSE/权限；未部署/commit；play 仍 404。
