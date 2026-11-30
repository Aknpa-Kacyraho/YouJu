# T-092 个人站星庭视觉升级 — Hero 集成

- 日期：2026-11-29
- 类型：本地视觉/交互升级（LOCAL ONLY，未部署、未 commit）
- 结论：**完成并通过总设计师验收**。主页 Hero 接入星庭环境图、角色 M、星花轨道与 caption；section kicker 与导航当前态换成星花；移动端改为文字/CTA 下方独立角色；环境图边缘已用横向越界 + 上下底色渐变收口；性能与可访问性未回退。
- 关联：`docs/decisions/personal-site-celestial-garden.md`、T-088 / T-089 / T-090 / T-091

## 1. 改了什么

| 文件 | 改动 |
|---|---|
| `src/components/hub/hero.tsx` | 增加全 Hero 环境图层；`OrbitVisual` 替换为 `HeroStage`；H1/tagline/说明/CTA/关注条文案与布局不变 |
| `src/components/hub/hero-stage.tsx` | 新增：角色 M、星花轨道（4 节点）、caption `M · 星庭守望者` |
| `src/components/hub/star-flower.tsx` | 新增：四角星花 SVG（currentColor，装饰 `aria-hidden`） |
| `src/app/site/hub.css` | 新增 `.hub-hero-scene` / `.hub-hero-character` / `.hub-hero-orbit` / `.hub-hero-caption`；kicker 与 nav 当前态星花；900/640 适配；reduced-motion |

未改 `layout.tsx`、`globals.css`、游局、API/DB/认证、content 事实、metadata/OG、T-090 详情页、T-091 元数据；未新增依赖；未 commit。
`src/components/hub/orbit-visual.tsx` 保留但不再被 Hero 引用，便于回退。

## 2. 资产

| 资产 | 尺寸 | 字节 | 用法 |
|---|---|---|---|
| `public/hub/art/m-archivist.webp` | 832×1216 | 96,874 | 角色 M，透明 WebP；`priority` + `unoptimized` 保留 alpha |
| `public/hub/art/garden-night.webp` | 1600×900 | 30,054 | Hero 环境层；`loading="lazy"` + `unoptimized` |
| 内联 `StarFlower` SVG | 8–16px | 0 请求 | 轨道节点、kicker、nav 当前态 |

新增图片合计约 **127KB**（≤200KB 目标）。

## 3. 布局与视觉

### 桌面 ≥900px

- 环境图作为整个 Hero 的绝对背景层（`inset: 0`），左侧 38% 压暗到 `#070a12`，52% 半透明过渡，78% + 右侧显示星海；文字区保持深色。
- 角色 360×526，右栏居中，透明叠加在深空上；`priority`，底部 93% 起轻微渐隐；下方 caption `M · 星庭守望者`（11px faint）。
- 星花轨道：椭圆双环 + 4 个星花节点，整体 36s 缓慢旋转；`--hub-orbit-node--b` 6.5s 呼吸。
- H1 / tagline / 说明 / CTA / 关注条位置与字号不变。

### 768px

- 单列：文字区在上，角色 300×438 在下，caption 跟随；环境图透明度 0.55、垂直渐变压暗文字区。

### 375px

- 单列：H1 / CTA 完整深色对比区在上，角色 270×395 在下方；星轨缩小、第 4 个节点隐藏；环境图透明度 0.45；无横向溢出。
- 项目卡结构、高度与 T-088 一致；角色不挤压项目入口。

### 主题适配

- `.hub-section-kicker::before` 增加 8px 星花（首页 4 个 section、项目页、详情页、About 共用）。
- `.hub-nav a[aria-current="page"]::after` 从圆点改为 8px 星花 + 柔光，位置不变。
- 项目卡不新增粒子/旋转，hover 仍为 T-088 的边框/上浮。

## 4. 可访问性

- 角色图 alt：`M，星庭守望者，原创角色插画`。
- 环境图 `alt=""` + 容器 `aria-hidden`；星轨与星花 `aria-hidden`；caption 可读。
- 每页仍 1 个 H1，区块 H2；H1 文案 `Kacyra / Garden M` 不变。
- 焦点仍由 `.hub-shell :focus-visible`（2px 紫 + 3px offset）负责；导航/Kicker 的星花为 `currentColor` / mask，不改变文本对比。
- `prefers-reduced-motion`：轨道旋转、节点呼吸关闭；星轨/星花/角色静态保留；reveal 仍直接显示。

