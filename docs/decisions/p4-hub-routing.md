# P4-HUB Phase 0：个人站与游局双入口路由设计

> 日期：2026-11-25
> 状态：**Phase 0 设计已批准；Phase 1/2 已实现；轨道 A 已部署并通过线上验收（2026-11-26）；Caddyfile、Compose、env 已按双入口更新；P4-1 继续冻结**
> 发布决策：**2026-11-25 轨道 A 决策已冻结：`kacyraho.site` 先公开；`play.kacyraho.site` 暂不开放，Caddy 对 play 全路径统一维护/404。2026-11-26 已部署，play 404 已验证。**
> 架构决策：**方案 B：一个 Next.js 应用，通过 Host 区分个人站与游局**
> 编号决策：**保留 P4-1～P4-6 原定义；个人站使用独立编号 P4-HUB**

---

## 1. 决策与边界

### 1.1 已确认

- `kacyraho.site`：个人站主入口。
- `www.kacyraho.site`：301 到根域。
- `play.kacyraho.site`：游局。
- 个人站与游局共用一个 Next.js 应用、一个 Node 进程。
- 个人站页面以静态内容为主，不依赖数据库、Cookie 和游局认证。
- 游局现有路由、认证、房间、游戏、SSE 路径不变。
- 个人站使用 `P4-HUB` 编号；P4-1 数据安全、P4-2 公网安全、P4-3 可观测性、P4-4 生产部署、P4-5 平台体验、P4-6 数据生命周期保持原定义。

### 1.2 Phase 0 只允许

- 修订设计文档、项目计划和风险清单。
- 补充 Host 路由优先级、Caddy/Next 职责矩阵、测试矩阵。
- 记录阻塞项和待确认事项。

### 1.3 Phase 0 不允许

- 修改应用代码。
- 修改 `Caddyfile`、`docker-compose.yml` 或实际部署配置。
- 修改数据库。
- 连接或操作 VPS。
- 部署、commit、push。

**Phase 0 通过只代表设计通过，不代表 Host 路由已在真实构建或 VPS 上通过测试。**

---

## 2. 域名与路由空间

```text
kacyraho.site
├─ /                     Home（个人站）
├─ /projects             Projects
├─ /projects/[slug]      项目详情
├─ /games                Games
├─ /music                Music
├─ /journal              Journal
├─ /journal/[slug]       日志详情
└─ /about                About

www.kacyraho.site  → 301 → kacyraho.site

play.kacyraho.site
├─ /                    游局首页
├─ /rooms               房间
├─ /rooms/[code]        房间
├─ /games/[gameId]      对局
├─ /enter               登录
├─ /register            注册
└─ /api/*               游局 API / SSE
```

### 2.1 不可违反的约束

1. 根域 `/games` 与 `/games/*` **永远不重定向到 play**。
2. 根域 `/api` 与 `/api/*` 直接 404。
3. play 域保留现有游局路径。
4. 只有 play 域 `/site/*` 才跳转到个人站。
5. 未知 Host 不进入应用。
6. Caddy 与 Next Proxy 的规则必须一致，不能一层允许、一层拒绝。

### 2.2 路由冲突说明

- `kacyraho.site/games` 是个人站 Games 栏目。
- `play.kacyraho.site/games/[gameId]` 是游局对局页面。
- 两者由 Host 隔离，不共享路径空间。
- 当前游局没有 `/games` 列表页；即使以后增加，也只影响 play 域。
- 第一版不设计旧的根域 `/games/[gameId]` 兼容重定向。若未来确有旧链接，必须单独评审精确规则，不能使用 `/games/*` 通配。

---

## 3. Host 信任边界

### 3.1 信任链

```text
Internet
  ↓ 80/443
Caddy（唯一公网入口、TLS、Host allowlist）
  ↓ Docker 内部网络 app:3000
Next.js Proxy
```

- app 的 3000 端口不发布到宿主机。
- Next Proxy 只信任 Caddy 传入的规范化 `Host`。
- **不使用客户端可控的 `X-Forwarded-Host` 选择应用入口。**
- `X-Forwarded-For` 只用于限流/客户端 IP；`TRUST_PROXY=true` 不代表信任任意 Host。
- Caddy 只反代已配置 Host；未知 Host 不进入应用。
- Next Proxy 在生产环境对未知 Host 兜底返回 404/421；不得回落到个人站或游局。
- 本地开发例外：`localhost`、`127.0.0.1`、`site.localhost`、`play.localhost`；生产不启用。

