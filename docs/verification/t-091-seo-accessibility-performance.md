# T-091 个人站 SEO / 无障碍 / 性能专项

- 日期：2026-11-29
- 类型：本地专项（LOCAL ONLY，未部署、未 commit）
- 状态：**Phase A 已验收；Phase B 已验收；T-091 完成。**
- 总设计师独立验收：11 个公开页面 title/description/canonical/OG/Twitter 正确；`/hub/og.png` 200、1200×630；robots/sitemap/404 正常；status/version/license/tags 已拆分。P2：OG 图由 1091×573 放大到 1200×630，不阻塞。
- 关联：T-088（视觉系统）、T-089（微交互）、T-090（项目详情页）

## Phase A：SEO / 元数据 / 项目标签语义

### 1. 审计发现

| 项 | 现状 | 结论 |
|---|---|---|
| 每页 title / description | 6 个站点页 + 5 个详情页均通过 `sitePageMetadata` 生成 | 基本齐全 |
| canonical | 由 `sitePageMetadata` 生成绝对 URL；`journal/[slug]` 手写相对 canonical | 详情页需统一 |
| Open Graph | 有 `og:title/description/url/type/site_name`，**缺 `og:image`** | 需补 |
| Twitter Card | **完全缺失** | 需补 |
| sitemap | 6 个站点页 + 5 个详情页，无内部路径、无伪造 lastModified | 通过，不改 |
| robots | `public/site/robots.txt` 指向 `https://kacyraho.site/sitemap.xml` | 通过，不改 |
| 404 | 未知项目 / 未知路径均 404 | 通过，不改 |
| 项目标签 | `statusLabel` 混合了状态（In Development）、类型（Plugin）、版本（v1.9.6）、许可证（GPLv3） | 需拆分 |

### 2. 改了什么

| 文件 | 改动 |
|---|---|
| `src/lib/site-metadata.ts` | 导出 `SITE_OG_IMAGE = "/hub/og.png"`；每页 Open Graph 增加 1200×630 image；新增 `twitter.card = "summary_large_image"` 与 title/description/images |
| `src/app/site/layout.tsx` | 默认 metadata 增加 OG image / Twitter Card，作为未覆盖页面的兜底 |
| `src/app/site/journal/[slug]/page.tsx` | 改用 `sitePageMetadata`，canonical 由相对改为绝对，并继承 OG/Twitter |
| `public/hub/og.png` | 新增 1200×630 品牌分享图（本地 HTML/CSS 生成，深空底、K 标记、Kacyraho、Personal Digital Space、tagline、轨道） |
| `src/content/projects.ts` | 删除 `statusLabel`；新增 `version?` / `license?` / `tags?`；导出 `projectStatusLabels`（开发中 / 已完成 / 已归档）；按事实填 5 条项目 |
| `src/components/hub/project-card.tsx` | 状态显示中文；新增 `version/license/tags` 徽标行 |
| `src/components/hub/project-entry.tsx` | 同上（首页 YouJu 卡无徽标，因为无这些字段） |
| `src/app/site/projects/[slug]/page.tsx` | HERO meta 拆为 状态 / 版本 / 许可证 / 类型 / 标签 / 技术栈，只渲染有数据的字段 |
| `src/app/site/hub.css` | 新增 `.hub-project-badges` 细边小徽标 |

未改 `src/app/layout.tsx`、`globals.css`、游局、API/DB/认证、`host-routing.ts`；未新增依赖；未 commit。

### 3. OG 图说明

- 路径：`public/hub/og.png`（`/hub/*` 由 host routing 放行；未使用 `/site/*`）。
- 尺寸：1200×630；大小 292,265 字节（≤300KB）。
- 来源：本地 HTML/CSS，使用系统字体（Avenir Next / Segoe UI / Noto / Georgia）与现有色系；无外部图片、字体或素材。
- 生成方式：以 1200×630 设计稿按浏览器实际缩放渲染为 1091×573，再用本地 System.Drawing 高质量放大回 1200×630；社交平台按 600×315 显示，未见明显软化。
- 视觉：深空底 + 紫星云 + 星点、K 方标、KACYRAHO / Personal Digital Space、Kacyraho 大标题、tagline、中文说明、右侧轨道与 K 核心。

### 4. 元数据矩阵（11 个公开页面）

