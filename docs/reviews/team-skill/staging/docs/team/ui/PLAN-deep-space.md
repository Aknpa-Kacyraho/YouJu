# T-009 首页 Deep Space 实施计划

> 日期：2026-11-26 · 范围：仅 `kacyraho.site` 首页 · 依据：`docs/decisions/p4-hub-deep-space-home.md`（新规范优先）、`p4-hub-visual-language.md`（未覆盖条款继续有效）、`docs/design/DESIGN-SYSTEM.md`
> 状态：计划（写完先评审自己的边界，再动代码）

## 1. 现状分析

### 1.1 结构与样式

- 首页 `src/app/site/page.tsx`：根节点 `.hub-page`，依次是 `Hero`（`.hub-hero`，两栏：文案 + 轨道）、4 个 `.hub-section`（项目 / 游戏与音乐 / 随记 / 其他入口）。**没有独立 Music 区块**，只有两行文字入口。
- `.hub-page` 也被全部子页面使用（`projects/games/music/journal/about/not-found`），因此首页专属样式不能直接写 `.hub-page`，必须新增 `.hub-home` 作用域类。
- `.hub-shell`（layout）负责底色 `--hub-bg: #0a0b12`、字体、`overflow: clip`；`.hub-backdrop` 是一层 fixed 的紫色径向光晕。
- `hub.css` 已有一整套 token（`--hub-*`），但首页需要的 `--deep-*`（深蓝黑 / 星云紫 / 蓝紫 / 淡紫白 / 细线）尚未定义。
- `.hub-project-entry` 被首页和 `site/projects` 共用；`JournalList` 只在首页使用；`Hero` / `HeroStars` / `OrbitVisual` 只在首页使用。

### 1.2 现有动画

- 全站**没有**任何背景动画；`hub.css` 只有 160ms 的颜色 transition，以及 967 行的 `prefers-reduced-motion` 降级（把 nav / entry / text-link 的 transition 关掉）。
- `HeroStars` 是 7 个 `top/left` 百分比定位的静态 2px/3px 星点，无动画。
- `OrbitVisual` 是两层静态圆环 + 中心 K + 4 个文字节点，无动画、无辉光。
- 640px 断点直接 `.hub-hero-visual, .hub-hero-stars { display: none; }`，移动端完全没有星空。

### 1.3 可复用点

- `.hub-home` 可直接复用 `.hub-page` 的 grid 布局；新增类只做定位与 token 作用域。
- `Hero` 的 `.hub-hero-copy` 子元素已有稳定类名（title / tagline / note / actions / now），纯 CSS 阶梯动画即可，不必改组件结构。
- `.hub-orbit` / `.hub-orbit-ring` / `.hub-orbit-core` 已是绝对定位环形结构，可用伪元素加辉光与卫星，不必改 DOM。
- `.hub-project-entry` 本身就是「一个真实对象」的容器，符合旧规范允许的「项目主卡」，可在首页单独升级为半透明表面，子页面保持原样。
- `RevealRoot` 用 `[data-reveal]` 属性选择器驱动，page.tsx 只需加属性，不改 section 结构。

## 2. 视觉与动画方案（对应新规范第 4–6 节）

| 层 | 实现 | 关键约束 |
|---|---|---|
| L0 底色 + 星云 | `.hub-deep-space` > `.hub-deep-nebula`，多层 `radial-gradient` + 96s `alternate` 漂移 | 用 `--deep-bg #070a12` / `--deep-nebula #9184ff` / `--deep-blue #6f7cff`；alpha ≤16%，不遮文字 |
| L1 远星 | `.hub-deep-field--far` 重复 `radial-gradient` 星点，背景 tile 420px，180s 平移 | 位移 = tile 尺寸，循环无缝；移动端 tile 调大 = 粒子更稀 |
| L2 中星 | `.hub-deep-field--mid`，260px tile，96s 反向平移 | 与 L1 不同速度、不同透明度 |
| L3 近星 | `.hub-deep-near` 6 颗 2px 亮星，7s 闪烁错相 + hero 内 `HeroStars` 7 颗（2 颗带十字光） | 低对比；移动端各减半，但不 `display:none` 整层 |
| L4 流星 | `.hub-deep-meteors` 3 条，13/17/19s，delay 2/7.5/12.5s，keyframe 只在末 16% 可见 | 偶发不连雨；移动端只留 1 条；reduced motion 隐藏 |
| L5 内容 | `Reveal` 客户端岛 + `[data-reveal]` | 无 JS 默认可见；只播一次；首屏内元素直接显示不闪 |