### 3.2 Host 规范化

判断前统一：

- 转小写；
- 去掉端口；
- 去掉末尾点；
- 拒绝空 Host、含非法字符的 Host；
- 只匹配精确 Host，不做后缀匹配或通配匹配。

---

## 4. Host 路由优先级

### 4.1 根域 `kacyraho.site`

按顺序判断，先命中先返回：

| 优先级 | 路径 | 处理 |
| --- | --- | --- |
| 1 | `/api`、`/api/*` | 404，不重定向、不转发、不设置 Cookie |
| 2 | `/_next/*` | 放行 |
| 3 | `/hub/*` | 放行（个人站静态资源） |
| 4 | `/favicon.ico` | rewrite 到 `/site/icon.png` |
| 5 | `/robots.txt` | rewrite 到 `/site/robots.txt` |
| 6 | `/sitemap.xml` | rewrite 到 `/site/sitemap.xml` |
| 7 | `/site`、`/site/*` | 404，不暴露内部命名空间 |
| 8 | `/rooms`、`/rooms/*` | 308 到 play 同路径 + query |
| 9 | `/enter`、`/register` | 308 到 play 同路径 + query |
| 10 | `/games` | rewrite 到 `/site/games`，**绝不重定向** |
| 11 | `/games/*` | rewrite 到 `/site/games/*`，**绝不重定向** |
| 12 | `/` | rewrite 到 `/site` |
| 13 | 其他页面路径 | rewrite 到 `/site/<path>` |

说明：

- `/games` 与 `/games/*` 不进入任何 play 重定向分支。
- `/rooms`、`/enter`、`/register` 不与个人站栏目冲突，保留兼容跳转。
- 重定向使用 308，保留 method 与 query。
- rewrite 保留 query。
- `/api` 404 必须先于任何 rewrite，避免游局认证接口出现在根域。
- Next 默认会在 Proxy 之前对 `/api/`、`/games/` 做 trailing-slash 308；实现必须开启 `skipTrailingSlashRedirect: true`，由 proxy 自己处理。根域 `/api/` 直接 404，play 域保留 trailing-slash 308。

### 4.2 play 域 `play.kacyraho.site`

| 路径 | 处理 |
| --- | --- |
| `/site`、`/site/*` | 308 到根域对应路径（去掉 `/site` 前缀），保留 query |
| `/api/*` | 放行现有游局 API |
| `/api/health` | Caddy 对公网 404；容器内部健康检查直连 app |
| `/rooms`、`/rooms/*` | 放行 |
| `/games/[gameId]` | 放行 |
| `/enter`、`/register` | 放行 |
| `/` | 游局首页 |
| 其他现有路径 | 保持现状 |

### 4.3 `www` 与未知 Host

| Host | 处理 |
| --- | --- |
| `www.kacyraho.site` | Caddy 301 到 `https://kacyraho.site`，保留 path + query |
| `www.play.kacyraho.site` | 不配置；404/TLS 不匹配 |
| 未知 Host（HTTP） | 不进入应用；404 |
| 未知 Host（HTTPS） | TLS 不匹配或 404；不进入应用 |

---

## 5. Caddy / Next.js 职责矩阵

| 层 | 负责 | 不负责 |
| --- | --- | --- |
| Caddy | TLS、HTTP→HTTPS、三个域名入口、`www` 301、未知 Host 拒绝、根域 `/api/*` 404、play `/api/health` 公网 404、安全响应头、反向代理 | 不重定向 `/games`、不做 `/site` rewrite、不判断用户身份 |
| Next `proxy.ts` | Host 规范化、个人站 rewrite、`/site` 内部路径保护、`/rooms`/`/enter`/`/register` 兼容跳转、play `/site` 跳转、favicon/robots/sitemap 映射 | 不做 TLS、不替代认证、不信任 `X-Forwarded-Host` |
| Service 层 | `requireUser`/`requireAdmin`、资源归属、业务规则 | 不依赖 Host 分流做授权 |

### 5.1 一致性要求