| 页面 | title | canonical | OG image | Twitter card |
|---|---|---|---|---|
| `/` | Kacyraho · Personal Digital Space | `https://kacyraho.site` | `/hub/og.png` | summary_large_image |
| `/projects` | Projects · Kacyraho | `.../projects` | 同 | 同 |
| `/games` | Games · Kacyraho | `.../games` | 同 | 同 |
| `/music` | Music · Kacyraho | `.../music` | 同 | 同 |
| `/journal` | 随记 · Kacyraho | `.../journal` | 同 | 同 |
| `/about` | About · Kacyraho | `.../about` | 同 | 同 |
| `/projects/youju` | YouJu · 游局 · Kacyraho | `.../projects/youju` | 同 | 同 |
| `/projects/comsol-mcp` | COMSOL MCP · Kacyraho | `.../projects/comsol-mcp` | 同 | 同 |
| `/projects/lightnovel` | Ka小说家 · Lightnovel · Kacyraho | `.../projects/lightnovel` | 同 | 同 |
| `/projects/cs2-weaponpaints` | CS2 Skins · Kacyraho | `.../projects/cs2-weaponpaints` | 同 | 同 |
| `/projects/cs2-rtd` | RollTheDice · CS2 · Kacyraho | `.../projects/cs2-rtd` | 同 | 同 |

- 全部页面含 `description`、`og:title`、`og:url`、`og:image = https://kacyraho.site/hub/og.png`、`twitter:card = summary_large_image`。
- `sitemap.xml` 含上述 11 条，无 `/site/*`、`/api/*` 或内部路径。

### 5. 项目标签语义

| 项目 | status | 版本 | 许可证 | 标签 |
|---|---|---|---|---|
| YouJu | 开发中 | — | — | — |
| COMSOL MCP | 开发中 | — | — | Open Source |
| Ka小说家 | 开发中 | v1.9.6 | AGPL-3.0 | — |
| CS2 Skins | 已完成 | — | — | Plugin |
| RollTheDice | 已完成 | — | GPLv3 | Plugin |

- 详情页 HERO 只显示有数据的字段；`status` 不再承担版本/许可证/插件类型。
- 卡片显示中文状态 + 小徽标；首页 YouJu 卡无徽标。
- 全仓无 `project.statusLabel` 引用（`projectStatusLabels` 是新的状态映射）。

### 6. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过（无输出） |
| `npm.cmd run typecheck` | 通过（无输出） |
| `npm.cmd run build` | 通过，`Compiled successfully`；5 个项目详情生成 |
| `npm.cmd run test` / `verify` | 未跑（按任务要求由总设计师统一执行） |

浏览器 / curl 实测：

- `/hub/og.png`：200，`image/png`，292,265 字节。
- `/robots.txt`：200，`Allow: /`，`Sitemap: https://kacyraho.site/sitemap.xml`。
- `/sitemap.xml`：200，11 条 URL（6 站点页 + 5 详情页），无内部路径。
- 11 个页面均含 title / description / canonical / og:title / og:url / og:image / twitter:card。
- `/projects/unknown-slug` 404；`/unknown-page` 404。
- 项目卡状态：YouJu/COMSOL/Ka 为“开发中”，CS2 Skins/RTD 为“已完成”；徽标分别为 Open Source、v1.9.6+AGPL-3.0、Plugin、GPLv3+Plugin。
- 详情页 meta：COMSOL 显示 状态/类型/标签/技术栈；Ka 显示 状态/版本/许可证/类型/技术栈；RTD 显示 状态/许可证/类型/标签/技术栈；YouJu 显示 状态/类型/技术栈。
- 无横向溢出：Projects 1440 `1425/1425`、768 `753/753`、375 `375/375`；Ka 详情 768 `753/753`；首页 375 `375/375`。
- 控制台 `errorsOnly` 为空。
- 未改 sitemap / robots / 404 行为。

### 7. Phase B：无障碍 / 性能审计与修复

#### 7.1 审计发现

| 项 | 发现 | 处理 |
|---|---|---|
| 结构 / landmark | `header` / `nav[主导航]` / `main#main` / `footer` / `nav[页脚导航]` 齐全；skip link `#main` 有效 | 通过 |
| 标题层级 | 首页 1 H1 + H2 + 项目 H3；项目页 1 H1 + H2 + 卡片 H3；详情页 1 H1 + 4 H2；音乐/About 1 H1 | 通过 |
| 重复链接名称 | 项目卡 4 个“详情”、4 个“GitHub”、`查看项目`/`在线体验` 脱离上下文不可理解 | **修复**：补 `aria-label` |
| Label in Name（2.5.3） | 4 处 aria-label 与可见文本不一致：项目条目“查看项目”写成“详情”、品牌缺全称、Social 缺 description、pager 多“项目：” | **修复**：accessible name 完整包含可见文本 |
| 外链说明 | `GitHub` / `在线体验` / 音乐 / Steam 未说明新窗口 | **修复**：`aria-label` 加“（在新窗口打开）” |
| 对比度 | `--hub-faint #82839a` 在首页星云最亮处约 4.38:1，低于 4.5 | **修复**：提升为 `#8d8ea6`，最亮处约 4.70:1 |
| 图片替代文本 | YouJu 截图有 alt；CSS 装饰均 `aria-hidden`；OG 图非页面内容 | 通过 |
| 表单 | 个人站无表单 / 无隐藏控件 | 通过 |
| reduced motion | 既有规则生效；新增 aria-label 不涉及动画 | 通过 |
| 触控 | 导航 44、pager 62、卡片/音乐链接 44 命中区；徽标非交互 | 通过 |

