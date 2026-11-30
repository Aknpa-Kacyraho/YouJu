# 游局 UI P1-A 连接与反馈验收

> 日期：2026-11-27
> 结论：**A 通过，T-016 转 DONE；B/C/D/E 未做。**
> 边界：仅本机；未改 API/权限/业务/排版；未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404。

## 1. 范围

- `navigator.onLine` + `online`/`offline` 状态
- 离线横幅、恢复后重新对账
- 401/403/429 提示
- T-027：多标签第 3 连接说明不被普通对账清空
- RoomLobby / DemoQuickBoard 连接文案一致
- 复制、离开、关闭、加载更早、登出失败反馈
- 非幂等写操作超时保护
- EnterForm 失败反馈审计（已有，未改）

## 2. 实现要点

- 共享 `use-network-status`、`connection-feedback`、`write-request`。
- `fetchWrite` 15 秒超时后中止请求；调用方提示“结果未知，请刷新确认”，不自动重发。
- 自动恢复只用于幂等 GET / SSE 重连；写操作一律手动确认。
- `connectionIssue` 与普通 `error` 分离；`reconcile-success` 不清理连接说明。
- `RoomLobby` 的 rate-limited/unavailable 增加“刷新页面”按钮，仅 `window.location.reload()`，不重放写请求。
- SSE 的 A3 建连续验、A4 心跳、A5 sign-out 撤销、T-024 对账/版本守卫/删除消息保护均未改。

## 3. 测试

- `tests/unit/sse-client-sync.test.ts`：**12/12 通过**
- 全量 `npm run verify`：**通过**，退出码 0（50 文件 / 263 项 + build + standalone）

## 4. 浏览器交互验收

| 场景 | 结果 |
|---|---|
| 离线 | 显示“网络已断开”；离开/关闭/发送/开始全部禁用 |
| 恢复 | 横幅消失，SSE 重连，回到“实时已连接” |
| 多标签第 3 连接 | 持续显示“连接数已达上限/请刷新”，1.2 秒后仍保留；有刷新入口 |
| 复制失败 | 显示“复制失败，请手动选择邀请码” |
| 离开失败 | 只发 1 次请求；显示“结果未知/刷新确认”；写操作全部禁用 |
| 非幂等超时 | 单元测试断言只调用 fetch 一次 |

## 5. 已知边界

- EventSource 不暴露 HTTP 状态码；SSE 端点自身 429 时只能提示“可能是连接数已达上限”，不能精确标记。
- `navigator.onLine` 只表示浏览器认为在线，不保证服务端可达；服务端 5xx/代理失败归为 unavailable。
- 没有 React 测试库，组件接线主要靠代码审查、构建和纯函数测试；浏览器验收覆盖关键路径。
- `EnterForm` 审计后保持 P4-2 冻结实现（已有错误反馈、无自动重试）。
- 44px / label / aria-live / 对比度全站扫尾属于 C；字号/字重/serif/留白属于 E，均未做。
- 验收中发现既有问题：游客昵称更新偶发 `Unauthorized`，route 返回 200 吞错，显示名回退默认值；已登记 T-037，属 P4-2 冻结范围，待批准。

## 6. 结论

A 通过。B（loading）、C（a11y 扫尾）、D（首页文案）、E（排版）按计划后续逐项批准。
