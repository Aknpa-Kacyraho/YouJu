# T-088 个人站视觉系统与首页体验升级 · 审计与方案

> 日期：2026-11-29 · 范围：LOCAL ONLY，仅 `kacyraho.site`
> 所有权：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`
> 不发布、不 commit、不新增依赖、不改 content 事实内容

## 1. 只读审计结论

### 1.1 页面结构

| 页面 | 现状 | 问题 |
|---|---|---|
| 首页 | DeepSpace + Hero + 项目（2 featured）+ 游戏音乐入口 + 随记（空）+ Social | H1 是品牌名 “Kacyraho”，不是信息性标题；首屏不能迅速说明“这是怎样的个人站”；4 个 GitHub 项目在首页只以“还有 Ka小说家、CS2 插件等”一句带过 |
| Projects | PageIntro + 5 个同构 ProjectEntry 列表 | YouJu 与 4 个 GitHub 项目同权重；信息完整但呈普通列表，无作品集索引感 |
| Music | PageIntro + 平台行 + 文本行列表 | 无封面/视觉识别；入口弱；10 条同构文本行 |
| About | PageIntro + 3 段 prose + 4 个 section + Social | section 连续堆叠，节奏单一；收尾直接进入 Social |
| Games / Journal | 空态 | 内容为空，本轮不编造，保持空态 |
| Footer | brand + nav + meta 三列 | 与 header 重复的导航，视觉权重高；收尾感弱 |

### 1.2 组件与样式

- 组件：`Hero`、`HeroStars`、`OrbitVisual`、`DeepSpace`、`RevealRoot`、`ProjectEntry`、`JournalList`、`SocialLinks`、`PageIntro`、`HubNav`、`HubHeader`、`HubFooter`。
- 样式：单文件 `hub.css`，已有 `--hub-*` token、1120px 容器、680px 正文宽、900/640 断点、T-009 Deep Space、T-013 颜色隔离、T-022/T-057 触控与焦点。
- 字体：Avenir Next / Iowan Old Style / Noto 本机回退；标题 500；正文 15.2px。
- 色彩：`--hub-bg #0a0b12`、`--hub-accent #9184ff`、muted/faint 两级；无金色泄漏。
- 间距：section `30px + 64px`；页面留白 24/18；footer 三列。
- 图片：仅 YouJu 有 3 张真实截图（`/hub/youju/*.png`）；4 个 GitHub 项目无封面/截图；音乐 `cover: null`。
- 响应式：Hero 900px 单列、640px 导航换行、触控 44px、无横向溢出（既有验收）。

### 1.3 可复用与约束

- 可复用：现有 token、`.hub-text-link`、`.hub-status`、`.hub-section`、`RevealRoot`、`ProjectEntry` 数据模型。
- 约束：4 个 GitHub 项目无真实截图，不能用图片冒充；音乐无授权封面，只能 CSS 装饰占位；Games/Journal 为空，不能编造。
- 字体不引入外部依赖；动画优先 CSS；新增客户端组件只在必要时。

## 2. 统一视觉规则（本轮确立）

1. **编辑式层级**：每个页面最多一个 display（Hero / 页 h1）；区块统一 `eyebrow（10px 大写字距）→ 标题 → 内容`，不再新增无意义编号。
2. **作品集容器**：YouJu 用大卡（真实截图）；4 个 GitHub 项目用索引网格/索引行；音乐用“唱片索引”行 + CSS 封面占位；About 用两栏编辑式布局。
3. **卡片规则**：圆角 14px、1px 细线、半透明深色表面；hover `-4px` + 柔光；列表行不加圆角卡片。
4. **色彩**：只用现有 `--hub-*` 与 `.hub-home` 的 `--deep-*`；新增装饰色一律从 `--hub-accent` / `--hub-accent-soft` 派生透明度，不引入新 hex。
5. **触控/焦点**：沿用 `.hub-shell :focus-visible` 与 T-057 的 44px 命中区；新增交互元素必须继承。
6. **动效**：只用 transform/opacity；`prefers-reduced-motion` 下关闭位移/闪烁；无 JS 时内容可见。
7. **响应式**：新增网格在 900px 降为单列/双列，640px 单列；不产生横向滚动。

## 3. 文件清单与实施顺序

### 新增组件

- `src/components/hub/project-card.tsx`：4 个 GitHub 项目的索引卡片（标记 + 标题 + 作用 + 栈 + 详情/GitHub）。
- `src/components/hub/project-index.tsx`：首页 4 个项目紧凑索引行。
- `src/components/hub/music-row.tsx`：音乐行（CSS 封面占位 + 曲名外链 + artist/note）。

### 修改

| 文件 | 内容 |
|---|---|
| `src/components/hub/hero.tsx` | eyebrow + 信息性中文 H1 + tagline/note + 主 CTA + 关注方向条 |
| `src/components/hub/project-entry.tsx` | 可选真实截图（YouJu），两栏布局；不影响无截图项目 |
| `src/app/site/page.tsx` | 首页项目区：YouJu 大卡 + 4 个 GitHub 项目索引；移除模糊的“还有…”文案 |
| `src/app/site/projects/page.tsx` | “当前主项目” + “开源项目” 2×2 网格 + 统计 meta |
| `src/app/site/music/page.tsx` | 唱片索引列表 + 歌单入口 |
| `src/app/site/about/page.tsx` | 两栏编辑式布局 + `dl` 事实行 + Social 收尾 |
| `src/components/hub/hub-footer.tsx` | 仅视觉分组/收尾（结构保持）；或纯 CSS |
| `src/app/site/hub.css` | 新增 `.hub-hero-*`、`.hub-project-grid`、`.hub-project-card`、`.hub-project-index`、`.hub-music-*`、`.hub-about-*`、footer 收尾规则 |

### 不改

`src/content/**` 事实内容、`layout.tsx`、`globals.css`、游局、API/DB/认证、`site/error.tsx`、`not-found.tsx` 结构。

### 顺序

1. 审计与方案（本文件）
2. 基础规则 + Hero
3. Projects（YouJu 大卡 + 4 卡网格 + 首页索引）
4. Music（封面占位 + 唱片索引）
5. About + Footer
6. 375/768/1440、键盘、焦点、reduced motion、横向溢出
7. lint/typecheck/build + 截图 + 交付文档

## 4. 验收对照

- [ ] 4 个 GitHub 项目在 Projects 页明确展示（名称/作用/技术/入口），首页全部可见。
- [ ] YouJu 仍为主项目，带真实截图。
- [ ] 音乐曲名仍外链网易云；无播放器伪装；封面为 CSS 占位。
- [ ] About/Footer 收尾自然，不堆链接。
- [ ] 375/768/1440 无溢出；键盘焦点可见；reduced motion 生效。
- [ ] 无新增依赖；lint/typecheck/build 通过；截图与交付文档落盘。
