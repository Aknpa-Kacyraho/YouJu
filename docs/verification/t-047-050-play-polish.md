# T-047～T-049 游局体验修复

> 日期：2026-11-27
> 状态：实现完成，等待浏览器验收
> 边界：未改 site/globals/根级错误页/API/规则/SSE/权限；未部署/commit；play 仍 404

## 1. 修改文件

- `src/components/rooms/RoomLobby.tsx`
  - T-047：游戏列表 loading/error/retry 状态；失败不再伪装成“暂无游戏”。
  - T-048：长房间名换行、人数超上限文案、房间返回/加载更早 44px。
- `src/components/focus-ring.ts`（新增）
  - T-049：共享 `FOCUS_RING` 常量。
- `src/components/auth/EnterForm.tsx`
- `src/components/auth/RegisterForm.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- `src/components/rooms/RoomForms.tsx`
- `src/components/rooms/RoomLobby.tsx`
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
  - 移除各自重复的 `FOCUS_RING` 常量，改为从 `@/components/focus-ring` import。
- 文档：本文件、`docs/verification/t-050-contrast-sampling.md`、`docs/verification/e-typography-inventory.md`、`STATUS.md`、`MEMORY.md`

## 2. T-047 游戏列表失败 + 重试

- `RoomLobby` 新增 `gamesStatus: "idle" | "loading" | "ready" | "error"`。
- 房主 LOBBY：
  - 初始/加载中：显示 `role="status"` 的“正在加载游戏列表…”。
  - 请求失败（网络/非 2xx）：显示 `role="alert"` 的“游戏列表加载失败。” + 44px“重试”按钮；按钮重新 GET `/api/games`。
  - 只有请求成功且 `quick` 列表为空：显示“暂无可用的快速游戏。”
  - 401：跳转 `/enter`。
- 开始按钮/select 只在 `gamesStatus === "ready"` 且列表非空时出现；失败时不会出现错误的选择/开始入口。
- 未改 `/api/games`、开始游戏 API、权限或开始条件。
- 重试按钮使用共享 `FOCUS_RING`、`min-h-11`。

## 3. T-048 房间 P2

- 长房间名：header 左列 `min-w-0`，`h1` 加 `break-words`；375px 不再撑破布局。
- 人数文案：
  - `memberCount < min`：保留“还需等待玩家加入，达到人数要求后才能开始。”
  - `memberCount > max`：新增“人数超过上限（最多 N 人），请减少成员后再开始。”
  - 开始条件仍由原 `playerCountReady`/API 决定，未改业务。
- 顶部“← 房间入口”与聊天“加载更早”：
  - 改为 `inline-flex min-h-11 items-center` + `FOCUS_RING`；独立控件达到 44px。
  - 正文行内链接不动。

## 4. T-049 焦点常量收敛

- 新增 `src/components/focus-ring.ts`：
  ```text
  focus-visible:outline
  focus-visible:outline-2
  focus-visible:outline-offset-[3px]
  focus-visible:outline-brand
  ```
- 六个组件删除本地重复常量并 import 共享常量；视觉语义不变。
- `src/games/**/ui` 通过 `@/components/focus-ring` 引用纯常量，不触碰游戏规则纯函数边界。
- 没有新增 `outline-none`；没有改 `globals.css`。

## 5. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 未新增自动测试：T-047 是组件异步状态，项目无 React 测试库；T-048/T-049 是 class/常量迁移，不写脆弱 UI/ARIA 快照。
- 未做真实浏览器失败注入/重试、375 长房间名、焦点复验；总设计师最终验收。

## 6. 未验证 / 边界

- `/api/games` 失败需要浏览器/网络拦截验证；本批未启动真实失败注入。
- 长房间名 375px 需实机确认。
- T-047 的 loading 文案可能只在慢网络下短暂出现；不是长期状态。
- 未改业务/API/SSE/权限、site/globals/根级错误页；未进入 E；未 commit/deploy。
