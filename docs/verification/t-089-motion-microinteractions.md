# T-089 页面转场与微交互细化

- 日期：2026-11-29
- 类型：本地 UI 交互细化（LOCAL ONLY，未部署、未 commit）
- 结论：**完成并通过总设计师验收**。项目卡、CTA、链接、导航的 hover / focus / active 反馈已补齐，触屏不依赖 hover；首页 reveal 与 Hero 入场节奏收紧；路由级 View Transition 经实测导致导航从约 18ms 退化到 757–1530ms，**按任务要求放弃**，保留浏览器原生即时切换。
- 关联：T-088（视觉系统）、T-022/T-057（焦点与触控）、T-013（颜色隔离）

## 1. 改了什么

只改 `src/app/site/hub.css`，未改组件结构、`src/content/**`、`layout.tsx`、`globals.css`、游局；未新增依赖。

| 区域 | 改动 |
|---|---|
| 主 CTA | `.hub-hero-cta:active`：回到 `translateY(0)`，背景/边框加深；hover 仍为 `-1px` |
| 链接箭头 | `.hub-text-link` / `.hub-hero-cta` / `.hub-project-index-row` / `.hub-social-arrow` / 音乐曲名的箭头在 `:focus-visible` 与 `:hover` 时 `translate(2px, -1px)`，`:active` 归零；`160ms` 过渡 |
| 项目卡 | 保留 T-088 的 `-4px` + 紫边 + 柔光；`@media (hover: none)` 下重置卡片/索引行/首页入口行的 hover 位移，避免触屏粘滞 |
| 导航 | `:active` 文字转 `--hub-ink`；当前项仍是 `aria-current` + 星点 + ink（T-021） |
| 触屏 | `@media (hover: none)` 只关闭位移，不关闭颜色/边框；操作不依赖 hover |
| 内容进入 | Hero 入场 `820ms → 720ms`、阶梯 `60/170/270/370/460ms`、位移 `10px → 8px`；区块 reveal `700ms → 560ms`、位移 `8px → 6px` |
| reduced motion | 关闭箭头 transition 与 focus/active 位移；保留既有 Hero/星云/星空关闭规则 |

## 2. 为什么

1. **路由转场先实测再决定**：用 React 19.3 的 `<ViewTransition default="site-fade">` 包裹 8 个 page，并固定 header/footer 快照。实测（本地 standalone，Edge/Chromium）：
   - 无转场基线：Music → Projects `18ms`、Projects → Music `17ms`；
   - 启用转场后：首页 → Music `766ms`、Music → Projects `757ms`、Projects → Music `1530ms`；
   - 转场代码已完整回退；回退后首页 → Music `45ms`、back `18ms`。
   延迟远超“无明显延迟”要求，说明当前 Next 16 静态预渲染 + ViewTransition 组合不适合本项目，故不做整页转场。
2. **触屏不能依赖 hover**：T-088 的卡片/索引行 hover 位移在触屏上可能粘滞。新增 `@media (hover: none)` 只重置 `transform`，保留边框反馈；点击目标本身仍是链接，不依赖 hover。
3. **active 反馈要真实**：主 CTA 按下时回落到原位并加深背景，弥补 `-1px` hover 在按下时“没有变化”的空洞感；导航/链接 active 只改颜色，不位移。
4. **进入节奏更利落**：T-088 的 700/820ms 偏慢；收紧到 560/720ms，仍保留阶梯与“只播一次”，不改变 `RevealRoot` 逻辑，也不让动画成为获取内容的前提。

## 3. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过（无输出） |
| `npm.cmd run typecheck` | 通过（无输出） |
| `npm.cmd run build` | 通过，`Compiled successfully`；`/site` 静态预渲染，5 个项目详情生成 |
| `npm.cmd run test` / `verify` | 总设计师全量 `npm.cmd run verify`：**61 文件 / 332 项通过，退出码 0**；build 通过 |

