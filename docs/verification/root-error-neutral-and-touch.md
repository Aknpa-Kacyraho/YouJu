# 根级错误页中性兜底 + 个人站触控区域

> 日期：2026-11-27
> 任务：T-056（根级错误页中性兜底）+ T-057（个人站触控区域）
> 结论：**实现完成，个人站范围 lint 与 typecheck 通过；生产故障注入、375/1440 截图和最终全量 verify 待总设计师执行。**
> 边界：未改 `src/app/site/error.tsx`、`src/app/not-found.tsx`、`src/app/globals.css`、共享 token、游局组件/页面；未部署、未连 VPS、未 commit/push。

## 1. T-056 根级错误页

文件：`src/app/error.tsx`

| 项 | 结果 |
|---|---|
| Next 16 prop | 使用 `retry: () => void`，按钮 `onClick={retry}`；无 `reset` |
| 视觉 | 只用中性 `bg-canvas` / `border-line` / `bg-surface-raised` / `text-ink` / `text-ink-muted`；无 `brand`、无 `danger`、无 `font-display`、无 `hub-*` |
| 文案 | `ERROR` / `页面暂时无法显示。` / `可以重试；如果仍然出现，请稍后再来。`；无游局“操作没有完成”文案，无个人站品牌元素 |
| 操作 | `重试`（原生 button，调用 `retry`）+ `回到首页`（`Link href="/"`） |
| 触控 | 两者 `min-h-11 min-w-11` = 44×44；`px-5` |
| 焦点 | 显式 `focus-visible:outline-ink` + 2px + 3px offset；中性色，不是品牌金；覆盖全局 `:focus-visible` |
| 错误信息 | 只 `console.error("app_error", error.digest ?? "unknown")`；不渲染 message/堆栈/路径；不自动重试 |
| 标题/语义 | `document.title = "出错了"`；单一 `main` + `h1`；不依赖个人站/游局 header/footer |
| 产品分工 | 个人站页面错误优先 `site/error.tsx`；根级 error 是中性兜底 |

**已知 Next 限制：** 根级 `error.tsx` 不捕获根 `layout.tsx` 自身的错误；这种场景需要 `global-error.tsx`，本任务未授权，未新增。`site/layout.tsx` 自身抛错仍会落到根级 error（中性兜底），不会回到游局金色页。

**和 `site/error.tsx` 的关系：**

- `site/error.tsx`：个人站 `site` 段页面/子树错误，保留个人站 header/footer、深空背景、`document.title` 校正；已由 T-051 完成，本任务未改。
- `src/app/error.tsx`：所有未被更近边界捕获的错误的中性兜底；没有品牌色、没有产品 layout。

## 2. T-057 个人站触控审计

原则：只扩大命中区，不改字号、颜色、间距观感；使用透明伪元素或对称 padding + 负 margin，保持布局。

| 目标 | 处理 | 结果 / 说明 |
|---|---|---|
| `.hub-brand` | 既有 `min-height: 44px`（T-022） | 44 高；logo mark 34px 未变 |
| `.hub-nav a` | `::before` 高 44px；`.hub-nav` padding 6→7 / margin -6→-7 | 44 高命中区；link 自身高度不变，`aria-current` 星标位置不变；header 总高仍 70/110 |
| `.hub-header-link`（游局外链） | `::before` 44×44 | 文字位置不变；不再只有 39×14 左右的小目标 |
| `.hub-footer-nav a` | `::before` 高 44px，宽度保持自然 | 44 高；**宽度例外**：6 个 11px 链接、间距 12px，强行 44 宽会重叠或改变 footer 布局；按行内/密集导航例外处理 |
| `.hub-text-link` | `::before` 高 44px，宽 `max(100%, 44px)` | 44×44；现有链接带图标或 ≥4 个中文字，宽度通常已 ≥44；不改变行内布局 |
| `.hub-back-link` | `::before` 高 44px，宽 `max(100%, 44px)` | 44×44；`margin-top: 36px` 视觉间距和后续内容位置不变 |
| `.hub-project-heading h3 a` | `padding-block: 7px`（内联链接） | 标题命中高度约 ≥44；垂直 padding 不影响行盒，标题/副标题视觉位置不变 |
| `.hub-platform-row a`（歌单/Steam 主页） | `::before` 高 44px，宽 `max(100%, 44px)` | 子页独立外链 44×44；不改变 metadata 行布局 |
| `.hub-social-row` | 既有 `min-height: 56px`，整行可点 | 已 ≥44 |
| `.hub-entry-row` | 既有 `min-height: 64px`，整行可点 | 已 ≥44 |
| `.hub-journal-row` | 既有 `min-height: 64px`，整行可点 | 已 ≥44 |

### 不强行撑大的行内链接