其它：

- Hero 入场：title → tagline → note → actions → now，820ms、80/210/330/450/560ms 阶梯，`both` 只播一次。
- 轨道：外环 120s、内环 84s 反向旋转（环上 5px 卫星点让旋转可感知），K 核心加径向底色 + 边缘辉光，不做写实星球。
- 条目 hover（仅 `.hub-home`）：项目卡 `-4px` + 紫边 + 柔光；列表行 `-3px` + 边线转紫；不做 3D/缩放/持续闪烁。
- 背景层 `pointer-events: none`；`.hub-shell` 的 `overflow: clip` 兜住 100vw 背景，不产生横向滚动。

## 3. 拟修改文件清单

| 文件 | 动作 |
|---|---|
| `src/app/site/page.tsx` | 根类 `hub-page hub-home`；插入 `<DeepSpace />`、`<RevealRoot />`；4 个 section 加 `data-reveal` |
| `src/components/hub/deep-space.tsx` | 新增（Server Component，纯静态背景 DOM） |
| `src/components/hub/reveal.tsx` | 新增（`"use client"`，IntersectionObserver，不 setState） |
| `src/components/hub/hero-stars.tsx` | 7 颗星点加亮星标记与错相延迟（纯静态数据） |
| `src/app/site/hub.css` | 追加 Deep Space 首页段；修正 640px 隐藏规则；新增 reduced motion 覆盖 |
| `src/components/hub/hero.tsx` | 不改结构（CSS 已覆盖入场） |
| `src/components/hub/orbit-visual.tsx` | 不改 DOM（伪元素实现辉光/卫星） |
| `src/components/hub/project-entry.tsx` / `journal-list.tsx` | 不改（hover 用 `.hub-home` 限定，无需新类名） |

不改：子页面、`src/app/page.tsx`、`src/content/**`、`layout.tsx`、`src/app/globals.css`、API/DB/认证/部署。不新增依赖。

## 4. 实施顺序

1. `deep-space.tsx` + `.hub-home` token / 背景层 CSS
2. `hero-stars.tsx` 升级 + Hero CSS 入场 + 轨道辉光
3. `reveal.tsx` + page.tsx `data-reveal`
4. 条目 hover 与表面规则（`.hub-home` 限定）
5. 640px 移动端简化 + reduced motion 收口
6. `lint` → `typecheck` → 定向/全量 `test`（拿 `docs/team/locks/test.lock`）→ `build`

## 5. 边界决策（需在交付中说明）

1. **导航当前项星光标记**（新规范第 6 节）需要 `hub-header.tsx` 输出 `aria-current`，但该文件不在本次允许范围。本次不做，交付中标注为范围外未实现。
2. **`.hub-shell` 背景不动**：首页星云只挂在 `.hub-home` 的绝对定位层（`z-index: -1` + `isolation: isolate`），footer 与子页面保持 `--hub-bg`。
3. **`.hub-project-entry` 子页面不变**：所有 hover / 表面规则加 `.hub-home` 前缀。
4. **移动端轨道**：新规范覆盖了旧 8.2 的「移动端隐藏轨道与星点」，因此保留轨道但缩小到 180px、隐藏节点文字；星点保留 3 颗而非整层隐藏。
5. **DESIGN-SYSTEM 2.1「主点缀不用于大面积背景渐变」**：按 3.1 的产品差异条款执行（个人站首页明确允许深空星云），星云 alpha 控制在 16% 以下，不改变 token 语义。
6. **不新增内容**：不补 Music 区块、不改文案、不造假数据。

## 6. 风险

- 大面积渐变 + 多层动画在低端移动设备可能有合成开销；已限定只用 `transform` / `opacity`，移动端减少层数与粒子。
- `100vw` 背景在带滚动条的桌面浏览器会超出约 15px，由 `.hub-shell` 的 `overflow: clip` 裁掉，不产生横向滚动；需在 375px / 1440px 实测确认。
- 无头环境无法做真实视觉截图时，只能交付 CSS 逻辑与尺寸/对比度计算，视觉终验由总设计师用 `build` + `start` 完成。