#### 7.2 修复内容

- `src/app/site/hub.css`：`--hub-faint` `#82839a → #8d8ea6`；其余颜色、字号、布局未动。
- `project-card.tsx`：`详情` → `aria-label="<项目名> 详情"`；`GitHub` → `aria-label="<项目名> GitHub（在新窗口打开）"`。
- `project-entry.tsx`：`查看项目` / `GitHub` / `在线体验` 同样补项目名与新窗口说明。
- `projects/[slug]/page.tsx`：GitHub / 在线体验补 aria-label；pager 补 `上一个 <项目名>` / `下一个 <项目名>`。
- `music-row.tsx`：曲名外链补 `"<曲名> - <艺人>（在新窗口打开）"`。
- `music/page.tsx` / `games/page.tsx`：歌单链接补 `"网易云音乐歌单（在新窗口打开）"`；Steam 补 `"Steam 主页（在新窗口打开）"`。
- **Label in Name（WCAG 2.5.3）**：
  - `project-entry.tsx` 的“查看项目”aria-label 改为 `"<项目名> 查看项目"`（原为“详情”，可见文本未包含）。
  - `hub-header.tsx` 的 K 标记加 `aria-hidden="true"`；品牌 aria-label 改为 `"KACYRAHO Personal Digital Space 首页"`。
  - `social-links.tsx` 的 aria-label 改为 `"<name> <description>（在新窗口打开）"`，包含可见 description。
  - 详情页 pager 改为 `"上一个 <项目名>"` / `"下一个 <项目名>"`，去掉“项目：”。
- 未改变任何可见文案、布局、字号或交互。

#### 7.3 对比度采样（计算值 + computed color）

实际 computed color：faint `rgb(141,142,166)`、muted `rgb(152,152,168)`、ink `#ececf1`、accent-soft `#b8a7e8`。

| 文字 | 背景 | 对比度 | 判定 |
|---|---|---|---|
| `--hub-faint` #8d8ea6 | 纯深空 #0a0b12 | 5.74:1 | 正常文本 ✅ |
| `--hub-faint` | 首页星云最亮（约 #1D1E38） | 4.70:1 | 正常文本 ✅ |
| `--hub-faint` | 卡片表面 #171824 | 5.46:1 | 徽标 / 状态 ✅ |
| `--hub-muted` #9898a8 | 纯深空 / 星云最亮 | 6.2 / 5.3:1 | 正文 / 摘要 ✅ |
| `--hub-ink` #ececf1 | 纯深空 | >12:1 | 标题 ✅ |
| `--hub-accent-soft` #b8a7e8 | 纯深空 | 7.0:1 | tagline（大字）✅ |
| `--hub-accent` #9184ff | 纯深空 | 6.5:1 | 焦点环（非文本）✅ |

覆盖：eyebrow、hero focus bar、`hub-now`、meta、badges、status、页脚、摘要、tagline。

#### 7.4 性能基线

构建（Next 16 standalone）：

- CSS：`hub.css` 31.8KB、`globals` 39.1KB（原始）；页面实际传输 encoded 约 6.3KB + 7.5KB。
- 首页 / 详情页引用 11 个 JS chunk，原始合计约 607KB；首页全部资源 encoded 合计约 483KB。
- 图片：YouJu 3 张 PNG 256–282KB；OG 图 292KB（不在页面加载路径）。
- 无外部字体、无第三方脚本、无外部图片。

运行时（本地 standalone，无网络限速）：

| 页面 / 视口 | LCP | CLS | DCL | load | 资源 encoded |
|---|---|---|---|---|---|
| 首页 1440 | 408ms | 0 | 144ms | 348ms | 483KB |
| 首页 375 | 164ms | 0 | 144ms | 210ms | 483KB |
| YouJu 详情 1440 | 288ms | 0 | 61ms | 153ms | 734KB（3 张截图） |

