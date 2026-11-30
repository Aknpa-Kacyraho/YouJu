# P4-HUB Phase 3.1：全站内容完整性验收

> 日期：2026-11-25
> 状态：**报告级通过；2 项建议已修正；H1/H3 可选观察保留；未部署、未 commit、未 push**
> 范围：Home、Projects、YouJu 详情、Games、Music、Journal、About，以及全站链接、图片、空状态、响应式与 SEO
> 前置：`docs/verification/p4-hub-phase-3-1-screenshot-audit.md`

---

## 1. 结论

七个页面全部返回 200，核心内容、内部链接、外部链接、图片、空状态、移动端排版和基础 SEO 均通过。

审计时发现 2 项建议在公开发布前处理的问题，均已按批准修正：

1. 所有页面的 Open Graph 分享字段仍是首页默认值 → 已改为 per-page。
2. Home 的音乐入口描述与实际歌单内容不一致 → 已同步 Music 页文案。

另有 1 项可选的无障碍/结构观察：Projects 列表页从 H1 直接到 H3，暂时保留。

修正实施与复验见 `docs/verification/p4-hub-phase-3-1-content-fixes.md`。

---

## 2. 页面验收

| 页面 | 状态 | 结果 |
| --- | --- | --- |
| `/` | 200 | Hero、项目入口、Games/Music 入口、Journal 空状态、Social 三个外链正常 |
| `/projects` | 200 | YouJu 条目、`In Development`、待补充/待开放状态正常，无假链接 |
| `/projects/youju` | 200 | 概览、3 张截图、图注、做了什么、架构、进度、链接状态正常 |
| `/games` | 200 | Steam 主页入口 + 空状态「还没有整理。」，无游戏条目 |
| `/music` | 200 | 10 首曲目、作者、类型、描述、歌单入口正常 |
| `/journal` | 200 | 空状态「还没有写。」，无虚构文章或文章链接 |
| `/about` | 200 | 现有简短内容与 Social 入口正常，未强行补自我介绍 |

补充确认：

- Games 已从 Phase 3 待办移除，页面保留现有结构与空状态。
- YouJu 的 GitHub 与在线体验仍为不可点击的状态文本，没有生成假地址。
- Journal 没有文章条目，只有空状态。

---

## 3. 链接

### 内部链接

- 7 个唯一内部路径全部 200：`/`、`/projects`、`/projects/youju`、`/games`、`/music`、`/journal`、`/about`。
- 导航、页脚、项目入口、返回链接均可用。
- 没有 `/site/*` 内部链接泄漏到页面。

### 外部链接

| 链接 | 结果 |
| --- | --- |
| `https://github.com/Aknpa-Kacyraho` | HTTP 200 |
| `https://music.163.com/playlist?id=7692940333` | HTTP 200 |
| `https://steamcommunity.com/profiles/76561198978760780/` | 浏览器可打开个人主页；游戏库需登录，不公开 |

- 所有外部链接均为 `target="_blank"` + `rel="noopener noreferrer"`。
- 页面没有其他外部 URL，没有未配置却可点击的链接。
- Steam 游戏库按决定不公开，因此不列为缺陷。

---

## 4. 图片

- YouJu 详情页共 3 张截图，全部 HTTP 200。
- 实际尺寸 1296×837，页面声明宽高一致。
- 三张图都有有意义的 alt、`loading="lazy"`，无外部热链。
- 已确认房间截图的 caption 为「开发版 · 演示房间，邀请码已失效。」，alt 含「四名演示玩家和已失效的邀请码」。
- 图片总大小约 816 KB，均为懒加载，不阻塞首屏。

---

## 5. 空状态

- Games：`还没有整理。`
- Journal：`还没有写。`
- 两者都没有用占位条目、假日期或假文章填充。
- Home 的 Journal 区块使用同一个空状态，没有伪造文章。

---

## 6. Music

- 10 条曲目，逐条核对标题、作者、类型、描述，无空字段。
- 曲目来源为网易云公开歌单「以前我喜欢的音乐」。
- 页面顶部歌单入口可用，HTTP 200。
- 未使用封面、未嵌入播放器、未接第三方 API。

---

## 7. SEO

通过项：

- 7 个页面均有独立 `<title>` 与 meta description。
- canonical 全部为 `https://kacyraho.site/...`，没有 `/site/` 前缀。
- sitemap 7 个 URL 与 canonical 一致，没有 play 域 URL。
- robots.txt 可访问，`Sitemap: https://kacyraho.site/sitemap.xml`。
- 页面 `lang="zh-CN"`，无 `noindex`。
- 根域 `/api/*` 404；play `/site/*` 308 回根域；www 301 到根域。

### 已修正 1：Open Graph 分享字段

审计时现状：所有页面的 `og:title`、`og:description`、`og:url` 都是首页默认值：

```text
og:title       Kacyraho · Personal Digital Space
og:description Kacyraho 的个人空间：项目、游戏、音乐和开发记录。
og:url         https://kacyraho.site
```

`<title>`、meta description、canonical 本身是正确的；问题只影响社交分享预览。例如分享 `/projects/youju` 时，预览仍显示首页标题和首页 URL。

建议：为 7 个页面补充 per-page `openGraph` 字段，或抽一个共享 metadata 构造函数。只改 metadata，不改视觉。

处理结果（2026-11-25）：已新增 `src/lib/site-metadata.ts`，7 个页面全部接入。复验 7/7 页面 `og:title` 与 `<title>` 一致、`og:description` 与 meta description 一致、`og:url` 与 canonical 完全一致；无重复标签，无 `og:image`。

### 已修正 2：Home 音乐描述

Home 当前写的是：

> 最近在听的，和一点关于编曲与旋律的记录。

实际 Music 页是歌单「以前我喜欢的音乐」中的 10 首曲目和一句短描述，没有编曲/旋律记录。Music 页自身已经改为「从歌单里挑出的一些曲子。」。

建议：Home 同步为：

> 从歌单里挑出的一些曲子。

处理结果（2026-11-25）：已同步。Home 的渲染文本中已出现新文案，旧文案不再出现。

### 可选观察：Projects 标题层级

`/projects` 是 H1「项目」后直接出现项目 H3，没有 H2。对屏幕阅读器和文档结构不够理想，但不影响内容与视觉。可加一个视觉隐藏的 H2，或让项目条目在列表页使用 H2；不急于本次处理。

---

## 8. 响应式

- 375 / 640 / 1280 三个宽度逐页检查，全部无水平溢出。
- YouJu 三张截图在 375 / 640 / 1280 均加载完成，按单列显示。
- 长曲名（如 `ピュア (feat. 橋本絵莉子) [tofubeats Remix]`）在 375 下正常换行。

---

## 9. 验证

```text
npm run verify 通过
Vitest 157/157
Next build 通过
```

未修改 P3、数据库、游局 API/认证、Caddy、Compose 或 VPS；未部署、未 commit、未 push。

---

## 10. 建议

公开发布前的两项建议已修正并通过复验；Projects 标题层级保留为可选项，不影响当前公开条件。