- Caddy 根域 `/api/*` 404 与 Next 根域 `/api/*` 404 行为一致。
- Caddy 不配置 `/games` 重定向；Next 也不配置。
- play `/site/*` 跳转只在 Next 实现；Caddy 原样反代。
- 修改任一层规则，必须同步更新本文件与测试矩阵。
- Caddy 配置修改后必须用三个真实域名实测，不只跑 `caddy validate`。

---

## 6. 静态资源契约

### 6.1 根域

| 公开 URL | Next App Router 实现 | 说明 |
| --- | --- | --- |
| `/favicon.ico` | rewrite 到 `/site/icon.png` | 个人站图标 |
| `/site/icon.png` | `public/site/icon.png` | 静态文件，保证精确 URL |
| `/site/robots.txt` | `public/site/robots.txt` | 静态文件，保证精确 URL |
| `/site/sitemap.xml` | `src/app/site/sitemap.ts` | 返回 `MetadataRoute.Sitemap` |
| `/robots.txt` | rewrite 到 `/site/robots.txt` | 不继承游局 |
| `/sitemap.xml` | rewrite 到 `/site/sitemap.xml` | 不继承游局 |
| `/hub/*` | `public/hub/*` | 个人站图片/纹理/静态资源 |

> **图标实现修正**：`src/app/site/icon.png` 属于 Next metadata 文件约定，通常输出为 `/site/icon?<generated>`，不能保证稳定等于 `/site/icon.png`。因此稳定 URL 使用 `public/site/icon.png`；metadata 可以引用 `/site/icon.png`，但不依赖自动生成的 icon 路由。

### 6.2 play 域

| 公开 URL | 实现 |
| --- | --- |
| `/favicon.ico` | 游局现有 `src/app/favicon.ico` |
| `/robots.txt` / `/sitemap.xml` | 游局自有或 404；不与个人站共享 |
| `/_next/*` | 共用构建资源；放行 |
| `/hub/*` | 不需要；可 404 |

### 6.3 实现约束

- `sitemap.ts` 必须输出绝对 URL：`https://kacyraho.site/...`，不能输出 `/site/...`。
- `public/site/robots.txt` 的 Sitemap 指向 `https://kacyraho.site/sitemap.xml`。
- `robots.ts` 只能放在 root `app/` 生成 `/robots.txt`，不能嵌套在 `app/site/` 生成 `/site/robots.txt`；个人站使用 `public/site/robots.txt`。
- `public/site/icon.png` 必须是实际图片文件；不能只写路由表。
- `proxy.ts` matcher 必须覆盖 `/favicon.ico`、`/robots.txt`、`/sitemap.xml`、`/site/icon.png` 等入口；不能像普通页面项目那样把所有 metadata 文件一概排除，否则根域会继承游局或 404。
- 只排除 `/_next/static/*`、`/_next/image/*` 等真正不需要 Host 判断的资源；metadata 路由需要 Host 映射。
- 个人站 layout 必须用绝对标题覆盖游局模板，避免出现 `%s · 游局`。
- `/_next/*` 由同一构建提供；个人站样式不能污染游局主题。
- Phase 1 必须用真实生产构建验证以上 URL 的 200、Content-Type 和内容，不能只靠单元测试。

---

## 7. 认证与 Cookie 边界

- `APP_URL=https://play.kacyraho.site`。
- Better Auth `baseURL`、Origin 校验、登录跳转只使用 play。
- 生产 Cookie 必须 `Secure`、`HttpOnly`、`SameSite=Lax`。
- **不设置 `Domain=.kacyraho.site`**；不启用跨子域 Cookie。
- 根域 `/api/*` 404，不产生 Set-Cookie。
- play 登录后的 Session 只属于 play；根域没有游戏登录态。
- 根域个人站不读取游局 Session，不调用游局 API。
- Host 分流不是身份验证；所有游局 API 继续执行 `requireUser`/`requireAdmin` 和资源归属校验。

---

## 8. 页面与信息架构

| 公开 URL | 页面 | 主要内容 |
| --- | --- | --- |
| `/` | Home | Hero、精选项目、Games/Music、最近日志、Social |
| `/projects` | Projects | YouJu + 其他项目/空状态 |
| `/projects/[slug]` | 项目详情 | 概览、技术栈、功能、架构、状态、截图、链接 |
| `/games` | Games | Steam 入口、精选游戏、短评、设计想法 |
| `/music` | Music | 网易云入口、Music of the Moment、精选曲目、短评 |
| `/journal` | Journal | 分类列表、空状态 |
| `/journal/[slug]` | 日志详情 | 静态正文 |
| `/about` | About | 简介、技术兴趣、完整 Social、公开联系方式 |

