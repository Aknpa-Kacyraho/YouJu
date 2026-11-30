# P4-HUB 个人站本机发布候选验收

> 日期：2026-11-26
> 状态：**本机发布候选通过，并已于 2026-11-26 部署；未 commit / push；P4-1 继续冻结**
> 线上验收：`docs/verification/p4-hub-track-a-deployment-acceptance.md`
> 范围：`kacyraho.site` 个人站本机生产构建、页面内容、路由边界、移动端与 SEO 回归
> 不包含：VPS 操作、生产配置修改、数据库/生产数据、P4-1 生产备份接入

---

## 1. 本轮修复

| 项目 | 变更 |
| --- | --- |
| 根域 404 | 新增 `src/app/site/[...notFound]/page.tsx`，调用 `notFound()` |
| 404 标题 | `src/app/site/layout.tsx` 标题改为 `absolute + template`，避免继承“· 游局” |
| 移动端导航 | `src/app/site/hub.css` 头部/页脚导航 `min-height: 44px` |
| GitHub 占位 | `src/app/site/projects/[slug]/page.tsx`、`src/components/hub/project-entry.tsx` 改为「GitHub 仓库暂不公开」 |
| About 口径 | `docs/decisions/p4-hub-content-plan.md`、`AGENTS.md`、`PROJECT_PLAN.md`、`README.md` 同步为“保留简短页面” |

未修改：`src/proxy.ts`、`src/lib/host-routing.ts`、Caddy、Compose、env、数据库、游局 404、P4-1。

---

## 2. 验收结果

### 2.1 工程检查

```text
npm run verify
lint      通过
typecheck 通过
tests     157/157 通过
build     通过
```

### 2.2 404 隔离

| 请求 | 结果 |
| --- | --- |
| `kacyraho.site/does-not-exist` | 404；标题 `Kacyraho · Personal Digital Space`；个人站 404；`noindex`；无 Cookie |
| `kacyraho.site/games/foo` | 同上 |
| `play.kacyraho.site/does-not-exist` | 404；标题 `游局 YouJu`；游局 404；`noindex`；无个人站 header |

### 2.3 路由边界

- 根域 `/games`、`/games/`：200，不跳 play。
- 根域 `/api/health`、`/api/`：404，无 `Set-Cookie`。
- 根域 `/rooms`、`/enter`、`/register`：308 到 play。
- play `/site`：308 到根域；play `/api/health`：200。
- www：301 到根域；未知 Host：404。
- `site.localhost` / `play.localhost`：本地 Host 模拟正常。

### 2.4 页面与 SEO

- 7 个站点 URL 标题、description、canonical 正常。
- sitemap.xml、robots.txt、图标、favicon、三张 YouJu 截图均 200。
- 375px：头部/页脚导航链接高度均为 44px；无横向溢出。
- 首页、Projects、Games、Music、Journal、About 文字、内部链接、图片按预期；Journal 保持空状态。
- `og:image` 继续不提供（既定决定，不生成虚构分享图）。

---

## 3. 已知延后项

- `og:image`：暂不处理。
- Journal：保留空状态「还没有写。」。
- YouJu 公开仓库：项目页显示「GitHub 仓库暂不公开」。
- VPS 部署：未授权执行；配置仍为根域旧方案。
- P4-1 生产备份：继续冻结。

---

## 4. 发布候选结论

本机生产构建与回归通过，可作为个人站发布候选版本。

**不构成线上生产验收。** 部署前仍需确认 Caddy/Compose/env 的轨道 A 双入口变更，并单独执行 VPS 部署授权流程。
