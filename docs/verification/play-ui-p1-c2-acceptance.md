# 游局 UI P1-C2 房间无障碍验收

> 日期：2026-11-27
> 结论：**C2 通过；C3/C4 未做。**
> 边界：仅房间组件；未改 API/权限/房间业务/SSE；未改 globals.css 危险色、首页、根级错误页；未部署、未 commit；play 仍 404。

## 1. 修改文件

- `src/components/rooms/RoomForms.tsx`
- `src/components/rooms/RoomLobby.tsx`
- `src/app/rooms/page.tsx`、`src/app/rooms/[code]/page.tsx` 无需改动

## 2. 无障碍改动

- **可访问名称**
  - 聊天输入：`aria-label="聊天消息"`。
  - 开局下拉：`aria-label="选择快速游戏"`。
  - 创建/加入表单输入继续使用包裹式 `<label>`。
- **动态播报**
  - `error`、`chatError`、`startError`：`role="alert"` + `aria-atomic="true"`，仅在非空时渲染。
  - 复制成功：按钮“已复制” + 全组件唯一 `role="status" aria-live="polite" aria-atomic` sr-only 播报“邀请码已复制”；复制失败走 alert。
  - A 批次的离线/连接问题 `role="status"` 保留，内容不同，不重复。
- **触控 44px**
  - 复制邀请码、离开、关闭、刷新页面、刷新确认、开局 select、登出：`min-h-10` → `min-h-11`。
  - 实测房间内 5 个可见按钮均为 44px，聊天输入 44px。
- **焦点**
  - 移除 RoomForms 3 个输入、RoomLobby 聊天输入与 select 的 `outline-none`，恢复全局 `:focus-visible` 2px outline + 3px offset。
  - 保留 `focus:border-brand` 作为附加反馈。

## 3. 测试

`npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

未新增自动测试：项目无 React 测试库，不为 ARIA/样式属性写脆弱快照；浏览器实测由总设计师完成。

## 4. 浏览器验收（真实房间）

临时库 `.tmp/preview-c2.db`，端口 3112，游客创建并新建房间 `H7BZ-5SR9`。

| 项 | 结果 |
|---|---|
| 聊天输入 | `aria-label="聊天消息"`，44px |
| 房间按钮 | 复制/离开/关闭/发送/开始均 44px |
| 复制成功 | 按钮“已复制”；仅 1 个 `role=status`，文本“邀请码已复制”，`aria-live=polite` |
| 聊天失败 | 拦截 POST `/messages` 返回 500；仅 1 个 `role=alert`，文本“聊天发送失败测试”，`aria-atomic=true` |
| 键盘焦点 | 返回链接、复制/离开/关闭、聊天输入均实测 `:focus-visible`；2px outline + 3px offset，品牌金 |
| 375px | 无横向溢出；按钮换行正常 |
| 1440px | 无横向溢出 |

截图：

- `docs/verification/play-ui-c2-375.png`
- `docs/verification/play-ui-c2-375-chat-error.png`
- `docs/verification/play-ui-c2-1440.png`

## 5. 首次创建游客的观察（非 C2 回归）

首次点击游客进入时，服务端记录 `guest_name_update_failed`（重试 2 次，`APIError`），随后 `/api/auth/me` 401；在同一页面再次提交后成功，昵称正常。

- 当时浏览器携带了此前 3109/3110/3111 多个临时库遗留的 `127.0.0.1` Cookie（Cookie 不区分端口）。
- 失败响应仍按 T-038 契约返回 200 + `nameUpdated:false` 并附带 `Set-Cookie`；本次首次失败后 Session 不可用，属于 T-037/T-038 已记录的残留场景，不是 C2 改动引入。
- 未在本轮重新调查或修复 T-037 根因；如需彻底处理，应单独立项。

## 6. 未覆盖 / 已知边界

- 当前只有 1 个快速游戏，开局 `select` 不渲染，label 仅代码检查，未做浏览器实测。
- “刷新页面/刷新确认”只在连接异常时出现；未在本轮制造断线，44px 与代码存在性为静态检查；A 批次已实测连接异常路径。
- 未用真实屏幕阅读器测试，只验证角色/属性、单条 alert/status 与焦点。
- C1 认证/管理卡片内危险色 **4.45:1** 仍留 C4。
- 未做 C3 游戏、C4 对比度/焦点收尾、E 排版。

## 7. 结论

C2 通过。C3（游戏）待批准。
