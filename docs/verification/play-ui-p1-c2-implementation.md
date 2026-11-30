# 游局 UI P1-C2：房间无障碍修复

> 日期：2026-11-27
> 状态：实现完成，等待 C2 验收；未进入 C3/C4/E
> 范围：房间入口与房间内页面的可访问名称、错误播报、复制状态、触控与焦点
> 边界：未改 API/权限/房间业务/SSE、`globals.css`/`--color-danger`、首页、根级错误页；未新增依赖；未部署/commit；play 仍 404

## 1. 修改文件

- `src/components/rooms/RoomForms.tsx`
  - 错误横幅加 `role="alert"` + `aria-atomic="true"`。
  - 输入框移除 `outline-none`（3 个）。
  - 登出按钮 `min-h-10` → `min-h-11`。
- `src/components/rooms/RoomLobby.tsx`
  - 聊天输入框补 `aria-label="聊天消息"`。
  - 开局游戏 `<select>` 补 `aria-label="选择快速游戏"`。
  - 复制邀请码按钮增加单一 `role="status"` / `aria-live="polite"` / `aria-atomic` 隐藏播报“邀请码已复制”；复制失败继续走 `error` 的 alert。
  - `error`、`chatError`、`startError` 加 `role="alert"` + `aria-atomic="true"`。
  - 复制邀请码、离开、关闭、刷新页面、刷新确认、开局 select 的 `min-h-10` → `min-h-11`。
  - 聊天输入框与 select 移除 `outline-none`（2 个）。
- `docs/verification/play-ui-p1-c2-implementation.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

`src/app/rooms/page.tsx`、`src/app/rooms/[code]/page.tsx` 无需改动。

## 2. 可访问名称

- RoomForms：房间名称、人数上限、邀请码继续使用包裹式 `<label>`；未用 placeholder 代替 label。
- RoomLobby：
  - 聊天输入：`aria-label="聊天消息"`。
  - 开局 select：`aria-label="选择快速游戏"`。
  - 其他按钮均有可见文字名称；无纯图标按钮。

## 3. 动态播报与重复控制

- `error`（页面级错误/复制失败/离开关闭失败）一个 `role="alert"`，只在非空时渲染。
- `chatError` 一个 `role="alert"`；发送结果不确定时同时出现的 `uncertainWrite` 横幅不加 live，避免与 chatError 双播报。
- `startError` 一个 `role="alert"`；与页面级 `error` 内容不同、区域不同，不合并业务分支。
- 复制成功：
  - 按钮文字“已复制”保留；
  - 全组件只有一个 `role="status"` / `aria-live="polite"` 的 `sr-only` 区域播报“邀请码已复制”；
  - 复制失败设置 `copied=false` + `setError`，只走错误 alert，不产生第二个 live region。
- A 批次已有的离线 `role="status"`、连接问题 `role="status"` 保持原样；内容不同，未重复添加。
- pending 文案（离开中/关闭中/发送中）未加 live region。

## 4. 触控目标

- RoomLobby 从 40px 提升到 44px 的控件：
  - 复制邀请码
  - 离开房间
  - 关闭房间
  - 刷新页面（连接问题）
  - 刷新确认（结果未知）
  - 开局游戏 select
- RoomForms：
  - 登出按钮 40px → 44px。
- 静态检查：`src/components/rooms/**` 与 `src/app/rooms/**` 已无 `min-h-10`；RoomForms 创建/加入/登出主按钮和输入均已是 `min-h-11`。
- 未做全站触控扫尾（C 其他批次）。

## 5. 焦点

- 移除焦点抑制的输入/下拉：
  - RoomForms 3 个输入；
  - RoomLobby 聊天输入、开局 select。
- 保留 `focus:border-brand` 作为附加颜色反馈；现在全局 `:focus-visible` 的 2px 品牌色 outline + 3px offset 生效。
- 按钮/链接没有 `outline-none`，继续使用全局焦点环；没有改变鼠标点击行为。

## 6. 对比度记录（C4 再处理）

按当前 token 与 `danger/10` 背景混合计算：

| C2 元素 | 背景 | 对比度 |
|---|---|---|
| RoomForms 错误横幅 | `danger/10` 覆盖 `canvas` | **4.90:1** |
| RoomLobby 页面级 `error` | `danger/10` 覆盖 `canvas` | **4.90:1** |
| `chatError` | `surface` | **4.94:1** |
| `startError` | `surface` | **4.94:1** |
| `uncertainWrite` | `danger/10` 覆盖 `canvas` | 4.90:1 |

- C2 范围内错误文字均达到普通文字 4.5:1。
- C1 认证/管理卡片内的 4.45:1 仍存在，留 C4；本轮未改 `--color-danger`。

## 7. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 静态检查：
  - `src/components/rooms/**`、`src/app/rooms/**` 无 `min-h-10` / `outline-none`；
  - 聊天输入与 select 有 aria-label；
  - error/chatError/startError 均有 role alert；
  - 复制成功只有一个 live status。
- 未新增自动测试：本轮是 JSX 语义/样式属性改动，项目没有 React 测试库；不为 ARIA 属性写脆弱快照。真实键盘 Tab/焦点环、屏幕阅读器、375/1440 由总设计师浏览器复验。

## 8. 已知边界 / 未验证

- 未做真实浏览器 Tab 顺序、焦点环截图或屏幕阅读器实测。
- RoomLobby 可能出现多个不同区域的 alert（页面 error、chatError、startError）；内容不同，未合并，避免改变业务分支；如实际播报体验不佳，C2 验收时再定。
- Copy 成功 live status 为 `sr-only`，视觉反馈仍依赖按钮“已复制”。
- 未改 A 的 T-027/写操作不确定语义；未改 SSE/API/权限/业务。
- 未做 C3/C4/E 排版；未改 `globals.css`/`--color-danger`、首页、根级 `error.tsx`/`not-found.tsx`；未新增依赖；未部署/commit；play 仍 404。
