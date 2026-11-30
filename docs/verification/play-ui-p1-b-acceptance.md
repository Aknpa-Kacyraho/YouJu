# 游局 UI P1-B 路由 loading 验收

> 日期：2026-11-27
> 结论：**B 通过，T-018 转 DONE；D/C/E 未做。**
> 边界：仅本机；未改 API/权限/业务/数据加载；未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404。

## 1. 覆盖

新增 6 个 `loading.tsx`：

- `src/app/enter/loading.tsx`
- `src/app/register/loading.tsx`
- `src/app/rooms/loading.tsx`
- `src/app/rooms/[code]/loading.tsx`
- `src/app/games/[gameId]/loading.tsx`
- `src/app/admin/security/loading.tsx`

未给 `/`、`src/app/site/**` 或静态页面添加 loading。

## 2. 实现审查

- 全部为 Server Component，无数据请求、无 `"use client"`、无新依赖。
- 使用现有游局 token：`bg-surface`、`bg-surface-raised`、`border-line`、`text-ink-muted`、`text-brand`。
- 静态骨架，无持续动画；不新增 reduced-motion 问题。
- 骨架按页面结构布局，固定宽度均带 `max-w-full`；移动端单列。
- `aria-busy="true"` + `role="status"` sr-only 文案；装饰骨架 `aria-hidden`。
- 不改变数据加载、鉴权、重定向、404/403、错误页。

## 3. 测试

`npm run verify`：**通过**，退出码 0（50 文件 / 263 项 + build + standalone）。

未新增自动测试：loading 是纯展示骨架，无数据/状态逻辑；不做脆弱快照测试。

## 4. 浏览器验收

通过延迟 RSC 请求 2.5 秒，让 loading 真正显示：

| 视口 | 结果 |
|---|---|
| 375px | `/register` → `/enter`：`aria-busy=true`、sr-only“正在加载入口…”，无横向溢出；延迟后正常进入页面 |
| 375px | `/enter` → `/register`：`aria-busy=true`、sr-only“正在加载注册入口…”，无横向溢出；延迟后正常进入 |
| 1440px | `/register` → `/enter`：`aria-busy=true`、sr-only 文案，无横向溢出；延迟后正常进入 |

截图：`docs/verification/play-ui-b-1440-loading.png`

骨架视觉为深色表面/细线/品牌金按钮占位，与游局现有页面一致。

## 5. 未逐一实机验证

- `/rooms`、`/rooms/[code]`、`/games/[gameId]`、`/admin/security` 已代码审查 + build 通过，但未逐一做真实延迟导航。
- 原因：本地游客登录受 T-037 的 Cookie/昵称问题干扰；admin 需要 TOTP。
- `/rooms/[code]`、`/games/[gameId]` 可能出现“路由骨架 → 页面自身客户端加载态”的短暂过渡；需后续在真实登录环境确认。

## 6. 已知边界

- loading 只用于路由过渡，不用于权限/错误提示；重定向/404 仍由原 page 决定。
- 未做 C（44px/label/aria-live/对比度）、D（首页文案）、E（排版）。
- 未部署、未 commit、未连 VPS、未执行生产 migration。

## 7. 结论

B 通过。D/C/E 按计划后续逐项批准。
