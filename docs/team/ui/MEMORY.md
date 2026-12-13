# ui 长期记忆

> 只写长期有效的事实、决策、坑；过程流水写 `STATUS.md`，完整历史见 `MEMORY.archive.md`。
> 最后复核：2026-12-02（迁移压缩；旧文件已归档）

## 角色与范围

- `team/ui` = 个人站 UI（`kacyraho.site`）：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`。
- 游局 UI 归 `team/play`；`src/app/globals.css` 由 play 日常维护、改动需总设计师批准。
- 跨产品一致性基准：`docs/design/DESIGN-SYSTEM.md`；个人站视觉基准：`p4-hub-visual-language.md` + `p4-hub-deep-space-home.md`。

## 现有页面与组件

- 个人站：`/site`、`/site/about`、`/site/journal`、`/site/journal/[slug]`、`/site/music`、`/site/games`、`/site/projects`、`/site/projects/[slug]`、`/site/[...notFound]`。
- 组件：`src/components/hub/**`（hero、hero-stage、star-flower、reveal、project-entry、project-card、project-index、journal-list、music-row、social-links、header/footer、page-intro、brand-icons）。
- `orbit-visual.tsx` 已不被 Hero 引用，保留回退；不要为 Hero 引入 Canvas/WebGL。

## 视觉系统（T-088 起）

- 首页 Hero：eyebrow `KACYRAHO / PERSONAL SPACE` + H1 `Kacyra / Garden M`（两行）+ tagline/说明 + 主 CTA + 关于 + 最近在做 + 关注方向条。
- 项目分层：`.hub-project-entry--covered` 为 YouJu 大卡；`.hub-project-grid` + `.hub-project-card` 为 4 个 GitHub 项目 2×2 索引；首页另有 `.hub-project-index` 索引行。
- 4 个 GitHub 项目无真实截图时用 CSS 几何标记，不得用占位图冒充界面；不得抓取/热链第三方图。
- 音乐：`.hub-music-list` 1440 两列、900px 单列；`.hub-music-row` + CSS 唱片占位；站内不加载 audio/iframe，曲名/封面外链 Apple Music。
- About：`.hub-about-grid` 220px + 1fr，左栏 sticky；Footer：identity / nav / meta 三组，900px 单列。
- 展示规则：个人站允许项目展示用 14px 圆角卡片/展柜；其余内容以列表 + 1px 细线为主。每页一个 display；区块 eyebrow → 标题；不新增无意义编号。
- 4 个项目在首页索引与 Projects 2×2 卡片双处展示，不能只藏在“查看全部”后面。

## Hero 与动效

- Hero 结构：`.hub-hero-scene` 全 Hero 环境图 + `.hub-hero-stage`（角色/星轨/caption）+ 原文字列；角色 `m-archivist-v4.webp`，环境图 `garden-night.webp`。
- standalone 下 `next/image` 必须 `unoptimized`，否则 `_next/image` 404、图片空白；角色图保留 `priority` 与 alpha。
- 轨道：外轨两段 SVG 弧，内环完整椭圆；四节点 Projects/Games/Music/Journal 落在弧端，`data-nav` 只做语义映射。
- 光路：法杖星花到 Projects 节点，`linearGradient` 渐隐 + 起点光点；stage 宽度与角色图一致。
- 动效：取消整圈旋转；节点 7s 呼吸，角色 12s ±2px 浮动，星尘 20s；`prefers-reduced-motion` 关闭节点/星尘/浮动，静态轨道与光路保留。
- **不做路由级 View Transition**：Next 16 + 静态预渲染实测导航 757–1530ms，已回退；除非重新测量并证明无延迟。
- 微交互 150–250ms，只用 transform/opacity；触屏 `@media (hover: none)` 重置卡片/索引行/YouJu 大卡 hover transform，保留边框/颜色反馈。

## 无障碍、焦点与性能

- `--hub-faint #8d8ea6`（AA）；重复链接用 `aria-label` 带对象名；外链说明“在新窗口打开”；aria-label 必须完整包含可见文本（WCAG 2.5.3）。
- 焦点环统一由 `.hub-shell :focus-visible`（2px 紫 + 3px offset）负责；新增交互元素不要写 `outline: none`，不要另起焦点样式。
- 触控：独立控件/文字链 ≥44px；`.hub-brand` 44px 命中区靠 header padding 抵消；`.hub-nav` 的 `overflow-x: auto` 需 padding/margin 给焦点环留余量。
- 性能基线（本地 standalone）：首页 1440 LCP ~408ms / CLS 0，375 ~164ms；YouJu 详情 1440 ~288ms。最大负载是 YouJu 3 张 PNG（约 800KB）；暂不换格式。
- 不跑 `test`/`verify`（总设计师统一执行）；不因 Lighthouse 分数改布局或动画。

## SEO / 元数据

- `sitePageMetadata` 是唯一页面元数据入口；新页面必须用它，不手写 canonical。
- 分享图统一 `SITE_OG_IMAGE = "/hub/og.png"`（1200×630）；放 `/hub/*` 是因为 host routing 只放行该路径，不要改 host routing。
- 每页输出 `og:image = https://kacyraho.site/hub/og.png` 与 `twitter:card = summary_large_image`；`site/layout.tsx` 提供默认兜底。
- `sitemap.ts` 保持 6 个站点页 + 5 个详情页；不加 `lastModified`，避免伪造日期。
- `public/site/robots.txt` 已指向 `https://kacyraho.site/sitemap.xml`，不要为了改而改。

## 内容与 Studio

- 根域 `/studio` + Better Auth 第二实例；`/studio/security` 可绑定 TOTP（play 域 404 时的入口）。
- 内容存 `data/studio/games.json`、`posts.json`、`music.json`、`media.json`；Zod + 临时文件 atomic rename；写入前 `.bak`；公开页 `force-dynamic`。
- `src/lib/site-content.ts` 读写/审计；Studio Server Actions 全部 `requireStudioAdmin` + 限流 + JSONL 审计；删除需确认。
- `music.json`：`{ version: 1, entries: [...] }`；`sortOrder` 是唯一排序；`moment` 只表示「推荐」，不置顶；外链只允许 `https://music.apple.com/`。
- M2 媒体：`data/media/<uuid>.<jpg|png|webp>` + `media.json`；上传 `POST /studio/api/media` 原始二进制（5 MiB，魔数+尺寸，禁 SVG/GIF）；公开 `/media/:id`；被引用删除返回 409。
- 备份：`data/studio/*.json` + `.bak` + `data/media/*` 每日 03:20 独立 age 快照（30 daily / 8 weekly）；`audit.log` 不在快照；生产 age identity 不在 VPS。
- `data/studio` 备份与恢复由 `studio-backup.ts` + `scripts/studio-*.ts` 负责；生产用 `youju-tools` 容器 + `/opt/youju/studio-tools` 只读挂载，不是 app 容器。

## 移动端

- T-111：iOS tap highlight、`html` 透明背景、fixed 全屏 `mix-blend-mode: soft-light` 颗粒层是三类闪烁源；已加 `-webkit-tap-highlight-color: transparent`、`html:has(.hub-shell)` 深色底、coarse pointer 隐藏 grain。
- 0.1.21 已上线；真实 iPhone/Safari 仍待确认。若仍闪，依次测试关 aurora blur、关 nebula 动画、fixed 改 absolute。

## 前端规则与路由

- 默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`；不在客户端做规则判断；不做乐观状态变更。
- `sitePageMetadata`、`Project` 数据、`content/*` 是内容入口；不要把页面文案散落在组件里。
- `Project.status` enum 只表示开发状态，中文映射用 `projectStatusLabels`；`version/license/tags` 与状态分开。
- 个人站 Host 路由：`site.localhost:3000`；登录/API 用 `localhost:3000`。不要直接 `localhost:3000` 看个人站（会命中游局首页）。
- 生产 `youju:0.1.21`；回滚点 0.1.20。play 仍 404；不部署、不 commit 除非总设计师授权。

## 踩过的坑

- Hero 图片破图：standalone 下未加 `unoptimized`。
- 导航焦点环被裁：`.hub-nav` 的 `overflow-x: auto`；用 padding + 负 margin 留 2px+3px。
- YouJu 详情第三张截图空白：fullPage 截图前未滚动触发 lazy；生产用户正常滚动即可。
- OG 图尺寸：本机浏览器 110% 缩放，emulate 1200×630 实际 1091×573；需 scale 适配后再放大回 1200×630。
- 音乐 iframe：网易云官方 iframe 无音量控件、默认 0.8；已改为外链，不要再嵌入播放器。
- Windows standalone 原子 rename 偶发 `EPERM`（文件锁/取消写）；生产 Linux 正常。

## 历史索引

- 每个任务的实现细节、验收命令与截图：`MEMORY.archive.md`、`docs/verification/t-*.md`、`docs/decisions/*`。
- 当前活跃任务：`T-111`（真机待确认）；`STUDIO-MEDIA-02`（生产验收待验证，owner 总设计师）。