- `.hub-platform-row` 内的文字链已单独补 44 高；其余正文中的行内链接（如段落内说明）按例外规则处理，不为了 44px 破坏段落排版。
- Footer nav 是密集的 11px 链接行（gap 12px）；只补 44 高，不补 44 宽，避免相邻链接命中区重叠或 footer 换行/位移。这是本任务唯一未达到严格 44×44 宽度的目标。

### 视觉/布局不变的技术细节

- `.hub-nav` 的 padding 与负 margin 同步 +1px：44px 命中区不被 `overflow-x: auto` 裁剪，同时 nav 的 margin box 高度不变，header 高度保持 70/110。
- 伪元素是透明绝对定位，不参与布局；不改变文字、颜色、字体、间距。
- 没有 `outline: none`；焦点仍由 `.hub-shell :focus-visible` 提供紫色 2px + 3px offset。

## 3. 375 / 1440

静态检查：

- Header：nav 只增加垂直命中区，nav margin box 高度不变；桌面 70px、移动 110px 的既有高度不变。
- Footer：伪元素不参与布局；桌面三列/移动单列的结构不变；footer nav 不增加宽度，不会换行。
- 子页：`.hub-text-link` / `.hub-back-link` 的伪元素绝对定位，不参与布局；不产生横向溢出。
- 根级 error：`max-w-md` + `px-6`，两个操作 `flex-wrap`；375 下两个 44 高按钮可换行，不横向溢出。
- 未在 375/1440 浏览器实测；总设计师会截图验收。

## 4. 键盘 / 对比度 / reduced motion

- 键盘：所有命中区仍对应原 `<a>`/`<button>`；Tab 顺序不变；焦点环仍在实际链接/按钮上，伪元素不创建额外焦点。
- 对比度：未新增颜色；根级 error 使用 `ink`/`ink-muted` 中性 token；个人站触控改动不涉及颜色。
- `prefers-reduced-motion`：未新增动画；只增加命中区；现有个人站/全局 reduced-motion 规则不变。

## 5. 验证

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/error.tsx src/app/site src/components/hub` | 通过（无输出） |
| `npm.cmd run typecheck` | 通过（无错误输出） |
| 静态检查：根级 error 无 `text-brand` / `bg-brand` / `border-brand` / `font-display` / `reset` | 通过 |
| `hub.css` 语法（PostCSS parse，非构建） | 通过 |

未运行：全量 `npm run verify`、测试、`build`、本地服务。按任务要求避免与 team/play 并行冲突；总设计师会做最终全量 verify 和生产故障注入。

## 6. 未验证 / 已知风险

- 未在浏览器触发根级 error；未验证实际 DOM、`retry` 点击、`document.title`、44px 命中区域和中性焦点 computed style。
- 未在 375/1440 截图；header 高度、nav 星标位置、footer 间距为静态推断。
- Footer nav 的短标签（Home/Games/Music 等）按 11px 字号静态估算仍可能小于 44px；只补了 44 高，避免密集行重叠。若要求严格 44×44，需要调整 footer 间距/布局，属于视觉变更，需另行批准。
- 根级 `error.tsx` 不能捕获根 `layout.tsx` 自身错误；需要 `global-error.tsx`，未授权。
- 未跑全量 lint；上次全量 lint 的失败点在 team/play 所有的 `RoomLobby.tsx`，本任务未改该文件。最终以 team/play 完成后的版本为准。

## 7. 结论

- T-056：根级错误页已改为中性兜底，使用 Next 16 `retry`，无品牌金/游局/个人站元素，44×44 + 中性焦点；个人站 `site/error.tsx` 保持优先。
- T-057：个人站 header/footer/独立文字链接/返回链接/项目标题/平台外链的命中区已扩大；除 footer nav 的密集行宽度例外外，目标达到 44×44；视觉和布局未改。
- 等待总设计师做生产故障注入、375/1440 截图和最终全量 verify。

## 8. 总设计师生产验收（2026-11-27）

- 生产构建 + 临时根级探针（已删除）通过：服务端/客户端错误均进入中性 `src/app/error.tsx`。
- 标题“出错了”；文案“页面暂时无法显示。”；无游局/个人站品牌文案或颜色。
- 重试/回到首页 44×44；焦点 `ink` 2px + 3px；客户端错误“重试”可恢复，无 React #441。
- 375/1440 无溢出；截图 `t-056-root-error-375.png`、`t-056-root-error-1440.png`。
- 个人站触控实测：nav 伪元素 44 高、文字链 44×50.8、header 111/71；footer 密集导航仍为 44 高/约 29.5 宽（例外）。
- 最终 `npm run verify` 51/273 通过。
- 已知残余：根 layout 自身错误需 `global-error`；根级 `not-found.tsx` 本批未改；footer 宽度例外。