## 5. 性能（本地 standalone）

| 页面 / 视口 | LCP | LCP 元素 | CLS | DCL | load | 资源 encoded |
|---|---|---|---|---|---|---|
| 首页 1440 | 356ms | 环境图（30KB） | 0 | 149ms | 161ms | 630KB |
| 首页 375 | 156ms | 环境图（30KB） | 0 | 57ms | 121ms | 197KB |

- 对比 T-091 基线：1440 `408ms → 356ms`，375 `164ms → 156ms`，CLS 仍为 0。
- LCP 元素是环境图，但仅 30KB，不构成“大资源”；角色图 97KB 由 `priority` 预加载。
- 图片合计 127KB；无外部字体/脚本；无 Canvas/WebGL/动画库。

## 6. 验证

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过 |
| `npm.cmd run typecheck` | 通过 |
| `npm.cmd run build` | 通过，`Compiled successfully` |
| `npm.cmd run test` / `verify` | 总设计师全量 `npm.cmd run verify`：**61 文件 / 332 项通过，退出码 0**；build 通过 |

浏览器实测：

- 1440/768/375 无横向溢出：`1425/1425`、`753/753`、`375/375`。
- H1 / CTA 不被角色或环境图遮挡；375 下 H1 颜色 `rgb(236,236,241)`，CTA 46px 高。
- 控制台 `errorsOnly` 为空（首页 ↔ 项目页）。
- 键盘：CTA 聚焦 2px 紫 + 3px offset；nav 当前态星花 mask 生效。
- reduced-motion 375：`hub-hero-orbit` / 呼吸节点 `animation: none`，hero `animation: none`，4 个 reveal 全部 `shown`，无溢出。
- 图片加载：角色 `naturalWidth 832`、环境 `naturalWidth 1600`；`loading="lazy"` 环境图在首屏仍正常加载。

## 7. 边缘收口（验收反馈）

- 反馈：`garden-night.webp` 作为 Hero 环境层时，右边缘有约 4–8 RGB 的轻微接缝。
- 处理：
  1. `.hub-hero-scene` 改为横向 `width: 100vw` + `left: 50%` + `translateX(-50%)`，左右边缘移到视口外，由 `.hub-shell` 的 `overflow: clip` 裁切；文字区仍由 `::after` 左侧 44% 压暗。
  2. `::after` 增加顶层 `linear-gradient(180deg, #0a0b12 0%, transparent 10%, transparent 90%, #0a0b12 100%)`，把上下边缘压到页面底色，避免水平线。
  3. 移动端使用同样的 100vw 越界 + 上下 6% 底色渐变，主渐变仍为垂直方向。
- 结果：1440/768/375 重新截图后，右侧与上下矩形边界不再可见；H1/CTA 对比、角色尺寸、布局、文案、元数据均未变。
- 未引入 Canvas/WebGL/新依赖；若个别浏览器仍有 <2 RGB 级差，记录为可接受 P2。

## 8. 风险

- 角色为透明 WebP，`unoptimized` 是 standalone 下保留 alpha 的必要条件；若换正式图片优化器可再评估。
- 星花使用 CSS `mask` + `currentColor`，支持现代 Chromium/Safari/Firefox；未实测旧浏览器。
- 未在 Safari / Firefox 实测；未在真实生产 Caddy 环境验证。
- 总设计师全量 `npm.cmd run verify`：61 文件 / 332 项通过，退出码 0；build 通过。
- `orbit-visual.tsx` 保留未删，避免影响历史回退；Hero 已不再引用。

## 9. 截图

均位于 `docs/verification/`（边缘收口后重拍）：

- `t-092-home-1440.png`、`t-092-home-768.png`、`t-092-home-375.png`
- `t-092-hero-1440.png`、`t-092-hero-375.png`（Hero 局部）
- `t-092-reduced-motion-375.png`
- `t-092-focus-1440.png`（CTA 焦点 + nav 星花）

## 10. 边界声明

未部署、未 commit / push；未改 Caddy/DNS、游局、API/DB/认证、`layout.tsx`、`globals.css`、content 事实、metadata/OG；未新增依赖、未使用 Canvas/WebGL/动画库；未重做 T-088/T-089/T-090 已验收布局。
