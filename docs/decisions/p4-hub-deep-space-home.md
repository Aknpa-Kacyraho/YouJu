# P4-HUB 首页 Deep Space 视觉升级

> 日期：2026-11-26
> 状态：**v1 已验收并冻结（2026-11-26）**；范围仅限 `kacyraho.site` 首页；后续只修 bug，不做风格微调。
> 关系：本文件是 `p4-hub-visual-language.md` 的定向增补。**冲突处以本文件为准；未涉及条款继续有效。子页面仍遵循旧规范。**

## 1. 为什么改

旧规范把星系当作“隐喻”：首页最多 7 个固定星点，禁止星云渐变、动画星点和卡片上浮。新方向是让首页成为一个**真正处于深空中的个人空间**：有远近层次、星云流动、星体、微弱光照变化；但保持简洁、克制，不做科幻 HUD。

原则：**动态丰富，但不杂乱；有空间感，但不影响阅读。**

## 2. 范围

**改**：

- `src/app/site/page.tsx`（首页）
- `src/components/hub/hero.tsx`
- `src/components/hub/hero-stars.tsx`
- `src/components/hub/orbit-visual.tsx`
- `src/components/hub/project-entry.tsx`（仅视觉类名）
- `src/components/hub/journal-list.tsx`（仅视觉类名）
- `src/app/site/hub.css`（首页相关选择器）
- 新增 `src/components/hub/deep-space.tsx`、`src/components/hub/reveal.tsx`（如需要）

**不改**：

- 子页面（Projects / Games / Music / Journal / About 独立页）
- 游局首页 `src/app/page.tsx`
- `src/app/site/layout.tsx` 的 Header / Footer 结构
- `src/content/**` 的文案与数据
- API、数据库、认证、部署配置
- 不新增依赖

## 3. 覆盖的旧条款

| 旧规范 | 首页 v2 处理 |
|---|---|
| 4.2 “Hero 附近最多 7 个固定星点；不铺满整页背景” | 允许首页首屏 + 首页背景分层星空；子页面仍不铺 |
| 4.2 “禁止星云渐变” | 允许低饱和蓝紫星云；禁止高饱和荧光、HUD、写实星球 |
| 4.2 “禁止用随机/动画星点制造科技感” | 允许缓慢漂移/闪烁，但低对比、不同速度、不干扰阅读 |
| 4.3 “卡片 hover 只改边框/文字颜色，不做上浮” | 首页可交互条目允许 3–5px 上浮 + 柔和辉光；子页面不变 |
| 8.2 “移动端隐藏 Hero 轨道与星点” | 首页移动端保留简化星云和星点，减少数量；子页面不变 |

保留：字体、字号、间距、文案规范、内容真实性、Social 规则、对比度、44px 触控、375px 无溢出、`prefers-reduced-motion`。

## 4. 视觉 tokens

新增首页专用变量，不替换全站 token：

```text
--deep-bg:        #070a12   （深蓝黑，不用纯黑）
--deep-bg-2:      #0b1020   （午夜蓝）
--deep-nebula:    #9184ff   （星云紫）
--deep-blue:      #6f7cff   （蓝紫）
--deep-haze:      #cfc8ff   （淡紫白）
--deep-line:      rgb(207 200 255 / 12%)
```

- 星云低饱和、低亮度；文字后方对比度不下降。
- 星体/轨道沿用 K 符号，增加边缘辉光；不做写实行星。
- 条目表面半透明深色，细紫边；hover 3–5px 上浮 + 柔光。
- 不接受大面积蓝紫粉渐变、霓虹描边、玻璃拟态。

## 5. 分层与动效

| 层 | 内容 | 速度 | 实现 |
|---|---|---|---|
| L0 | 深空底色 + 星云 | 极慢（60–120s） | CSS 渐变 + transform |
| L1 | 远景星点 | 极慢 | CSS 多背景/伪元素 |
| L2 | 中景星点 | 慢 | CSS，不同 duration |
| L3 | 近景亮星 | 缓慢闪烁 | CSS opacity |
| L4 | 流星 | 偶发 8–20s | CSS animation，延迟错开 |
| L5 | 内容 | 用户驱动 | reveal |

硬性约束：

- 不用高频 `setState`；不每帧更新 React。
- 优先纯 CSS；Canvas 仅在 CSS 无法达到且说明必要性后使用。
- 移动端减少粒子数和模糊层。
- `prefers-reduced-motion` 关闭漂移/闪烁/流星/位移动画，保留静态星云。
- 背景层 `pointer-events: none`；不出现横向滚动。

## 6. 交互

- Hero 标题、副标题、说明、按钮依次淡入；只播一次，不循环。
- 区块进入视口轻微淡入 + ≤8px 位移；只播一次，已显示不重复。
- 条目 hover 3–5px 上浮 + 柔光；不做 3D 翻转、剧烈缩放、持续闪烁。
- 导航当前项用微弱星光标记（首页内锚点或路由状态）。
- 不自动播放音乐；不新增音频。

## 7. 验收

- 1440px 与 375px：无横向溢出，首屏可读。
- 控制台无错误。
- `prefers-reduced-motion` 下无漂移/闪烁/流星。
- 正文对比度 ≥ 4.5:1，次要文字 ≥ 3:1。
- 键盘可操作；触控目标 ≥ 44px。
- `lint` / `typecheck` / `test` / `build` 通过。
- 不新增依赖；不 commit / push / 部署；不碰 API / DB / 认证。

## 8. 实施顺序

1. 现状分析与拟修改文件清单（写入 `docs/team/ui/PLAN-deep-space.md`）
2. 背景层与 CSS tokens
3. Hero 入场与星体
4. 条目 hover 与 reveal
5. 移动端与 reduced motion
6. 验证与交付报告