- 第一版不设 `/interests`；Games 与 Music 覆盖兴趣。
- Social 固定 GitHub、Steam、网易云音乐。
- 未配置链接显示“链接待配置”，不渲染 `<a>`。
- 不编造项目、账号链接、游戏/音乐收藏、日志或截图。
- YouJu 只写真实状态：开发中 / 部署准备；不写已上线或虚构数据。

---

## 9. 测试矩阵

### 9.1 单元测试（纯路由决策）

输入 `host + pathname + search`，断言决策类型、目标路径、状态码：

| 用例 | 预期 |
| --- | --- |
| `kacyraho.site` + `/` | rewrite `/site` |
| `kacyraho.site` + `/projects` | rewrite `/site/projects` |
| `kacyraho.site` + `/games` | rewrite `/site/games`；不是 redirect |
| `kacyraho.site` + `/games/foo` | rewrite `/site/games/foo`；不是 redirect |
| `kacyraho.site` + `/rooms?x=1` | 308 play `/rooms?x=1` |
| `kacyraho.site` + `/rooms/ABCD?x=1` | 308 play 同路径，query 保留 |
| `kacyraho.site` + `/enter` / `/register` | 308 play |
| `kacyraho.site` + `/api/auth/get-session` | 404；无 rewrite/redirect |
| `kacyraho.site` + `/site/projects` | 404 |
| `kacyraho.site` + `/hub/a.png` | pass |
| `kacyraho.site` + `/favicon.ico` | rewrite `/site/icon.png` |
| `kacyraho.site` + `/robots.txt` / `/sitemap.xml` | rewrite `/site/...` |
| `play.kacyraho.site` + `/site/projects` | 308 根域 `/projects` |
| `play.kacyraho.site` + `/games/abc` | pass；不 rewrite 到个人站 |
| `play.kacyraho.site` + `/api/games/x/stream` | pass |
| `www.kacyraho.site` + `/projects?x=1` | 301 根域 `/projects?x=1` |
| 未知 Host | 404/421；不进入应用 |
| Host 带端口/大写/末尾点 | 规范化后正确匹配 |

### 9.2 真实生产构建 + Caddy 集成测试

必须使用 `output: "standalone"` 的生产构建和 Caddy 实际反代，不使用 `next dev` 结论替代。

**根域：**

- `/`、`/projects`、`/games`、`/music`、`/journal`、`/about` 200，标题/内容属于个人站。
- `/games` 不出现 301/308 到 play。
- `/games/anything` 不出现 play 重定向。
- `/rooms?x=1` → play `/rooms?x=1`。
- `/rooms/ABCD?x=1` → play 同路径，query 保留。
- `/enter` / `/register` → play。
- `/api/*` 404，无 Set-Cookie。
- `/site`、`/site/*` 404。
- `/favicon.ico`、`/robots.txt`、`/sitemap.xml` 返回个人站内容。
- `/_next/*`、`/hub/*` 200，无样式/脚本 404。

**play 域：**

- `/`、`/rooms`、`/games/[gameId]`、`/enter`、`/register` 保持现有行为。
- `/api/auth/*` 正常；Cookie 带 `Secure`、`HttpOnly`、`SameSite=Lax`，无 `Domain`。
- `/api/games/[gameId]/stream` SSE 正常，15 秒心跳，不缓冲。
- `/api/health` 公网 404；容器内部 200。
- `/site`、`/site/*` 308 到根域对应路径。

**www / 未知 Host：**

- `www.kacyraho.site/` 301 根域。
- `www.kacyraho.site/projects?x=1` 301 根域 `/projects?x=1`。
- 未知 Host 不返回应用 HTML。
- 未知 Host HTTPS 不匹配证书或 404。

### 9.3 浏览器行为

- 根域从 `/` 点击 `/projects`、`/games`、`/music`：RSC 导航正常，地址栏不出现 `/site`。
- 根域刷新、前进、后退、直接打开子路径正常。
- play 域从 `/` 进入 `/rooms`、对局页正常。
- 根域 `/games` 客户端导航不会跳到 play。
- 移动端导航和卡片布局正常。
- `prefers-reduced-motion` 下动画降级。

