# C-01 个人站独立错误页验收

> 日期：2026-11-27
> 任务：T-051（C-01）
> 结论：**实现完成；Next 16 错误边界 retry prop 已由 `reset` 修正为 `retry`；个人站范围 lint 与 typecheck 通过；全量 lint 上次运行被 team/play 并行改动中的 `RoomLobby.tsx` 阻断（非本任务文件）；生产构建故障注入已确认页面接管、header/footer、标题与 375 布局正常，需重新构建复测“重试”按钮。**
> 边界：未改共享根级 `src/app/error.tsx`、`src/app/not-found.tsx`、`src/app/globals.css`、共享 token、游局组件/页面；未部署、未连 VPS、未 commit/push。

## 1. 文件

- 新增：`src/app/site/error.tsx`
- 更新：`docs/verification/c-01-site-error-page.md`、`docs/team/ui/STATUS.md`、`docs/team/ui/MEMORY.md`
- 未改：`src/app/site/layout.tsx`、`src/app/site/hub.css`、`src/app/site/not-found.tsx`、其他个人站页面、根级错误/404、`globals.css`、游局。

## 2. 实现

- `src/app/site/error.tsx` 是 `"use client"` 组件，接收 `{ error, retry }`；`error` 只用于读取 `digest` 记录，不渲染。**Next 16.4.6 错误边界的 retry prop 是 `retry`，旧版 `reset` 会触发 React error #441，按钮无效。**
- 错误页位于 `src/app/site/layout.tsx` 的 `.hub-shell` / `<main id="main">` 内，因此保留个人站 header、footer、深空背景和 `.hub-shell` 颜色隔离。
- 视觉复用个人站现有结构：`.hub-page.hub-not-found`、`.hub-status`、`h1`、`.hub-text-link` / `.hub-text-link--strong`；没有新增 CSS 文件或共享 token。
- 文案：
  - kicker：`ERROR`
  - 标题：`这里暂时出了点问题。`
  - 说明：`页面没有完成。可以重试；如果仍然出现，稍后再来。`
  - 操作：`重试`（`<button type="button" onClick={retry}>`）、`回到首页`（`<Link href="/">`）
- 不渲染 `error.message`、堆栈、SQL、路径或内部错误；只 `console.error("site_error", error.digest ?? "unknown")` 记录标识。
- 不自动重试、不轮询、不覆盖页面；只有用户点击才调用 `retry`。
- `document.title = siteConfig.title`（`Kacyraho · Personal Digital Space`）在客户端校正标题，避免错误态回退到根级“游局 YouJu”；未改共享根 layout/metadata。
- 44×44：`actionStyle` 给重试按钮和首页链接设置 `minHeight: 44` / `minWidth: 44`；按钮另做 `border: 0`、`background: none`、`padding: 0`、`fontFamily: inherit`，保持文字按钮外观。
- 错误页不重复 `<main>`，沿用 site layout 的 `<main id="main">`，避免嵌套 landmark。

## 3. 品牌隔离

| 检查 | 结果 |
|---|---|
| 是否在 `.hub-shell` 内 | 是；`site/error.tsx` 由 `site/layout.tsx` 包裹，header/footer/背景保留 |
| 是否出现游局品牌金 | 否；只使用 `hub-*` 类，颜色来自 `--hub-ink` / `--hub-muted` / `--hub-faint` / `--hub-accent`（焦点） |
| 是否出现游局危险红 `--color-danger` | 否；错误 kicker 用 `hub-status` 的 faint，不使用 danger |
| 是否 import 游局组件 | 否；只 import `next/link`、`react`、`@/content/site` |
| body 背景 | `body:has(.hub-shell)` 规则生效，去掉全局金色/青色渐变 |
| `::selection` / 焦点 | `.hub-shell` 规则生效：紫色 selection、紫色 2px + 3px focus |
| 根级 `error.tsx` | 未改，继续作为游局/兜底错误页 |

**已知兜底限制：** `site/error.tsx` 捕获 `site` 段页面/子树的错误，但**不能捕获 `site/layout.tsx` 自身抛出的错误**；这类错误仍会落到共享根级 `error.tsx`。根级兜底不在本任务范围。

**Next 16 已知残余：** 共享根级 `src/app/error.tsx` 仍使用旧版 `reset` prop，本任务按边界未修改。若触发根级兜底错误，其“重试”按钮可能同样无效；需后续单独批准修复。

## 4. 可访问性

