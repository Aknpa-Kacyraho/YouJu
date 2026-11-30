# 游局 UI P1-B：动态路由 loading 实现记录

> 日期：2026-11-27
> 状态：实现完成，等待 B 验收；未进入 C/D/E
> 范围：仅新增动态路由段的 `loading.tsx` 骨架
> 边界：未改 API/权限/业务、个人站、`globals.css`；未新增依赖；未部署、未 commit/push；play 仍 404

## 1. 新增文件与路由清单

| 路由段 | 文件 |
|---|---|
| `/enter` | `src/app/enter/loading.tsx` |
| `/register` | `src/app/register/loading.tsx` |
| `/rooms` | `src/app/rooms/loading.tsx` |
| `/rooms/[code]` | `src/app/rooms/[code]/loading.tsx` |
| `/games/[gameId]` | `src/app/games/[gameId]/loading.tsx` |
| `/admin/security` | `src/app/admin/security/loading.tsx` |

- 均为 Server Component，没有 `"use client"`、没有数据请求、没有参数。
- 按 Next 16 App Router 约定放在对应 segment；`loading.tsx` 自动包住该 segment 的 `page` 与子 segment 的 Suspense 边界。
- 没有为 `/` 或 `src/app/site/**` 静态/个人站页面添加 loading。

## 2. 视觉与布局

- 全部使用游局现有深色 token/工具类：`bg-surface`、`bg-surface-raised`、`border-line`、`text-ink-muted`、`text-brand` 等；没有星云/紫色/个人站视觉。
- 骨架尽量匹配实际页面：
  - `/enter`、`/register`：左侧标题/说明骨架 + 右侧 420px 表单卡片骨架。
  - `/rooms`：标题/说明 + 当前身份条 + 创建/加入双卡片。
  - `/rooms/[code]`：房间头部 + 聊天区 + 成员/操作侧栏。
  - `/games/[gameId]`：对局头部 + 手牌/出牌/揭晓 + 规则/动态侧栏。
  - `/admin/security`：管理员标题/说明 + TOTP 卡片。
- 采用静态骨架，不使用 `animate-pulse` 或持续动画；因此不受 `prefers-reduced-motion` 影响，也没有新的动画/闪烁。
- 固定宽度骨架均加 `max-w-full`，移动端保持单列，不引入横向滚动。
- 没有做 C 批次的全站 44px/label/aria-live/对比度调整；仅在骨架容器使用 `aria-busy="true"`，状态文本使用 `role="status"`（部分 `sr-only`）。

## 3. 行为与错误/权限边界

- `loading.tsx` 只是路由过渡的 Suspense fallback；不改变页面数据加载、鉴权、重定向、404/403 行为。
- 未登录访问 `/rooms`、`/rooms/[code]`、`/games/[gameId]`、`/admin/security` 时，页面仍由原 `getCurrentSession`/`redirect` 逻辑决定；loading 可能在重定向完成前短暂出现。
- 非管理员访问 `/admin/security` 仍由 `notFound()` 处理；loading 不会替代 404。
- 路由错误仍由现有 `error.tsx` 处理；loading 不会吞掉错误。
- `/rooms/[code]` 与 `/games/[gameId]` 的页面组件自身仍有“正在进入房间/正在载入对局”状态；路由加载骨架只负责 segment 过渡，两者不会改变服务端鉴权或客户端投影加载语义。
- 没有新增 `loading.tsx` 到静态首页或个人站，避免无意义 fallback。

## 4. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **50 个测试文件 / 263 项通过**；
  - Next.js 16 production build 通过。
- 验证过程中发现本机 `127.0.0.1:3100` 的旧 `start-standalone` 进程（PID 22572）占用 `.next/standalone/node_modules/better-sqlite3/build/Release/better_sqlite3.node`，导致首次 build `EPERM unlink`；经用户明确同意临时停止该本地进程后重跑 verify，构建通过。未重启该进程，未连接 VPS/生产。
- 未新增自动测试：`loading.tsx` 是纯展示骨架，没有数据、状态或规则逻辑；按任务要求不为 loading 写脆弱快照测试。
- 实际导航时 loading 的出现/消失由总设计师做浏览器验收。

## 5. 已知边界 / 未验证

- 首次硬加载时，浏览器/Next 可能在页面很快返回时几乎看不到 loading；动态客户端导航时更明显。
- 若页面在 Suspense fallback 出现前就完成重定向/404/403，loading 可能不出现或只闪现；这是 Next 流式行为，不应依赖 loading 做权限提示。
- `/rooms/[code]`、`/games/[gameId]` 会出现“路由 loading 骨架 → 页面组件自身加载态”的短暂过渡；两者视觉已尽量接近，但仍需浏览器验收确认没有明显跳动。
- 未做 375px 实机、键盘、对比度、全站 a11y 扫尾（C 批次范围）。
- 未改 API/权限/业务/排版；未新增依赖；未做 D（首页文案）、E（排版）；未部署/commit。

## 6. 范围确认

- 仅 B：新增 6 个动态路由 `loading.tsx`；没有改任何 `page.tsx`、API、平台、Hub、认证/权限或数据逻辑。
- 未触碰 `src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`。
- `BOARD.md` 未改，由总设计师写。