- 客户端导航为 RSC SPA：`window.__spaMarker` 保留、`performance.getEntriesByType('navigation').length` 仍为 1，无整页刷新。
- 图片 `loading="lazy"`，详情页首屏外图片滚动时加载；`sizes` 已设置。
- 未发现重复/无效 CSS 大块；客户端组件仅 `HubNav`（usePathname）与 `RevealRoot`（IntersectionObserver），均为功能必需。
- **结论：基线可接受，不做布局/图片/动画改动。** 图片 PNG 体积是最大单项，但 standalone 的 `next/image` 使用 `unoptimized`，换格式/压缩工具超出本轮边界；记录为后续可选优化。

#### 7.5 Phase B 验证

- `npx.cmd eslint src/app/site src/components/hub` 通过；`npm.cmd run typecheck` 通过；`npm.cmd run build` 通过。
- 键盘：项目页 14 个焦点、详情页 12 个焦点，全部 2px 紫 outline + 3px offset，顺序正确；链接 accessible name 抽查通过。
- Label in Name：4 处 normalize 后 visibleText 均被 aria-label 包含——brand `kacyraho personal digital space`、project-entry `查看项目`、social `github 代码与项目`、pager `上一个 youju · 游局` / `下一个 ka小说家 · lightnovel`。
- 375/768：Projects 375/375、753/753；详情页 375/375；Music 375/375；About 375/375。
- reduced motion：Hero / 星云 `animation: none`、4 个 reveal `shown`、箭头 `transition 0.01ms`。
- 控制台无 error。

**总设计师独立验收（2026-11-29）：**

- 全量 `npm.cmd run verify`：**61 文件 / 332 项通过，退出码 0**；build 通过。
- 4 处 Label in Name 修复后，brand / project-entry“查看项目” / social / pager 的 aria-label 均包含可见文本。
- 对比度：ui 采样 `--hub-faint` 最差 4.70:1 通过；独立 WCAG 复算在 `#1D1E38` 上约 5.06:1，纯深空约 6.13:1。
- 1440/768/375 无溢出；焦点 2px 紫 + 3px offset；reduced-motion 正常；控制台无 error。
- 性能基线可接受，未做布局/图片/动画改动；P2 OG 图放大保留。

#### 7.6 Phase B 截图

- `t-091-a11y-projects-focus-1440.png`（项目卡“详情”焦点 + 徽标）
- `t-091-a11y-detail-pager-focus-1440.png`（pager 焦点）
- `t-091-a11y-music-375.png`（音乐页 faint / 曲名链接）
- `t-091-a11y-home-375.png`（首页 eyebrow / focus bar 对比度）

### 8. 未验证 / 风险

- 未在真实 `kacyraho.site` 或社交平台抓取器（Twitter/Facebook/微信）验证 OG 预览；仅验证 HTML 标签与图片可访问。
- OG 图为 1091×573 渲染后放大到 1200×630；社交平台按 600×315 展示，未见明显软化，但不是原生 1200 渲染。
- `journal/[slug]` 当前无文章，未实际渲染；metadata 函数已统一。
- sitemap 未加 `lastModified`，避免伪造日期；如需真实修改时间，应由构建或内容源提供。
- 未跑 `test` / `verify`，由总设计师统一执行。
- 未改 `host-routing.ts`；`/hub/og.png` 依赖既有 `/hub/*` 放行规则。
- Phase B 未跑 axe / Lighthouse / WAVE，也未做 NVDA / VoiceOver 真机读屏；对比度为计算值与 computed color 采样，未做渐变背景逐像素取色。
- 性能为本地 standalone 无网络限速；生产 4G/弱网、真实 CDN/反代下的 LCP/CLS 未测。
- YouJu 详情 3 张 PNG 共约 800KB，是最大单项负载；因 `next/image` 在 standalone 下使用 `unoptimized`，本轮未换格式/压缩工具，仅记录。

### 9. 截图

均位于 `docs/verification/`：

- `t-091-og.png`（OG 图本身，1200×630）
- `t-091-projects-1440.png`（项目页首屏，状态中文）
- `t-091-projects-cards-1440.png`（4 张开源项目卡 + 徽标）
- `t-091-comsol-1440.png`、`t-091-comsol-375.png`（详情页 meta 桌面/移动）
- `t-091-lightnovel-1440.png`（版本 / 许可证 meta）
- `t-091-a11y-projects-focus-1440.png`、`t-091-a11y-detail-pager-focus-1440.png`、`t-091-a11y-music-375.png`、`t-091-a11y-home-375.png`（Phase B 焦点 / 对比度）

### 10. 边界声明

未 commit / push / 部署；未连生产、未改 Caddy/DNS/Git；未新增运行时依赖；未改 `src/app/layout.tsx`、`globals.css`、游局、API/DB/认证、`host-routing.ts`；未新增页面、未改 T-088/T-089/T-090 已验收布局；未改 content 事实。
