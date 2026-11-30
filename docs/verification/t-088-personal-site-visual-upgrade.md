# T-088 个人站视觉系统与首页体验升级

- 日期：2026-11-29
- 类型：本地 UI 升级（LOCAL ONLY，未部署、未 commit）
- 结论：**完成并通过总设计师验收**。首页改为信息优先的作品集式开场；4 个 GitHub 项目在首页与 Projects 页都有明确展示；音乐改为 CSS 封面占位的唱片索引，保留曲名外链；About/Footer 改为编辑式两栏与安静收尾；375/768/1440 无横向溢出；键盘焦点与 reduced motion 通过。
- 关联：T-081（内容）、T-009（首页 Deep Space）、T-013（颜色隔离）、T-022/T-057（触控与焦点）、T-046（视觉冲突审计）

## 1. 改了什么

### 新增组件

| 文件 | 作用 |
|---|---|
| `src/components/hub/project-card.tsx` | 4 个 GitHub 项目的索引卡片：名称、状态、作用、技术栈、详情/GitHub |
| `src/components/hub/project-index.tsx` | 首页 4 个 GitHub 项目的紧凑索引行 |
| `src/components/hub/music-row.tsx` | 音乐唱片索引行：CSS 封面占位 + 曲名外链 + artist/note |

### 修改

| 文件 | 内容 |
|---|---|
| `src/components/hub/hero.tsx` | 加 eyebrow、恢复信息性中文 H1、主 CTA + 关于入口、关注方向条 |
| `src/components/hub/project-entry.tsx` | 可选真实截图（`withCover`），正文/封面两栏；无截图项目保持原样 |
| `src/components/hub/hub-footer.tsx` | 增加 identity 分组，配合 CSS 收尾 |
| `src/app/site/page.tsx` | 首页项目区：YouJu 大卡（真实截图）+ 4 个 GitHub 项目索引 + 查看全部 |
| `src/app/site/projects/page.tsx` | 统计 meta + “当前主项目” + “开源项目” 2×2 网格 |
| `src/app/site/music/page.tsx` | 唱片索引列表（2 列 / 移动单列）+ 保留歌单入口 |
| `src/app/site/about/page.tsx` | 两栏编辑式布局 + `dl` 事实行 + Social 收尾 |
| `src/app/site/hub.css` | 新增 Hero/项目卡/索引/音乐/About/Footer 规则与 900/640 响应式、reduced motion |

### 未改

`src/content/**` 的事实内容（项目名称、摘要、技术栈、音乐曲目、About 文案全部复用现值）、`src/app/layout.tsx`、`globals.css`、`site/layout.tsx` 结构、Header 结构、`site/error.tsx`、`site/not-found.tsx`、游局、API/DB/认证。未新增依赖。

## 2. 为什么这么做

1. **首页从“品牌名”改成“信息标题”**：原 H1 是 `Kacyraho`，访客无法立刻知道网站内容。现为 `Kacyra Garden M`（`docs/decisions/p4-hub-visual-language.md` 6.2；2026-11-29 用户最终选择，两行排版 Kacyra / Garden M。原句“写代码，做游戏，也听音乐。”尴尬、第二版“做点有用的，也做点好玩的。”AI 味重，均已弃用），品牌名保留在 eyebrow 与 header；首屏增加一句真实定位与 4 个关注方向（Web 全栈 / 本地工具 / CS2 插件 / Android），全部来自现有 About 与项目内容。
2. **4 个 GitHub 项目分层展示**：YouJu 是当前主项目，用带真实截图的大卡；其余 4 个用索引行（首页）和 2×2 卡片（Projects 页），每项都有名称、作用、技术栈、详情/GitHub 入口，不再是同权重的普通列表。
3. **音乐不伪装播放器**：保留“点开曲名去网易云”的方式；没有官方封面，用 CSS 唱片纹样占位（同心圆 + 中心点，4 种现有色系循环），不抓取/热链第三方封面或音频。
4. **About 收尾自然**：正文和“现在/常用/兴趣”改成两栏 + 事实行，减少连续 section 堆叠；Footer 改为 identity / nav / meta 三组，弱化重复导航的视觉权重。
5. **保持既有约束**：所有新样式限定在 `hub-shell` 内；焦点仍由 `.hub-shell :focus-visible` 单一来源负责；触控命中区沿用 T-057 的伪元素方案；动画只用 transform/opacity，`prefers-reduced-motion` 下关闭。