### 9.4 认证边界

- 根域无法通过 `/api` 获取 Session。
- play 登录后根域无游戏 Session。
- 根域没有 Set-Cookie。
- Host 分流不能绕过 `requireUser`/`requireAdmin`。
- 未登录访问 play 房间仍按现有逻辑跳转 `/enter`。

### 9.5 SEO / 元数据

- 根域 `<title>` 为个人站标题，不出现 `%s · 游局`。
- play 域标题仍为游局。
- 根域 canonical 使用 `https://kacyraho.site`。
- 根域 robots/sitemap 使用个人站地址。
- play 域不会返回个人站 sitemap。

---

## 10. Phase 0 验收

- [x] 确认方案 B：一个 Next.js 应用，一个 Node 进程。
- [x] 确认 P4-HUB 独立编号，P4-1～P4-6 保持原定义。
- [x] 根域 `/games` 与 `/games/*` 明确归个人站，永不重定向到 play。
- [x] 根域 `/api/*` 404。
- [x] play 域保留现有路由。
- [x] play `/site/*` 跳转根域。
- [x] 未知 Host 不进入应用。
- [x] Host 信任边界、Host 规范化、`X-Forwarded-Host` 禁用规则已记录。
- [x] Caddy / Next / Service 职责矩阵已记录。
- [x] 静态资源 Next App Router 实现契约已记录。
- [x] 路由、认证、静态资源、RSC、SSE、SEO 测试矩阵已记录。
- [x] 未修改应用代码、Caddyfile、Compose、数据库或 VPS。
- [x] 未 commit / 未 push。

**Phase 0 通过条件：以上设计经负责人确认；Phase 1 才允许写代码和测试。**

---

## 11. 风险与阻塞

| 项目 | 状态 | 影响 | 下一步 |
| --- | --- | --- | --- |
| P4-1 真实 age 验收 | 未完成，独立任务 | 备份不可正式签字 | VPS Docker/tools 就绪后执行真实备份与独立恢复 |
| SSH 公钥 | 已绑定（2026-11-25 负责人确认） | 可安全登录 VPS | 继续确认密码登录禁用 |
| ICP 备案 | 负责人确认已备案（个人，三域名） | 公网服务合规边界 | 上线前核对备案号/页脚展示 |
| 本机 Docker | 已安装 WSL Docker；linux/amd64 镜像已构建并部署 | 不再阻塞 | 保持 Dockerfile/`.dockerignore` 审查 |
| 当前 Caddy/Compose | 已按轨道 A 更新并部署 | 根域个人站、play 404、www 301 已验证 | 后续变更必须双域回归 |
| Host 路由 | Phase 1/2 已实现 | P4-4 真实域名仍需复测 | 真实 Caddy/HTTPS 环境复测 |
| 同进程隔离 | 共用 Node/DB | 个人站误 import 平台代码 | ESLint 边界 + 不接数据库 |
| 静态元数据 | 尚未创建 | favicon/robots/sitemap 可能继承游局 | Phase 1 创建并做 HTTP 验证 |
| RSC 导航 | 浏览器客户端导航已通过；裸 RSC 可能 307 | 客户端跳转可能绕过 rewrite | P4-4 Caddy 环境复测；HUB-09 跟踪 |
| 2GB 内存 | 单 Node + 静态个人站 | 可接受，但需限制 | app 768MB 上限、个人站静态化 |
| 内容真实性 | 链接/项目/文章未提供 | 可能误填假数据 | 空状态；只写真实内容 |

---

## 12. Phase 1 进入条件

1. 本文件经负责人确认。
2. P4-HUB 编号与计划已同步到 `AGENTS.md`、`PROJECT_PLAN.md`、风险清单。
3. 先写 Host 路由单元测试（失败测试），再实现 `src/proxy.ts`。
4. 不修改 P3 引擎、数据库 schema、游局 API/认证路径。
5. 个人站不接数据库、不接第三方 API、不自动播放音乐。
6. 未配置的 Social 链接显示“链接待配置”，不生成假 URL。
7. Caddy/Compose 的实际修改留到 P4-4；Phase 1 只做应用代码与测试。
