# ui 长期记忆

> 只写长期有效的事实、决策、坑；过程流水写 `STATUS.md`。
> 最后更新：2026-11-29（M2 媒体库）

## 角色与范围

- `team/ui` = 个人站 UI（`kacyraho.site`）：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`。
- 游局 UI（`src/app/page.tsx`、enter/rooms/games/register/admin、`src/components/auth|rooms|admin/**`）归 `team/play`；`src/app/globals.css` 由 play 日常维护、改动需总设计师批准。
- 跨产品一致性基准：`docs/design/DESIGN-SYSTEM.md`；个人站视觉基准：`p4-hub-visual-language.md` + `p4-hub-deep-space-home.md`。

## 现有页面

- 根域：`/`、`/enter`、`/rooms`、`/rooms/[code]`、`/games/[gameId]`、`/register`、`/admin/security`
- 个人站：`/site`、`/site/about`、`/site/journal`、`/site/journal/[slug]`、`/site/music`、`/site/games`、`/site/projects`、`/site/projects/[slug]`、`/site/[...notFound]`
- 组件已存在：`src/components/hub/**`（hero、hero-stars、orbit-visual、deep-space、reveal、project-entry、journal-list、social-links、header/footer、page-intro、brand-icons）、`auth/**`、`rooms/**`、`admin/**`。

## 首页 Deep Space（T-009）

- 首页根节点是 `.hub-page.hub-home`；所有首页专属样式必须加 `.hub-home` 前缀。`.hub-page` 被所有个人站子页面共用。
- `DeepSpace` 是 Server Component，纯 CSS 分层：`hub-deep-space` → `nebula` / `veil` / `field--far` / `field--mid` / `near` / `meteors`。
- 背景层用 `z-index: -1` + `.hub-home { isolation: isolate; position: relative }`；`.hub-shell` 底色与 `overflow: clip` 不动。
- `.hub-deep-space` 用 `width: 100vw` + `translateX(-50%)` 铺满视口，靠 `.hub-shell` 的 `overflow: clip` 防横向滚动。
- `--deep-*` token 只定义在 `.hub-home`，不替换全站 `--hub-*`。
- 星场用 `background-image` 多个 1px `radial-gradient` + `background-size` 平铺，动画只做 `transform` 微漂移（±22px，90–180s alternate），不做整 tile 位移（会需要超大缓冲）。
- 流星 3 条（13/17/19s，delay 2/7.5/12.5s），keyframe 只在末 16% 可见；用独立 `rotate` + `translate` 属性组合。
- Hero 入场纯 CSS（`hub-rise-in`，80/210/330/450/560ms 阶梯，`both`），不改 `hero.tsx` 结构。
- 轨道升级用 `.hub-orbit::before` 光晕 + `.hub-orbit-ring::before` 卫星点 + 环旋转（120s/84s 反向）+ core 内侧径向光，不改 `orbit-visual.tsx` DOM。
- `RevealRoot`（`"use client"`）扫描 `[data-reveal]`：**无 JS 默认可见**；已在视口内的元素直接标 shown（不闪），视口外的标 pending 后观察；只用 DOM `dataset`，不 `setState`。
- `.hub-project-entry` 同时被首页和 `site/projects` 使用：卡片表面/hover 上浮必须限定 `.hub-home`。
- 移动端不再隐藏 hero 星点/轨道：星点 7→3、near 6→3、流星 3→1、轨道 180px 且隐藏节点文字、星云减为 2 团。
- 移动端 `.hub-text-link` / 项目卡文字链接 `min-height: 44px`；项目卡标题链接加 `padding-block: 8px`。
- 导航当前项星光标记已由 T-021 实现（`hub-nav.tsx` 的 `aria-current`），T-009 当时未做。

## 无障碍与性能（T-091 Phase B）

- **T-091 起**：`--hub-faint #8d8ea6`（AA）；重复链接必须用 `aria-label` 补项目名/曲名，且 aria-label 必须包含可见文本；外链说明“在新窗口打开”；性能瓶颈是 YouJu PNG 截图（约 800KB），暂不换格式。
- 重复链接必须用 `aria-label` 带对象名（项目名/曲名），外链补“（在新窗口打开）”；不要为了无障碍改可见文案或布局。
- **Label in Name（WCAG 2.5.3）**：aria-label 必须完整包含可见文本；不要把“查看项目”写成“详情”，品牌 aria-label 要含 `KACYRAHO Personal Digital Space`，Social 要含 description，pager 用“上一个/下一个 <项目名>”。装饰字符（品牌 K）用 `aria-hidden`。
- 状态/版本/许可证徽标、pager、卡片、音乐曲名的焦点环都来自 `.hub-shell :focus-visible`（2px 紫 + 3px offset），不要新增独立焦点样式。
- 性能基线（本地 standalone）：首页 1440 LCP ~408ms / CLS 0；375 LCP ~164ms / CLS 0；YouJu 详情 1440 LCP ~288ms / CLS 0；RSC 导航无整页刷新；无外部字体/脚本。
- 最大单项负载是 YouJu 3 张 PNG（约 800KB）；standalone 下 `next/image` 为 `unoptimized`，不换格式/压缩工具，记录为可选后续优化。
- 不跑 `test`/`verify`（总设计师统一执行）；不因 Lighthouse 分数改布局或动画。

## 星庭 Hero（T-092）

- Hero 结构：`.hub-hero-scene` 全 Hero 环境图层 + `.hub-hero-stage`（角色 / 星轨 / caption）+ 原文字列；H1 `Kacyra / Garden M`。
- 资产：`public/hub/art/m-archivist.webp`（832×1216，约 97KB，透明）、`garden-night.webp`（1600×900，约 30KB）；新增图片合计约 127KB。
- **standalone 下 `next/image` 必须 `unoptimized`**：否则 `_next/image` 返回 404、图片空白并出现 broken 矩形；角色图同时 `priority` 保留 alpha。
- 星花：`star-flower.tsx` 内联 SVG 用于轨道节点；kicker/nav 当前态用 CSS `mask` + `--star-flower` data URI，不新增图片请求。nav 当前态仍是 `aria-current` + 星花 + ink。
- 桌面角色 360px / 900px 以下 300px / 640px 以下 270px；环境图桌面左侧渐变压暗，移动端垂直压暗；项目卡结构不变。
- reduced-motion 关闭轨道旋转与呼吸；星轨/角色静态保留；reveal 直接显示。
- 性能（T-092）：首页 1440 LCP 356ms / CLS 0；375 LCP 156ms / CLS 0；LCP 元素是 30KB 环境图，不是大资源。
- 已知细节：环境图边缘接缝已在 T-092 验收反馈后收口（scene 横向 100vw 越界 + 上下渐变到 `#0a0b12`）；不要再为它引入 Canvas/WebGL。
- `orbit-visual.tsx` 已不被 Hero 引用，保留以便回退。

## Hero V2（T-094）

- 轨道：外轨拆成两段 SVG 弧，缺口落在角色左右两侧；内环保留完整椭圆。四节点 Projects / Games / Music / Journal 落在弧端，`data-nav` 只做语义映射，不做导航联动。
- 光路：从法杖星花（角色图内约 23%, 20.5%）到 Projects 节点，`linearGradient` 渐隐 + 起点光点；stage 宽度与角色图宽度一致，光路按百分比自动对齐。
- 环境光：`.hub-hero-halo` 三组低透明度径向渐变；底部 `::after` 星尘光晕；`.hub-hero-dust` 三个前景星尘点；不要给角色全身外发光。
- 动效：取消 T-092 的 36s 整圈旋转；节点 7s 独立呼吸；`prefers-reduced-motion` 关闭节点/星尘，静态轨道与光路保留。
- 验收：1440/768/375 无溢出，角色 360/300/270，LCP 212/208/204ms，CLS 0；全量 verify 61/332。
- 部署：2026-11-29 已构建并上线 `youju:0.1.5`，生产 app healthy；备份 `youju-20261129T101505863Z-f2a9fd0c.db.gz.age`；Caddy/DNS 未动，play 仍 404；回滚 `youju:0.1.4`。未 commit/push。
- 回退基线：`.tmp/hero-v2-baseline/`（hub.css、hero-stage.tsx、hero.tsx、star-flower.tsx、角色图、截图）。

## 游戏与音乐（T-095）

- 音乐：`src/content/music.ts` 10 首，`cover` 指向 `/hub/music/*.webp`；`MusicRow` 只显示艺人 + `《album》`，不写点评；站内不加载 audio/iframe，封面/曲名外链 Apple Music（T-099/T-100/T-103）。9 首用国区条目，鹿乃《優しさの記憶》只有日区，国区会跳 Apple Music 首页。
- 游戏：`src/content/games.ts` 4 条，字段含 `cover/hero/screenshots/review/ratings`；`/games` 卡片，`/games/[slug]` 详情；`RatingRadar` 8 维（画面/剧情/音乐/角色/配音/系统/分支/重玩），全部 `null` 时显示「待评分」。
- 图片：`public/hub/games/<slug>/cover|hero|screen-1|screen-2.webp`，来自 Steam 商店页；死月妖花用重制版图并在 `sourceNote` 注明。
- 已知细节：Steam 截图带游戏内字幕；移动端第 4 张封面 lazy 加载，fullPage 截图可能空白，滚动后会加载。
- 部署：2026-11-29 已上线 `youju:0.1.6`；回滚 `youju:0.1.5`；未 commit/push。

## 角色 v4（T-097）

- 黑长直、紫眼、深靛蓝/白高定、白过膝袜、短靴、手持星花；ChatGPT 两次生图，第一张头被裁，第二张全身；背景移除后透明。
- 资产 `public/hub/art/m-archivist-v4.webp`：832×1248，166,596 B；Hero `src` 指 v4，`width/height` 832/1248。
- 光路起点 `(29.7, 13)`，对应新图星花；角色 mask 96%；halo 中心调到 55%/12%、55%/30%、52%/68%。
- 生产 `youju:0.1.9`；旧 v3 `m-archivist.webp` 保留回滚。

## Studio 内容编辑（T-098）

- 根域 `/studio` + Better Auth 第二实例；`/studio/security` 可绑定 TOTP（play 域 404 时的入口）。
- 内容存 `data/studio/games.json`、`posts.json`（持久化 data 卷）；Zod 校验 + 临时文件 atomic rename；首次 games 缺失回退 `src/content/games.ts` seed。
- `src/lib/site-content.ts` 读写/审计；`src/app/studio/actions.ts` Server Actions，全部 `requireStudioAdmin` + 30/min 限流 + JSONL 审计；删除需 confirm=yes。
- `/studio/games`、`/studio/posts` 列表/表单；公开 `/games`、`/games/[slug]`、`/journal`、`/journal/[slug]`、sitemap 改 `force-dynamic` 读文件。
- 限制：无图片上传（字段填 URL/站内路径）、无草稿、无版本历史；`data/studio` 备份已由 STUDIO-DATA-01 补齐；首页 Journal 列表仍静态。
- 生产 `youju:0.1.10`；回滚 `youju:0.1.9`。

## 音乐 Studio（T-105）

- 音乐也从 `data/studio/music.json` 读取；结构 `{ version: 1, entries: [...] }`，字段 `id/title/artist/album/type/cover/externalUrl/moment/sortOrder`。
- `sortOrder` 是唯一排序依据；Studio 用上移/下移，保存后重新分配 10/20/30…；`moment` 只表示「推荐」，不再置顶。
- `/studio/music` 列表、`/studio/music/[id]` 编辑、`/studio/music/new` 新增；删除在编辑页勾选确认；全部走 `requireStudioAdmin` + 限流 + 审计。
- 公开 `/music` 改 `force-dynamic`；列表 key 用 `entry.id`；`moment` 显示为曲目类型旁的「推荐」胶囊。
- 封面只允许 `/hub/music/`、`/media/` 或 `https://`；外链只允许 `https://music.apple.com/`；图片上传留 M2。
- JSON 损坏时公开页回退 10 首 seed，Studio 显示错误并拒绝保存/排序/删除，避免覆盖可恢复数据。
- 生产 `youju:0.1.19`；回滚 `youju:0.1.18`。`data/studio` 已由 STUDIO-DATA-01 每日备份。

## 音乐 Studio E2E（T-106）

- 生产 `/studio` 没有已登录会话时，不向所有者索要密码/TOTP；用同一套 migration 新建隔离库 + `0.1.18` standalone + 临时 ADMIN 验收。
- TOTP 必须走 `/studio/security` 正常绑定；不要在测试里直接写 `twoFactor` 表替代绑定。重新登录要清 Cookie，确认密码后确实出现 TOTP 挑战。
- 排序按钮点击后 URL 不变，`waitForURL("/studio/music")` 会立即返回并取消仍在提交的 Server Action；E2E 必须等待 POST 响应或 reload。审计里有无 `music.move` 是最直接的判断。
- 未确认删除：0.1.18 时 Server Action 返回 500，数据不变但落通用根错误页；0.1.19 起改为 `useActionState` 内联提示 + 拒绝审计，不再 500。服务端确认检查仍必须保留。
- Windows 本地 standalone 可能出现原子 rename `EPERM`（文件锁/取消写）；生产 Linux 的 rename 覆盖是原子的。若长期在 Windows 开发，可考虑 `EPERM/EBUSY` 重试。
- 隔离验收后必须删除临时 DB、TOTP secret、storageState 会话和 `STUDIO_DATA_DIR`；生产 `data/studio` 不参与测试。
- 证据：`docs/verification/t-106-music-studio-e2e.md` + 14 张截图；生产 `music.json` 仍不存在、audit 仍 4 行。
- 验收结论：隔离管理链路通过；生产管理员账号、生产反向代理/Cookie 域名未验证，不能写成“生产登录已通过”。

## 内容库备份（STUDIO-DATA-01）

- `data/studio/*.json` + `.bak` 每日 03:20 独立备份到 `youju_backups/studio`；tar.gz + age，manifest/SHA-256/Zod/Store 读取校验；30 daily / 8 weekly。
- VPS 用 `youju-tools:0.1.2` + `/opt/youju/studio-tools` 只读挂载；包装脚本 `/opt/youju/studio-backup.sh`，cron 写在 ubuntu crontab。
- 生产 age identity 不在 VPS；真实恢复需 owner 解密。恢复演练用临时 key，结束后删除。
- 当前生产只有 `games.json`；首次保存 music/posts 后下一次 cron 才会纳入。
- `audit.log` 不在快照内；异地 `BACKUP_OFFSITE_DIR` 未配置。
- P4-1 SQLite 每日 03:00 备份已于 2026-11-29 收口（tools 容器只读数据卷/flock）；与 Studio 03:20 分开，生产 age identity 仍离线。

## 媒体库（M2 / STUDIO-MEDIA-02）

- 文件 `data/media/<uuid>.<jpg|png|webp>`，索引 `data/studio/media.json`；ID 服务端生成，旧 URL 继续有效。
- 上传 `POST /studio/api/media` 原始二进制（不是 Server Action），5 MiB，JPEG/PNG/WebP，魔数+尺寸校验，禁 SVG/GIF；10 次/分钟。
- 公开 `GET /media/:id`，MIME 来自索引，长缓存 + nosniff；play 域 404。
- 删除前扫描 Games/Music 引用，被引用返回 409；UI 显示「使用中」。
- `/studio/media` 媒体库 + `MediaPicker`；Picker 内不能上传，跳转媒体库。
- 备份：`media.json` + `data/media/*` 进入同一 03:20 tar.gz；恢复默认媒体目录 `data/media`，可用 `--media-target`/`STUDIO_MEDIA_TARGET_DIR`。
- 未做缩略图、转码、EXIF 剥离、自动清理孤立文件；生产 0.1.20，但真实管理员上传/代理/真实媒体恢复仍待生产验收。

## 移动端触屏闪烁（T-111）

- 三处高风险：iOS 默认 tap highlight、`html` 透明背景（回弹露白）、fixed 全屏 `mix-blend-mode: soft-light` 颗粒层。
- 已加 `-webkit-tap-highlight-color: transparent`、`html:has(.hub-shell)` 深色底、coarse pointer 下隐藏 grain；`site/layout` 加 theme-color。
- Chromium 移动上下文验证通过；0.1.21 已上线，真实 iPhone/Safari 仍待确认。若仍闪，依次测试关 aurora blur、关 nebula 动画、fixed 改 absolute。

## SEO / 元数据（T-091 Phase A）

- `sitePageMetadata` 是唯一页面元数据入口：title/description/canonical/OG/Twitter 都在这里；新页面必须用它，不要手写 canonical。
- 分享图统一为 `SITE_OG_IMAGE = "/hub/og.png"`（1200×630，~292KB）。图放 `/hub/*` 是因为 host routing 放行 `/hub/*`，而 `/site/*` 除 icon/robots/sitemap 外会被拦截；不要改 host routing。
- 每页输出 `og:image = https://kacyraho.site/hub/og.png` 与 `twitter:card = summary_large_image`；`site/layout.tsx` 提供默认兜底。
- `sitemap.ts` 保持 6 个站点页 + 5 个详情页，无内部路径；不加 `lastModified`，避免伪造日期。
- `public/site/robots.txt` 已正确指向 `https://kacyraho.site/sitemap.xml`，不要为了改而改。
- OG 图生成坑：本机浏览器有 110% 缩放，emulate 1200×630 实际只得到 1091×573；做法是按 1200×630 设计并用 `transform: scale(0.909)` 适配视口截图，再用 System.Drawing 高质量放大回 1200×630。

## 项目标签语义（T-091 Phase A）

- `Project.statusLabel` 已删除；`status` enum 只表示开发状态，中文映射用 `projectStatusLabels`（开发中 / 已完成 / 已归档）。
- 版本 `version?`、许可证 `license?`、标签 `tags?` 与状态分开；卡片用 `.hub-project-badges` 小徽标，详情页 HERO meta 只渲染有数据的字段。
- 当前事实：COMSOL `tags: ["Open Source"]`；Ka `version: "v1.9.6"`、`license: "AGPL-3.0"`；CS2 Skins `tags: ["Plugin"]`；RTD `license: "GPLv3"`、`tags: ["Plugin"]`；YouJu 无这三项。
- 不要再把 "Open Source / Plugin / v1.9.6 / GPLv3" 写回状态字段或 `statusLabel`。

## 项目详情页（T-090）

- **结构定稿**：项目详情统一 HERO + `01 概览` / `02 功能` / `03 技术` / `04 状态与链接` + 前后项目循环 pager；首批 5 个项目（4 个真实 GitHub + YouJu）；4 个 GitHub 无真实截图，**不放占位图**。
- 5 个现有项目详情页统一为 `.hub-case-*` 案例页：HERO（状态/类型/技术栈）+ `01 概览` / `02 功能` / `03 技术` / `04 状态与链接` + 前后项目导航。
- 每页严格 1 个 H1（项目名）、4 个 H2；截图不另起标题，放在 01 概览内。
- 前后导航按 `projects` 数组顺序**循环**（YouJu 的上一个是 RTD，下一个是 COMSOL）；`prev`/`next` 用 `?? project` 兜底，避免类型/空值问题。
- `Project.kind` 是可选事实分类（自托管 Web 平台 / 本地 MCP server / Android 应用 / CS2 插件），值来自现有 subtitle/overview；不要用它引入新事实。
- 4 个 GitHub 项目 `demoUrl` 全为 `null`：只显示 `demoLabel` 文本，不生成“在线体验”链接；无真实截图就不放占位图。
- YouJu 3 张真实截图用 `loading="lazy"`；浏览器 fullPage 截图前必须先滚动触发加载，否则第三张会是空白（生产用户正常滚动即可）。
- YouJu 的生产/本地状态靠现有 `progress` 与 `demoLabel` 区分，不写“已上线”。

## 微交互（T-089）

- **不做路由级 View Transition**：Next 16 + 静态预渲染下，用 React 19.3 `<ViewTransition>` 包裹 page 后实测导航从约 18ms 退化到 757–1530ms；已完整回退。除非重新测量并证明无延迟，不要再次引入。
- 链接箭头位移只在 `@media (hover: hover)` 的 `:hover` 与 `:focus-visible` 下生效（`translate(2px, -1px)`），`:active` 归零；不要给 `<a>` 整体加位移，避免影响行内排版。
- 触屏：`@media (hover: none)` 只重置卡片/索引行/首页入口行的 hover `transform`，保留边框/颜色反馈；操作本身是链接，不依赖 hover。
- **触屏重置必须覆盖 YouJu 大卡**：`@media (hover: none)` 的选择器要包含 `.hub-home .hub-project-entry:hover`，否则触屏点按后可能残留 `translate3d(0,-4px,0)`。T-089 验收时由总设计师指出并补齐。
- **T-089 结论**：不采用路由 ViewTransition（实测 757–1530ms 导航延迟）；只做轻量 CSS hover/focus/active。
- 主 CTA `:active` 回到 `translateY(0)` 并加深背景；导航/链接 `:active` 只转 ink 色。
- 进入节奏：Hero 入场 720ms（60/170/270/370/460ms 阶梯）、reveal 560ms / 6px；仍只播一次，无 JS 默认可见。
- 微交互一律 150–250ms、只用 transform/opacity；reduced-motion 下关闭位移与箭头 transition。

## 视觉系统（T-088）

- 首页 Hero：eyebrow `KACYRAHO / PERSONAL SPACE` + H1（`Kacyra Garden M`；2026-11-29 用户最终选择，两行排版 Kacyra / Garden M；原句与两版中文口号均已弃用）+ tagline/说明 + 主 CTA + 关于 + 最近在做 + 关注方向条（Web 全栈 / 本地工具 / CS2 插件 / Android）。品牌名不再占 H1。
- 项目分层：`.hub-project-entry--covered` 为 YouJu 大卡（真实截图，900px 以下图片在上）；`.hub-project-grid` + `.hub-project-card` 为 4 个 GitHub 项目的 2×2 索引（900px 单列）；首页用 `.hub-project-index` 索引行，640px 隐藏技术 meta。
- 音乐：`.hub-music-list` 1440 两列、900px 以下单列；`.hub-music-row` + 72/60px `.hub-music-art` CSS 唱片占位（`--music-tint` 4 色循环），无图片、无播放器；曲名仍是网易云外链，44px 命中区由伪元素提供。
- About：`.hub-about-grid` 220px + 1fr，左栏 sticky（top 110），右栏 680px；“现在/常用/兴趣”用 `.hub-about-facts` 的 `dl` 行，不再每节一个 section。
- Footer：identity / nav / meta 三组，`align-items: start`，44/40px 留白；900px 单列。
- 层级规则：每页一个 display；区块统一 eyebrow → 标题；不新增无意义编号；卡片 14px 圆角、1px 细线、半透明表面。
- 新增组件：`project-card.tsx`、`project-index.tsx`、`music-row.tsx`。`ProjectEntry` 的 `withCover` 只用于 YouJu（`screenshots[0]`）。
- 4 个 GitHub 项目无真实截图，使用 CSS 几何标记区分（2×2 卡片右上角、索引行左侧），不得用占位图冒充界面。
- **展示规则（T-088 起）**：个人站允许项目展示使用 14px 圆角的卡片/展柜（YouJu 大卡、4 个 GitHub 项目卡）；其余内容仍以列表 + 1px 细线为主，不把每个区块都包成卡片。
- **音乐规则**：没有授权封面时用 CSS 装饰占位（唱片纹样 + 现有色系），不抓取/热链第三方封面，不做站内播放器伪装；曲名保持网易云外链。
- **双处展示**：4 个 GitHub 项目在首页（索引行）与 Projects 页（2×2 卡片）都必须明确可见，不能只藏在“查看全部”后面。

## 触控与焦点（T-022）

- `.hub-brand { min-height: 44px }`，logo mark 保持 34px；用 `.hub-header-inner` padding 抵消高度：桌面 18→13px、移动 12→7px，header 总高仍 70 / 110。
- `.hub-nav` 有 `overflow-x: auto`，会形成裁剪容器（`overflow-y` 计算为 `auto`）；必须用 `padding: 7px 4px; margin: -7px -4px` 给 2px + 3px 焦点环和 44px 命中区留余量，否则 nav 链接的 outline/命中区会被裁。T-057 由 6px 调到 7px，负 margin 同步，header 高度不变。
- 焦点态统一由 `.hub-shell :focus-visible`（2px `--hub-accent` + 3px offset）负责；全仓 hub 样式没有 `outline: none`。新增交互元素不要再写 `outline: none`，也不要依赖颜色变化代替焦点环。
- 焦点复核方法：静态预览页连续 Tab，检查每个 `document.activeElement` 的 `matches(':focus-visible')` 与 computed `outline`，并计算 outline 外扩是否落在 `overflow` 容器内。

## 次级文字亮度（T-022 / T-091B）

- `--hub-faint: #8d8ea6`（T-022 从 #6f7082 提到 #82839a，T-091 Phase B 再提到 #8d8ea6）：纯深空 5.74:1、首页星云最亮处约 4.70:1、卡片表面 5.46:1，满足 AA 正常文本。
- `--hub-muted: #9898a8` 未改（5.3–6.2:1）；faint 仍低于 muted，层级不变。字号/字重未动。
- faint 用于 kicker、状态、技术栈、日期、页脚、note、空状态、返回链接、徽标。

## 导航当前项（T-021）

- 导航高亮必须下沉到客户端组件：`hub-header.tsx` 保持 Server Component，`HubNav`（`"use client"`）负责 `usePathname()`。
- `normalizeSitePathname()`：`/site` → `/`、`/site/x` → `/x`、去尾部斜杠。生产根域 `/projects` 经 rewrite 后服务端 pathname 可能是 `/site/projects`，客户端是 `/projects`；normalize 后一致，`aria-current` 不会 hydration 翻转。
- 栏目高亮用前缀：`/projects/youju` → Projects；首页只精确匹配 `/`。
- `aria-current={active ? "page" : undefined}`，不要写 `false`（会渲染 `aria-current="false"`）。
- 视觉：当前项文字转 `--hub-ink`，文字上方 3px `--hub-accent-soft` 星点 + 6px 柔光；字重保持 400，不加粗、不改导航高度。
- 移动端导航仍 `min-height: 44px`，星点 `top: 2px` 不会造成溢出。

## 首页首屏星点（T-021）

- `hero-stars.tsx` 共 10 颗：2 bright、1 small、1 dim-glow×2、dim×5。移动端隐藏 `dim` / `dim-glow`，仍为 3 颗。
- 新增星点只放在首屏右侧/空白区，避开标题；不增加流星频率（DeepSpace 未动）。

## 颜色隔离（T-013）

- `src/app/globals.css` 由游局维护且两个产品共享：`::selection`、`:focus-visible`、`body` 背景都带游局品牌金/青色。**不要改 globals.css 来修个人站。**
- 个人站在 `hub.css` 末尾用三条作用域规则隔离（纯 CSS，无 JS）：
  - `body:has(.hub-shell)` → `--hub-bg: #0a0b12`、`background-image: none`。
  - `.hub-shell ::selection` → `rgb(145 132 255 / 32%)` + `--hub-ink`。
  - `.hub-shell :focus-visible` → `2px solid var(--hub-accent)` + `3px offset`。
- `body` 是 `.hub-shell` 的祖先，拿不到 `.hub-shell` 上的 `--hub-*`；所以 `body:has(.hub-shell)` 必须自己定义 `--hub-bg`（或写 fallback）。
- 全站只有 `src/app/site/layout.tsx` 渲染 `.hub-shell`；`:has()` 不匹配游局页面，因此游局颜色不受影响。
- `:has()` 基线：Chrome 105+ / Safari 15.4+ / Firefox 121+；更旧浏览器会回退到金色 body 渐变，但 `.hub-shell` 自身底色仍正确。
- T-009 曾在 `.hub-home` 下加过淡紫 `:focus-visible`，T-013 起删除，统一由 `.hub-shell` 规则负责，避免两套焦点色。

## 视觉冲突审计（T-046）

- C1～C4 的 `bg-danger/5` / `focus-visible:outline-brand` / `CONTROL_TRANSITION` 都在游局组件内，没有进入 `globals.css`，也没有跨产品 import；个人站内容区未被 C4 直接触及。
- 唯一实际泄漏点是共享根级 `src/app/error.tsx`：T-046 时个人站没有 `site/error.tsx`，页面抛错会落到游局金色 error 页（`.hub-shell` 之外）；T-051 已新增站点级错误页，正常页面错误不再落到根级，只有 `site/layout.tsx` 自身抛错仍走根级兜底。正常站点 404 由 `site/not-found.tsx` 接管，不受影响。
- `DESIGN-SYSTEM.md` 的字体/字号/serif/留白/44px 条款没有区分两产品：游局 `text-sm` 14px、标题 `font-display`（按 Preflight 推断为 400）、`px-5/sm:px-8`，与规范的 15px/500/serif 限定/18-24px 不一致；属 T-017/E，不是 C4 回归。不要在未批准时改游局排版或个人站 v1。
- 游局 `FOCUS_RING` 在 6 个组件重复；改全局焦点宽度/offset 不会同步到这些控件。游局首页/根级 404/房间返回/加载更早等仍有 <44px 触控；个人站子页面文字链接也未补 44px。
- 对比度余量：`text-danger` 在 `bg-danger/5` + surface 约 4.73:1（C4 实测 4.698），`text-success` 在 `bg-success/15` + raised 约 4.69:1；都通过但改 `--color-danger`/`--color-success` 前必须重采样。
- 审计报告：`docs/design/personal-vs-play-visual-conflicts.md`；报告本身只读，任何修复需总设计师批准。

## 个人站错误页（T-051 / C-01）

- 新增 `src/app/site/error.tsx`（Client Component），位于 `site/layout.tsx` 的 `.hub-shell` / `<main id="main">` 内，因此保留个人站 header/footer/深空背景与颜色隔离。
- 复用 `.hub-page.hub-not-found`、`.hub-status`、`.hub-text-link`；错误页不出现品牌金/游局文案，也不使用 `--color-danger`。
- `error` 只读取 `digest` 记录 `console.error("site_error", ...)`，不渲染 message/堆栈；`retry` 只由“重试”按钮触发，无自动重试。
- **Next 16 错误边界 prop 是 `retry`，不是旧版 `reset`；用 `reset` 会在点击时触发 React error #441。** `site/error.tsx` 已按 `retry` 实现。
- 两个操作在组件内用 `minHeight/minWidth: 44` 保证触控；未改 `hub.css`（一次性错误态，避免影响 v1 共用样式）。焦点仍由 `.hub-shell :focus-visible`（2px 紫 + 3px offset）负责。
- `document.title = siteConfig.title` 校正错误态标题，避免回退到根级“游局 YouJu”；未改共享根 layout/metadata。
- 已知兜底：`site/layout.tsx` 自身抛错不能由 `site/error.tsx` 捕获，仍会落到共享根级游局 error；根级 `error.tsx` 仍用旧 `reset`，其重试按钮可能同样无效（按边界未改）。
- 全量 lint 可能被 team/play 并行改动阻断（如 `RoomLobby.tsx` 的 hooks 规则）；个人站改动只对 `npx eslint src/app/site src/components/hub` + `typecheck` 负责，最终以总设计师全量 verify 为准。

## 根级错误页与触控（T-056 / T-057）

- `src/app/error.tsx` 已改为中性兜底：Next 16 `retry`；只用 `canvas/surface/line/ink/ink-muted` 中性 token；无 `brand`/`danger`/`font-display`/`hub-*`；`focus-visible:outline-ink` 2px + 3px；44×44；标题 `出错了`；只记录 `error.digest`，不渲染 message。
- 根级 error 不捕获根 `layout.tsx` 自身错误（需 `global-error.tsx`，未授权）；个人站页面错误仍优先 `site/error.tsx`。
- T-057 命中区技术：透明 `::before` 绝对定位（高 44px，宽 `100%/min 44px`）覆盖 `.hub-nav a`、`.hub-header-link`、`.hub-text-link`、`.hub-back-link`、`.hub-platform-row a`、`.hub-footer-nav a`；`.hub-project-heading h3 a` 用 `padding-block: 7px`。不参与布局，不改视觉。
- `.hub-nav` padding/margin 6→7：使 44px 命中区不被 `overflow-x: auto` 裁剪；负 margin 同步，header 高度仍 70/110，`aria-current` 星标位置不变。
- Footer nav 只补 44 高，宽度保持自然：11px 短标签 + 12px gap，强制 44 宽会重叠或改变 footer；这是唯一未达到严格 44×44 的目标，若要严格需单独批准视觉/布局调整。
- 个人站 `site/error.tsx`、`not-found.tsx`、`globals.css`、共享 token、游局均未改。

## 前端规则

- 默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`。
- 不在客户端做规则判断；按服务端 `availableActions` 契约渲染；不做乐观状态变更。
- UI 必须覆盖：加载、空、错误、离线/重连。
- 键盘可操作；触控目标 ≥ 44px；375px 可完整操作；颜色不是唯一信息载体；尊重 `prefers-reduced-motion`。
- 使用 `@theme` token 或语义 CSS 变量；不散落硬编码颜色（个人站颜色集中在 `hub.css` 顶部与 `.hub-home`）。
- 用户内容不做 HTML 注入；昵称 2–16 字，聊天 ≤500 字纯文本。
- 错误只展示通用信息，不暴露堆栈、SQL、路径或内部错误。

## 路由与入口

- 双入口：`kacyraho.site` 个人站，`play.kacyraho.site` 游局。
- 根域 `/games`、`/games/*` **永不跳 play**；根域 `/api/*` 全部 404。
- play `/site/*` 跳根域；未知 Host 不进入应用。
- `src/app/site/**` 只读：不得 import `@/platform/*`、`@prisma/*`，不接数据库/Cookie/游局认证。
- play 当前全路径 404，**不要顺手开放**；开放前必须完成 P4-1/P4-3/P4-4 门禁。
- `next.config.ts` 的 `skipTrailingSlashRedirect` 必须保留。

## 现状

- 个人站轨道 A 已部署，`kacyraho.site` 在线。
- 认证/权限 UI（P4-2）已验收冻结；管理端未绑定 TOTP 只能访问 `/admin/security`。
- 生产管理员 TOTP 已绑定；Studio 可编辑游戏、文章与音乐。
- P4-3 日志/健康检查、P4-4 play 反代/SSE/重启验证未完成。

## 踩过的坑

- 375px 下长昵称、长房间码、错误提示容易溢出；用 `min-w-0` / `break-words`。
- 颜色对比度不能只看视觉；用工具或计算确认。
- `prefers-reduced-motion` 要同时处理 CSS 动画和 JS 滚动/观察器。
- 不要在客户端根据 `state` 猜可用操作；以服务端返回为准。
- PowerShell `Get-Content -Raw` + `Set-Content -Encoding UTF8` 会破坏构建 HTML 的 UTF-8（预览乱码）；生成中文预览页用 Node `readFileSync(..., "utf8")`。
- 用 `width: 100vw` 做全宽背景时，桌面滚动条会让它比可视区宽约 15px；依赖祖先 `overflow: clip`，并实测 `scrollWidth === clientWidth`。
- `[data-reveal]` 初始不要用 CSS 隐藏：一旦 JS 失败内容就永久消失；只由 JS 在确认元素位于视口下方后才标 `pending`。

## 变更记录

- 2026-11-26 初始化。
- 2026-11-26 T-004 入职；修正“components 未建”的过时记录，补充 ui/play 分工。
- 2026-11-26 T-009 首页 Deep Space 实施完成，记录作用域、层级、reveal 与移动端结论。
- 2026-11-26 T-013 个人站颜色隔离：`body:has(.hub-shell)` / `.hub-shell ::selection` / `.hub-shell :focus-visible`，不改 globals.css。
- 2026-11-26 T-021 导航 `aria-current` + 星光标记（`hub-nav.tsx` 兼容 `/site` rewrite）；首屏星点 7→10、移动端仍 3。
- 2026-11-26 T-022 header brand 44px（header 高度不变）、nav 焦点环留空、`--hub-faint` 提到 4.38:1。
- 2026-11-27 T-046 个人站/游局视觉冲突只读审计：确认 C1～C4 未直接触及个人站；记录根级 error 品牌泄漏、T-017/E 差异与共享 token 风险。
- 2026-11-27 T-051 新增 `site/error.tsx`：个人站独立错误页、`retry` 重试、44px、标题校正；Next 16 prop 为 `retry`（`reset` 会触发 React #441）；未改根级 error/globals/游局。
- 2026-11-27 T-056/T-057：根级 `error.tsx` 改中性兜底（`retry`、无品牌金）；补个人站 header/footer/文字链接/返回链接/项目标题/平台外链命中区；nav padding 6→7；未改视觉与共享文件。
- 2026-11-29 T-088：首页信息型 Hero、YouJu 大卡 + 4 个 GitHub 项目分层展示、音乐 CSS 唱片索引、About 两栏、Footer 收尾；新增 3 个组件，未改 content 事实。**已通过总设计师验收（61 文件 / 332 项 verify 通过）。**
- 2026-11-29 T-089：CTA/链接/卡片/导航的 hover/focus/active 与触屏重置；Hero 720ms、reveal 560ms；路由 ViewTransition 因 757–1530ms 延迟已放弃并回退。**已通过总设计师验收（61 文件 / 332 项 verify）。**
- 2026-11-29 T-090：5 个项目详情页升级为案例页（HERO + 01–04 + pager）；仅新增 `kind` 分类；4 个 GitHub 链接与内容来源核对；未虚构指标或演示地址。**已通过总设计师验收（61 文件 / 332 项 verify）。**
- 2026-11-29 T-091 Phase A：统一 OG image / Twitter Card、新增 `/hub/og.png`；`statusLabel` 拆为 `projectStatusLabels` + `version/license/tags`；sitemap/robots 审计通过未改。Phase B 未开始。
- 2026-11-29 T-091 Phase B：`--hub-faint` 提到 `#8d8ea6`（最亮星云 4.70:1）；重复链接补 aria-label；性能基线 LCP 164–408ms / CLS 0，判定可接受、不做布局/图片改动。**T-091 Phase A/B 已通过总设计师验收（61 文件 / 332 项 verify 通过）。**
- 2026-11-29 T-092：星庭 Hero 集成（角色 M / 环境图 / 星花轨道 / kicker 与 nav 星花）；图片 150KB；1440 LCP 356ms、375 LCP 156ms、CLS 0。
- 2026-11-29 T-103：10 首音乐外链全换 Apple Music；9 首国区 + 鹿乃日区；站内仍无 audio/iframe。
- 2026-11-29 T-104：统一 `SiteAtmosphere` 替代首页 `DeepSpace`；星云/极光/远近星场/近星/浮尘/流星/颗粒 + 桌面光标光晕；页面星环、section 线、卡片光扫、About 玻璃面板；reduced-motion 全关；1440 LCP 376ms、375 224ms，CLS 0。
- 2026-11-29 T-105：音乐纳入 Studio；`music.json` + `id`/`sortOrder` + 上移下移 + 推荐胶囊；公开 `/music` 动态；坏 JSON 回退 seed；`youju:0.1.18` 上线。
- 2026-11-29 T-106：隔离 standalone 0.1.18 + 临时 ADMIN 完成真实登录态 E2E；密码+TOTP 二次登录、CRUD、排序、推荐、删除拒绝/成功均通过；生产未动；验收结论区分隔离链路与生产账号/代理。
- 2026-11-29 STUDIO-DATA-01：内容库 JSON + `.bak` 每日 age 快照、30/8 保留、恢复演练；VPS cron + tools 只读挂载；`audit.log` 与异地备份未纳入。
- 2026-11-29 P4-1-OPS：补 SQLite 03:00 cron（tools 容器只读数据卷/flock），与 Studio 03:20 分开；临时身份恢复/基础 Smoke 通过。
- 2026-11-29 STUDIO-MUSIC-02：删除 Action 改 `useActionState`；无确认内联提示 + 拒绝审计，不写文件；隔离 UI E2E 响应 200/无错误页；`youju:0.1.19` 上线。
- 2026-11-29 STUDIO-MEDIA-02（M2）：媒体上传/媒体库/MediaPicker；引用删除 409；媒体纳入备份与恢复；隔离 E2E + 64/349 verify；`youju:0.1.20` 上线。