## 3. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过（无输出） |
| `npm.cmd run typecheck` | 通过（无输出） |
| `npm.cmd run build` | 通过，`Compiled successfully`；`/site` 静态预渲染，`/site/projects/[slug]` 5 个项目全部生成 |
| `npm.cmd run test` / `verify` | 总设计师已跑全量 `npm.cmd run verify`：**61 个文件 / 332 项通过，退出码 0**；build 通过 |

### 浏览器实测（本地 standalone，`site.localhost:3000`）

- 视口：1440×900、768×1024、375×812。
- 横向溢出：首页 1425/1425、753/753、375/375；Projects 1425/1425、753/753、375/375；Music 1425/1425、753/753、375/375；About 1425/1425、753/753、375/375。
- 首页 4 个 reveal 区段在滚动后全部 `shown`；375 reduced-motion 下加载即全部 `shown`、opacity 1。
- Projects：4 张卡片等高 232px、每卡 3 个链接（标题/详情/GitHub）；`aria-current` 为 Projects。
- 音乐：10 行；1440 两列各 512px；375/768 单列。
- 键盘：Projects 页连续 Tab 26 个可聚焦元素，全部 `:focus-visible`、2px 紫色 outline、3px offset；无 `outline: none`。
- 控制台：Projects 页刷新后 `errorsOnly` 为空。
- reduced motion（首页 375）：hero/星云/星场/流星 `animation: none`，流星容器 `display: none`，reveal 直接显示。

### 总设计师独立验收（2026-11-29）

- 使用 Playwright **干净上下文**，1440 / 768 / 375 三档。
- 首页 4 个 `.hub-project-index-row`、Projects 4 个 `.hub-project-card`（每卡 3 个链接）、Music 10 个 `.hub-music-row` 均存在；音乐外链全部指向 `music.163.com`。
- 四页无横向溢出：1440 `1425/1440`、768 `753/768`、375 `360/375`。
- 首页滚动后 4 个 `[data-reveal]` 全部 `shown`；reduced-motion 375 全部 `shown`，hero animation 为 `none`。
- 控制台无 error。

## 4. 截图

均位于 `docs/verification/`（干净上下文重拍；375 另有滚动后完整页）：

- 首页：`t-088-home-1440.png`、`t-088-home-768.png`、`t-088-home-375.png`、`t-088-home-375-scrolled.png`（滚动后完整页）、`t-088-home-375-reduced.png`
- Projects：`t-088-projects-1440.png`、`t-088-projects-768.png`、`t-088-projects-375.png`
- Music：`t-088-music-1440.png`、`t-088-music-768.png`、`t-088-music-375.png`
- About：`t-088-about-1440.png`、`t-088-about-768.png`、`t-088-about-375.png`

## 5. 未验证 / 风险

- 未在真实 `kacyraho.site` 线上或 Caddy 环境验证；仅本地 standalone。
- 客户端软导航（首页 → 项目 → 音乐）未逐链接点击验证；SSR 与静态生成正常。
- 音乐封面为 CSS 装饰，不代表官方封面；未来有真实授权封面时可在 `MusicRow` 中替换为图片。
- Games / Journal 仍为空态，未编造内容；首页“随记”仍显示“还没有写。”
- YouJu 详情页截图沿用原有 3 张；4 个 GitHub 项目没有截图，未添加任何占位截图冒充界面。
- 项目卡片摘要使用 4 行 clamp；极长摘要会被截断（当前数据均能容纳主要信息）。
- 本地启动 standalone 仅用于截图；`instrumentation` 的 SETTLING 恢复逻辑未触发数据变更（无 SETTLING 记录）。
- **P2（不阻塞）**：新增 CSS 的 accent 仍使用字面 `rgb(145 132 255 / …)`，与既有 `hub.css` 保持一致；后续清理时可收敛为语义 token。

## 6. 边界声明

未 commit / push / 部署；未连生产、未改 Caddy/DNS；未新增运行时依赖；未改游局、共享 `globals.css`/`layout.tsx`、API/DB/认证；未改 `src/content/**` 事实内容。