## 4. 浏览器实测（本地 standalone，`site.localhost:3000`）

- **导航**：首页 ↔ Projects ↔ Music 正常；`history.back()` / `forward()` 正常；直接打开各 URL 正常；控制台 `errorsOnly` 为空。
- **导航耗时**：回退转场后首页 → Music `45ms`、back `18ms`（`performance.now()` + h1 变化轮询）。
- **CTA**：hover `translateY(-1px)` + 背景 `0.18`；focus `2px` 紫 outline + `3px` offset、箭头 `translate(2px,-1px)`；active 背景 `0.24`、`translateY(0)`。
- **项目卡**：hover/focus-within `translateY(-4px)`、紫边、柔光；键盘焦点落在卡内链接时卡片同步上浮；焦点环完整。
- **导航当前态**：Projects 项 `aria-current="page"`、ink 色、上方 3px 星点。
- **触屏**：`matchMedia('(hover: none)') === true`、`(pointer: coarse) === true`；375px 无溢出。
- **reduced motion（375）**：Hero / 星云 `animation: none`；4 个 reveal 全部 `shown`、opacity 1；箭头 `transition-duration: 0.01ms`；`scrollWidth 375 / clientWidth 375`。
- **横向溢出**：首页 1440 `1425/1425`、768 `753/753`、375 `375/375`；Projects 同档一致。

### 总设计师独立验收（2026-11-29）

- 375 触屏上下文：`(hover: none)` / `(pointer: coarse)` 为 true；YouJu 大卡 hover 后 `transform: none`；首页 4 个索引行存在；无横向溢出 `375/375`。
- 1440/768/375：首页 4 个索引行、Projects 4 张卡片、Music 10 行；四页无溢出（`1425/1440`、`753/768`、`360/375`）；控制台无 error。
- 导航：首页 → Projects `116ms`、back `37ms`（含测试轮询开销）；无 ViewTransition 残留。
- reduced-motion 375：4 个 reveal 全部 `shown`、hero animation `none`、箭头 transition `0.01ms`。
- 触屏补漏：`@media (hover: none)` 已包含 `.hub-home .hub-project-entry:hover`。

## 5. 截图

均位于 `docs/verification/`：

- 交互：`t-089-card-hover-1440.png`、`t-089-card-focus-1440.png`、`t-089-cta-hover-1440.png`、`t-089-cta-active-1440.png`、`t-089-cta-focus-1440.png`、`t-089-nav-current-1440.png`
- reduced motion：`t-089-reduced-motion-375.png`
- 关键屏：`t-089-home-1440.png`、`t-089-home-768.png`、`t-089-home-375.png`、`t-089-projects-1440.png`、`t-089-projects-768.png`、`t-089-projects-375.png`

> `card-hover` 与 `cta-active` 使用临时等价类/inline style 模拟（browse MCP 无法保持鼠标按下）；真实 hover 已读取到过渡中的 `translateY(-3.76px)` 与边框变化，active 规则已在 CSS 中。

## 6. 未验证 / 风险

- **路由转场已放弃**：结论基于本地 standalone + Edge/Chromium；若未来 Next/React 修复 ViewTransition 性能，可重新评估；当前不引入任何转场框架。
- active 截图为模拟，真实按下反馈需在浏览器手测。
- hover 截图用临时类展示；真实 hover 受 browse 鼠标状态影响，已通过 computed style 验证规则生效。
- 未实测 Safari / Firefox；CSS 仅用 `transform/opacity`、`@media (hover)`、`prefers-reduced-motion`，均为标准特性。
- 触屏未做真机点按；仅媒体查询与 375 模拟验证。

## 7. 边界声明

未 commit / push / 部署；未连生产、未改 Caddy/DNS；未新增运行时依赖；未改 `src/content/**`、`layout.tsx`、`globals.css`、游局、API/DB/认证；未重做 T-088 布局。