- 单一 `h1`（“这里暂时出了点问题。”），说明文字是普通段落；错误页是整页导航，不需要 live region。
- `重试` 是原生 `<button type="button">`，`回到首页` 是 `<Link>`；语义清晰，键盘可操作。
- 两个操作均 `minHeight: 44`、`minWidth: 44`；`hub-text-link` 提供 hover/focus 下划线，`.hub-shell :focus-visible` 提供 2px + 3px 紫色焦点环。
- 错误状态由“ERROR”文字、标题和说明共同表达，不只靠颜色。
- 不自动聚焦、不劫持焦点；不使用 `outline: none`。
- 焦点环不会被 `.hub-main` 裁剪；操作居中，距页面边缘有 `.hub-main` 18/24px 留白。

## 5. 375px / 1440px

静态检查：

- `.hub-main` 在移动端左右 18px、桌面 24px；错误页没有固定宽度或横向排列的强制单行。
- 操作容器 `display:flex; flex-wrap:wrap; justify-content:center; gap:24px`；375px 下两个操作宽度约 44 + 58 + 24，能单行放下；即使换行也不会横向溢出。
- 标题使用 `.hub-not-found h1` 的 `clamp(2rem, 4vw, 3rem)`，中文可换行；说明文字为普通段落。
- 1440px 下内容居中，最大宽度受 `.hub-main` 1120px 限制。

生产构建故障注入已确认 375 布局无横向溢出；本任务未重新截图/实测，总设计师会重新构建并复测。

## 6. prefers-reduced-motion

- 错误页本身没有动画、自动重试或定时器。
- header/nav/footer 仅有既有的颜色过渡；`globals.css` 的全局 reduced-motion 规则会压到 0.01ms，个人站 `hub.css` 也有自己的 reduced-motion 规则。
- 错误页在 reduced-motion 下保持静态可用。

## 7. 验证

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过（无输出）；覆盖本次新增文件及个人站 UI |
| `npm.cmd run typecheck` | 通过（无错误输出） |
| `npm.cmd run lint` | **上次运行失败**：2 个错误在 `src/components/rooms/RoomLobby.tsx:323,358`（`react-hooks/preserve-manual-memoization`、`react-hooks/set-state-in-effect`）。该文件属于 team/play 的并行任务，本任务未修改；错误与 `site/error.tsx` 无关。本次 retry 修正后未再跑全量 lint。 |

未运行：`npm run verify`、测试、`build`、本地服务。按任务要求避免与 team/play 的测试/build 资源冲突；生产构建故障注入由总设计师执行，本任务只修复并记录。

说明：首次全量 lint 在本任务新增文件后曾通过；之后同一工作区再次运行出现上述 2 个错误，位于 team/play 所有的 `RoomLobby.tsx`。本任务未改该文件，最终全量 lint 以 team/play 完成后的版本为准，本任务只对新增文件负责。

## 8. 未验证 / 静态推断

- 生产构建故障注入已确认：`site/error.tsx` 能接管错误、保留个人站 header/footer/标题和 375 布局；但首次注入发现 `reset` 不是 Next 16 的 prop，点击“重试”触发 React error #441。已改为 `retry`，**待重新构建复测按钮**。
- 未在 375/1440 重新截图；未实测 44×44 命中区域与焦点环 computed style。
- `site/layout.tsx` 自身抛错仍走根级游局 error（已知兜底限制）；根级 `error.tsx` 仍用 `reset`，其重试按钮可能同样无效，按边界未改。
- 未跑全量 `verify`/`build`；最终由总设计师执行。

## 9. 结论

个人站错误态已有独立页面，视觉、文案、焦点和触控遵循个人站 v1；Next 16 `retry` prop 已修正。共享根级错误页保持不动，继续作为兜底，但其旧 `reset` prop 是已知残余。个人站 UI 范围 lint 与 typecheck 通过；全量 lint 当前受 team/play 所有的 `RoomLobby.tsx` 并行改动影响，未在本任务修改该文件。等待总设计师重新构建、复测重试按钮并做 375/1440 截图验收。

## 10. 总设计师生产验收（2026-11-27）

- 生产构建 + 临时故障注入（服务端动态错误页与客户端错误按钮）通过；探针已删除。
- 错误页保留个人站 header/footer、深空背景；标题为 `Kacyraho · Personal Digital Space`；无游局品牌金/游局错误文案。
- “重试”与“回到首页”均 44×44；焦点为个人站紫色 2px + 3px。
- 375 / 1440 无横向溢出。
- Next 16.4.6 使用 `retry` prop；修正后点击“重试”可恢复客户端错误页，无 React #441。
- 已知残余：共享根级 `src/app/error.tsx` 仍用旧 `reset`，用户未授权修改；仅记录。
- 截图：`t-051-site-error-375.png`、`t-051-site-error-1440.png`。
