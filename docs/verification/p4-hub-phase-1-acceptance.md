# P4-HUB Phase 1 验收报告：Host 路由与个人站骨架

> 日期：2026-11-25
> 状态：**本地实现与生产构建验证通过，等待审查；未部署、未修改 Caddy/Compose/数据库/VPS**
> 范围：Host 路由、个人站 Layout、Home、Social、六个栏目占位页、Metadata/静态资源
> 不包含：P4-4 真实 Caddy/HTTPS/SSE、VPS 部署、Social 真实链接、Journal/游戏/音乐真实内容

---

## 1. 交付内容

### 应用代码

```text
src/proxy.ts
src/lib/host-routing.ts
src/app/site/layout.tsx
src/app/site/page.tsx
src/app/site/not-found.tsx
src/app/site/projects/page.tsx
src/app/site/projects/[slug]/page.tsx
src/app/site/games/page.tsx
src/app/site/music/page.tsx
src/app/site/journal/page.tsx
src/app/site/journal/[slug]/page.tsx
src/app/site/about/page.tsx
src/app/site/sitemap.ts
src/app/site/hub.css
src/components/hub/*
src/content/site.ts
src/content/projects.ts
src/content/games.ts
src/content/music.ts
src/content/journal.ts
public/site/icon.png
public/site/robots.txt
tests/unit/host-routing.test.ts
```

### 配置

- `next.config.ts`：开启 `skipTrailingSlashRedirect`，由 proxy 处理 `/api/` 与 play 域 trailing-slash。
- robots 单一实现：`public/site/robots.txt`；`src/app/site/robots.ts` 不存在。Next 的 `robots.ts` 只能位于 root `app/`，嵌套 `app/site/robots.ts` 不会生成 `/site/robots.txt`。

### 未修改

- P3 游戏引擎、数据库 schema、游局 API/认证/房间/游戏业务逻辑。
- `Caddyfile`、`docker-compose.yml`、VPS、DNS。
- 未部署、未 commit、未 push。

---

## 2. Host 路由结果

| 请求 | 结果 |
| --- | --- |
| `kacyraho.site/` | 200，个人站首页 |
| `kacyraho.site/projects`、`/games`、`/music`、`/journal`、`/about` | 200，个人站页面 |
| `kacyraho.site/games/` | 200，个人站 Games；不跳 play |
| `kacyraho.site/games/example` | 个人站 404；不跳 play |
| `kacyraho.site/rooms?x=1` | 308 → `https://play.kacyraho.site/rooms?x=1` |
| `kacyraho.site/enter` / `/register` | 308 → play 同路径 |
| `kacyraho.site/api`、`/api/`、`/api/*` | 404，无 Set-Cookie、无重定向 |
| `kacyraho.site/site`、`/site/*` | 404；`/site/icon.png`、`/site/robots.txt`、`/site/sitemap.xml` 例外放行 |
| `play.kacyraho.site/` | 200，游局首页 |
| `play.kacyraho.site/rooms`、`/games/*`、`/api/*` | 保留现有行为 |
| `play.kacyraho.site/site/*` | 308 → 根域对应路径 |
| `www.kacyraho.site/*` | 301 → 根域，保留 path/query |
| 未知 Host | 404，不进入应用 |
| 根域 + 伪造 `X-Forwarded-Host` | 仍按真实 Host 处理 |
| play + 伪造 `X-Forwarded-Host: kacyraho.site` | 仍为游局 |

---

## 3. 验证结果

### 3.1 Vitest

```text
tests/unit/host-routing.test.ts
16/16 passed
```

覆盖 Host 规范化、未知 Host、`X-Forwarded-Host` 不参与路由、根域 `/` `/projects` `/games`、`/games/`、`/games/*`、`/rooms` 308、`/api` 精确路径、`/site` 保护、play 路由、www、编码路径、trailing slash。

### 3.2 生产 standalone HTTP 验证

使用真实生产构建 + standalone + `Host` 请求头：

```text
92/92 checks passed
```

覆盖：

- 根域六个栏目、YouJu 详情、标题、canonical。
- `/games`、`/games/`、`/games/example` 不重定向到 play。
- `/rooms`、`/enter`、`/register` 308 + query 保留。
- `/api`、`/api/`、`/api/auth/get-session`、`/api/health` 404 且无 Set-Cookie。
- `/site` 内部路径 404；metadata 文件例外。
- favicon、robots、sitemap、`_next` CSS/JS 实际资源 200；不存在资源 404。
- play 原有路由/API/health/rooms 行为。
- play `/site/*` 308；www 301；未知 Host 404；XFH 伪造无效。
- sitemap 使用 `https://kacyraho.site/...`，不含 `/site/`。

### 3.3 浏览器行为

本地生产构建、`site.localhost:3200` / `play.localhost:3200`：

- 站点导航 Home → Projects → Games 正常，URL 不出现 `/site`。
- 浏览器后退/前进正常。
- 标题正确：Home `Kacyraho · Personal Digital Space`；Projects `Projects · Kacyraho`；Games `Games · Kacyraho`。
- 无控制台错误。
- 未配置 Social 链接不生成 `github.com`/`steamcommunity`/`music.163` 外链，三张卡片显示“链接待配置”。
- play 域首页与“进入房间”流程正常。

### 3.4 构建

```text
npm run verify 通过
Vitest 157/157（含 Host routing 16/16）
Proxy (Middleware) 已生成
/site 六个栏目 + YouJu 详情 + sitemap.xml 静态/SSG
```

---

## 4. 未验证

| 项目 | 状态 |
| --- | --- |
| 真实 Caddy / HTTPS / 证书 | 未验证；Caddyfile 未修改，属于 P4-4 |
| VPS / Docker / SSE 反代 | 未验证；未连接 VPS |
| 375px 真机/模拟器截图 | 未做；已实现 640px 媒体查询，但本轮浏览器仅验证桌面宽度 |
| Social 真实链接 | 未提供；显示“链接待配置” |
| 游戏/音乐/Journal 真实内容 | 未提供；显示空状态 |
| P4-1 真实 age | 独立任务，未改变状态 |

---

## 5. 已知风险

- `skipTrailingSlashRedirect` 是全局配置：根域 `/api/` 由 proxy 404，play 域 trailing-slash 308 由 proxy 保留；已补 play `/rooms/`、`/games/example/`、`/enter/`、`/register/`、`/api/` 与 API 子路径的回归测试，修改时必须重跑两个域名。
- 裸 RSC 请求可能被 Next 307 到内部路径；浏览器真实导航已于 Phase 1 验证正常，保留为 HUB-09，P4-4 真实 Caddy 环境复测。
- 真实浏览器客户端导航已验证；裸 `RSC` 请求可能被 Next 307 到内部路径，这是 Next 的 RSC 规范化行为，不代表客户端导航失败，但仍应在 P4-4 Caddy 环境复测。
- 个人站与游局共享 Next 进程；个人站已保持不接数据库/Cookie/平台代码，但后续新增页面仍需遵守边界。
- `/games/example` 暂无个人站详情页，返回个人站 404；不是 play 重定向。未来增加 Games 详情时需保留该归属。

---

## 6. 结论

P4-HUB Phase 1 的 **Host 路由、个人站骨架、Home、Social、Metadata 与静态资源** 已在本地生产构建和浏览器中通过验证，可以进入人工审查。

进入 Phase 2 前，应先确认视觉方向与内容结构；真实 Caddy/HTTPS/SSE 和 VPS 部署仍留到 P4-4，P4-1 真实 age 继续独立推进。
