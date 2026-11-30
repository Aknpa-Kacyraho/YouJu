# P4-HUB Phase 3.1：Open Graph 与 Home 音乐描述修正验收

> 日期：2026-11-25
> 授权范围：① 7 个页面的 per-page Open Graph；② Home 音乐描述同步；③ H1/H3 暂不处理
> 结果：**报告级通过；Phase 3.1 已验收冻结**
> 未部署、未 commit、未 push

---

## 1. 修改文件

新增：

```text
src/lib/site-metadata.ts
```

接入 7 个页面：

```text
src/app/site/page.tsx
src/app/site/projects/page.tsx
src/app/site/projects/[slug]/page.tsx
src/app/site/games/page.tsx
src/app/site/music/page.tsx
src/app/site/journal/page.tsx
src/app/site/about/page.tsx
```

同步文档：

```text
docs/verification/p4-hub-phase-3-1-content-audit.md
docs/decisions/p4-hub-content-plan.md
AGENTS.md
PROJECT_PLAN.md
README.md
```

## 2. 实现方式

`sitePageMetadata({ title, description, path, absoluteTitle })` 统一生成：

- 页面 `<title>`：Home 使用 absolute title，其余沿用 `%s · Kacyraho` 模板。
- meta description。
- canonical：`https://kacyraho.site` 或 `https://kacyraho.site<path>`。
- `og:title`：与页面 `<title>` 一致。
- `og:description`：与 meta description 一致。
- `og:url`：与 canonical 完全一致。
- `og:type`：`website`。
- `og:site_name`：`Kacyraho`。

未添加 `og:image`，没有生成虚构分享图。根布局的默认 `openGraph` 保留作为兜底，页面级字段覆盖；输出中每个字段只有 1 个标签。

Home 音乐入口文案：

```text
最近在听的，和一点关于编曲与旋律的记录。
→ 从歌单里挑出的一些曲子。
```

## 3. 逐页验收

| 页面 | `<title>` / `og:title` | canonical = `og:url` | 结果 |
| --- | --- | --- | --- |
| `/` | `Kacyraho · Personal Digital Space` | `https://kacyraho.site` | 通过 |
| `/projects` | `Projects · Kacyraho` | `https://kacyraho.site/projects` | 通过 |
| `/projects/youju` | `YouJu · 游局 · Kacyraho` | `https://kacyraho.site/projects/youju` | 通过 |
| `/games` | `Games · Kacyraho` | `https://kacyraho.site/games` | 通过 |
| `/music` | `Music · Kacyraho` | `https://kacyraho.site/music` | 通过 |
| `/journal` | `随记 · Kacyraho` | `https://kacyraho.site/journal` | 通过 |
| `/about` | `About · Kacyraho` | `https://kacyraho.site/about` | 通过 |

复核结果：

- 7/7 页面 `og:title` 与 `<title>` 一致。
- 7/7 页面 `og:description` 与 meta description 一致。
- 7/7 页面 canonical 与 `og:url` 完全一致。
- 7/7 页面 `og:type = website`、`og:site_name = Kacyraho`。
- 无 `og:image`。
- 每个页面 `og:title` / `og:description` / `og:url` / canonical / `<title>` 均只有 1 个标签，无重复。
- sitemap 的 7 个 URL 与 7 个 canonical 完全匹配，无缺失、无多余。
- robots.txt 仍指向 `https://kacyraho.site/sitemap.xml`。
- Home 已出现「从歌单里挑出的一些曲子。」，旧文案不再出现。

## 4. 测试与构建

```text
npm run verify 通过
lint 通过
typecheck 通过
Vitest 157/157
Next production build 通过
```

## 5. 边界

- 未修改页面正文（Home 音乐描述除外）、标题显示、布局或视觉样式。
- 未处理 H1/H3。
- 未修改 P3、数据库、游局 API/认证、Caddy、Compose、VPS。
- 未部署、未 commit、未 push。
