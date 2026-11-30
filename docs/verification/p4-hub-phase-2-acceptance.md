# P4-HUB Phase 2 验收报告：内容结构与响应式

> 后续变更：Phase 2 的卡片/文案已按 `docs/decisions/p4-hub-visual-language.md` 集中重构；本报告保留为功能与内容基线，视觉实现见 `docs/verification/p4-hub-visual-language-implementation.md`。
>
> 日期：2026-11-25
> 状态：**本地实现与生产构建验证通过，等待审查；未部署、未修改 Caddy/Compose/数据库/VPS**
> 范围：Projects、Games、Music、Journal、About 内容结构；YouJu 项目详情；Social 展示；375/640/桌面响应式
> 不包含：真实 Caddy/HTTPS/SSE、VPS 部署、真实 Social 链接、真实游戏/音乐/日志内容

---

## 1. 交付内容

### Projects

- YouJu 详情新增 `Architecture` 与 `Development status`：
  - App Router/RSC、Prisma 7 + SQLite WAL、SSE 信号、纯函数规则。
  - 房间/认证、快速游戏、长期结算、VPS/真实 age 验收状态。
- 项目列表与详情仍只展示真实数据；其他项目为空状态。

### Games

- Steam 入口卡片（未配置显示“链接待配置”）。
- `Favorites`、`Game notes`、`Design thoughts` 结构。
- 不接 Steam API，不自动展示在线状态/时长。

### Music

- 网易云音乐入口卡片（未配置显示“链接待配置”）。
- `Music of the Moment`、`Selected tracks & albums`、`Listening notes` 结构。
- 不抓取网易云数据、不自动播放。

### Journal

- 分类：Dev / Games / Music / Art / Life。
- 列表、详情、空状态；无真实文章时不生成占位文章。

### About

- 个人介绍、Current focus、Interests、完整 Social、Contact。
- 未提供公开联系方式时只显示说明，不生成假邮箱。
- 明确不展示真实姓名、学校、住址、电话号码。

### 其他

- `docs/decisions/p4-hub-routing.md` 更新 robots 单一实现与 `skipTrailingSlashRedirect` 说明。
- `eslint.config.mjs` / `tsconfig.json` 忽略 `.tmp`，避免 Edge 临时 profile 被 lint/typecheck 扫描。
- `docs/decisions/p4-risk-register.md` 新增 HUB-09（裸 RSC 307）。

---

## 2. 技术事项修正

### robots.txt 单一实现

- `src/app/site/robots.ts` 不存在。
- `public/site/robots.txt` 是唯一权威实现。
- 生产 HTTP 验证 `/site/robots.txt` 与 `/robots.txt` 均为 200，内容为：
  - `User-Agent: *`
  - `Allow: /`
  - `Sitemap: https://kacyraho.site/sitemap.xml`
- 原因：Next 的 `robots.ts` 只能放在 root `app/` 生成 `/robots.txt`；嵌套 `app/site/robots.ts` 不会生成 `/site/robots.txt`。

### skipTrailingSlashRedirect 全局影响

新增/确认 play 域回归：

| 请求 | 结果 |
| --- | --- |
| `/rooms/` | 308 → `/rooms` |
| `/games/example/` | 308 → `/games/example` |
| `/enter/` | 308 → `/enter` |
| `/register/` | 308 → `/register` |
| `/api/` | 308 → `/api` |
| `/api/auth/get-session/` | 308 → `/api/auth/get-session` |

根域 `/api/` 仍直接 404。真实 Caddy 环境仍需 P4-4 复测。

### 裸 RSC 307

- 裸 `RSC` 请求可能被 Next 307 到内部 `/site` 路径。
- 浏览器真实客户端导航已验证正常；保留为 HUB-09，P4-4 Caddy 环境继续观察。
- Phase 2 不将其视为阻塞项，也不从风险记录删除。

---

## 3. 验证结果

### 3.1 完整验证

```text
npm run verify 通过
Vitest 157/157
Next build 通过
Proxy (Middleware) 已生成
```

### 3.2 Host 路由回归

- 单元测试 16/16（含新增 play trailing/API 断言）。
- 生产 standalone HTTP 关键检查 15/15：
  - 根域 `/` 200、`/games` 200、`/games/` 200、`/api/` 404、`/rooms?x=1` 308、robots/sitemap 200。
  - play `/rooms/`、`/games/example/`、`/enter/`、`/register/`、`/api/`、`/api/auth/get-session/` 均 308 到无 trailing 对应路径。
  - 未知 Host 404；www 301。
- Phase 1 的 92/92 HTTP 矩阵仍作为路由回归基线。

### 3.3 响应式

使用 375px iframe + 生产构建逐页检查：

| 页面 | innerWidth | scrollWidth | 结果 |
| --- | --- | --- | --- |
| `/` | 375 | 360 | 无水平溢出 |
| `/projects` | 375 | 360 | 无水平溢出 |
| `/projects/youju` | 375 | 360 | 无水平溢出 |
| `/games` | 375 | 360 | 无水平溢出 |
| `/music` | 375 | 360 | 无水平溢出 |
| `/journal` | 375 | 360 | 无水平溢出 |
| `/about` | 375 | 360 | 无水平溢出 |

- 640px 与 1280px 生产构建截图已检查，单列/双列布局正常。
- 375px 导航、Hero、卡片、按钮均可见；移动端 Hero 轨道在文案前，文案正常换行。

### 3.4 浏览器内容验证

- `/projects` → YouJu 详情：标题、Architecture、Development status 可见，无控制台错误。
- `/about`：Interests、Contact、3 张 Social 卡片可见。
- 未配置 Social 不生成假外链。

---

## 4. 未验证

| 项目 | 状态 |
| --- | --- |
| 真实 Caddy / HTTPS / 证书 | 未验证；属于 P4-4 |
| VPS / Docker / SSE 反代 | 未验证 |
| 375px 真实手机 | 未做；使用 375px iframe 做布局检查 |
| Social 真实链接 | 未提供 |
| 游戏/音乐/Journal 真实内容 | 未提供；保持空状态 |
| P4-1 真实 age | 独立任务，未改变状态 |

---

## 5. 已知风险

- HUB-09：裸 RSC 请求可能 307 到内部路径；浏览器导航正常，P4-4 复测。
- `skipTrailingSlashRedirect` 全局生效；play 域行为已补测试，但真实 Caddy 下仍需复测。
- 个人站与游局共享进程；个人站仍不接数据库/Cookie/平台代码。
- 内容页目前以结构和空状态为主，真实内容需站点所有者提供。
- 未配置 Social 的卡片不是可点击链接；填入真实 URL 后才变成外链。

---

## 6. 结论

P4-HUB Phase 2 的本地内容结构、生产构建、Host 回归和响应式检查完成，等待审查。

未修改 P3 引擎、数据库、游局 API/认证、Caddy/Compose/VPS；未部署、未 commit、未 push。真实 Caddy/HTTPS/SSE 与 VPS 验收继续留在 P4-4。
