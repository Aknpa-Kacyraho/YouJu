# P4-HUB Phase 3.2：轨道 A 发布决策与验收清单

> 日期：2026-11-25
> 状态：**轨道 A 已部署并通过线上验收（2026-11-26）；`kacyraho.site` 个人站、play 全路径 404；P4-1 继续冻结；未 commit / push**
> 目标：以最小公开面发布 `kacyraho.site`，让 `play.kacyraho.site` 对所有路径统一不可用，并保留 P4-1 等既有 S0 门禁
> 依据：`PROJECT_PLAN.md`、`docs/decisions/p4-risk-register.md`、`docs/decisions/p4-4-vps-deployment-plan.md`、`docs/decisions/p4-hub-routing.md`、`docs/verification/p4-1-acceptance.md`、当前 `Caddyfile` / `docker-compose.yml` / `deploy/youju.env.example`

---

## 0. 决策记录

2026-11-25，负责人确认采用 **轨道 A**，决策报告级验收通过并冻结：

- `kacyraho.site`：个人站公开，只提供只读内容。
- `play.kacyraho.site`：暂不开放；Caddy 对所有路径统一返回维护页或 404，不代理到应用。
- YouJu：保持 `In Development`，不提供在线体验链接。
- 轨道 B（游局公开）：暂缓，等待 P4-1～P4-4 对应门禁。

这次决策只确定发布范围，不构成部署授权。

### 决策差异

| 项目 | 决策前 | 决策后 |
| --- | --- | --- |
| 发布轨道 | A / B 待确认 | **采用 A** |
| play 处理 | 维护页/404，或暂不配置站点块 | **Caddy 对所有路径统一维护/404，不能仅隐藏入口** |
| 发布门禁 | 按双入口全量列出 | **收敛为个人站最小发布面；B 门禁保留为后续** |
| P4-1 真实 age | S0 | **仍为 S0，不豁免** |
| `Opencode.pem` | 真实私钥待处置 | **服务器登录私钥；移出/保护/暴露核验为硬门禁，轮换按暴露结论决定** |
| 代码/配置 | 未改 | **仍未改** |

---

## 1. 轨道 A 范围

### 1.1 公开面

只公开：

```text
https://kacyraho.site/
https://kacyraho.site/projects
https://kacyraho.site/projects/youju
https://kacyraho.site/games
https://kacyraho.site/music
https://kacyraho.site/journal
https://kacyraho.site/about
https://kacyraho.site/sitemap.xml
https://kacyraho.site/robots.txt
https://kacyraho.site/hub/*
https://kacyraho.site/site/icon.png
```

要求：

- 7 个页面、图片、sitemap、robots 正常。
- 根域 `/api/*` 一律 404，不产生 `Set-Cookie`。
- 根域没有游局登录态、房间入口、游戏路由或 SSE。
- `www.kacyraho.site` 301 到 `https://kacyraho.site`。
- 未知 Host 404，不进入应用。

### 1.2 play 关闭面

`play.kacyraho.site` 必须对所有路径统一关闭：

```text
/
/api/*
/rooms
/rooms/*
/enter
/register
/games/*
/_next/*
/site/*
以及任意其他路径
```

要求：

- Caddy 对 play 站点块直接返回统一维护页或统一 404。
- 实现时二选一：统一 503 维护页（推荐，可带 `Retry-After`）或统一 404；不得按路径混用。
- **不配置 `reverse_proxy app:3000`**，应用不接收 play 请求。
- 所有路径使用同一种策略；不能首页 503、API 404、房间页又代理到应用。
- 不产生游局 Cookie、SSE、登录跳转或任何应用响应头。
- 不能只隐藏“在线体验”按钮而让 play 实际可访问。
- 不能通过 `X-Forwarded-Host`、直连 3000、`/site/*`、`/_next/*` 等路径绕过。
- 若 play DNS 仍指向 VPS，必须有上述 Caddy 关闭块；若 play DNS 不配置，也不能留下会代理应用的旧站点块。

### 1.3 YouJu 展示

- 项目页保持 `In Development`。
- `repoUrl` 继续为 `null`，或只在仓库满足公开条件后填写。
- `demoUrl` 继续为 `null`，文案保持「在线体验 · 部署后开放」。
- 不把开发地址、IP、端口写成体验链接。

### 1.4 明确不做

- 不开放游局注册、游客、房间、游戏或 API。
- 不为了发布补 Games 收藏、Journal 文章或 About 自我介绍。
- 不改 UI、视觉、文案或布局。
- 不因轨道 A 而删除轨道 B 的安全门禁。
- 不部署、不改 Caddy/Compose/env、不改 DNS、不连接 VPS。

---

## 2. 个人站最小发布门禁

轨道 A 仍需以下门禁；状态为“未完成”的项不能上线。

| 优先级 | 门禁 | 轨道 A 要求 | 当前状态 |
| --- | --- | --- | --- |
| S0 | ICP | 根域公开服务合规条件确认 | 负责人确认通过：个人主体，三域名已备案，状态正常；未独立核验官方系统 |
| S0 | DNSPod 根域 / www / play | 显式记录指向正确入口 | 负责人确认通过：A=106.55.31.152，无泛解析/其他记录 |
| S0 | 80/443 | 根域可达；3000 不暴露 | 当前探测失败（000） |
| S0 | SSH | 服务器登录密钥绑定；密码登录禁用 | 负责人确认密钥已绑定 |
| S0 | `Opencode.pem` | 移出、保护权限、核验暴露/绑定；如曾暴露则撤销/轮换 | 负责人确认完成：已移出、副本检查无问题、已绑定；轮换暂不要求 |
| S0 | P4-1 真实 age | 真实备份 + 独立恢复 + 失败注入 | **下一项**；仅本地 31/31 |
| S0 | P4-2 公开面安全 | HTTPS/HSTS/安全头、根域无 API/Cookie、Host 隔离 | 未实测 |
| S0 | P4-4 个人站配置 | 根域站点 + play 统一维护/404 + www 301 | 配置仍为旧方案 |
| S1 | P4-3 最低可观测性 | uptime、HTTPS、错误日志、备份失败可见 | 未完成 |

### 2.1 P4-1 不豁免

P4-1 真实 age/VPS 验收仍是 S0：

- 本地 31/31 使用测试替身，不等于正式验收。
- 真实 `.db.gz.age`、`.sha256`、`.meta.json`、离线副本、独立恢复、`SETTLING → LOCKED`、错误私钥/损坏备份失败注入，仍必须完成。
- 个人站是只读页面，但不能据此跳过共享部署的数据安全门禁。

### 2.2 P4-2 范围

轨道 A 必需的公开面安全：

- HTTPS 证书有效，HTTP → HTTPS，HSTS。
- 根域安全响应头；CSP 可按 P4-2 计划推进。
- 根域 `/api/*` 404；根域无 Cookie。
- Host 隔离；play 不代理应用。
- 生产 Source Map 关闭；错误页脱敏。

以下项目在轨道 A 下没有公开攻击面，但**不豁免**，轨道 B 必须完成：

- 管理员 TOTP/恢复码。
- 生产 Session Cookie 的 `Secure` 实测（play 登录面未开放）。
- Secret 轮换演练。
- 管理员高风险操作重认证。

这不是把上述项目从 S0 移除。只要 play、管理面或其他认证入口变为可访问，它们立即恢复为轨道 A 的硬门禁，轨道 A 随之暂停。

### 2.3 P4-3 范围

轨道 A 最低要求：

- HTTPS 与根域可用性监控。
- 5xx/启动失败/磁盘/备份失败至少有一种可见告警。
- 日志不记录 secret、Cookie、完整 state 或聊天正文。
- 部署与回滚步骤可执行。

完整结构化日志、扩展健康检查、维护模式、SSE 指标与压测保留为轨道 B 门禁。

---

## 3. 公开面 readiness

| 项目 | 现状 | 轨道 A 结论 |
| --- | --- | --- |
| 内容 | Home / Projects / YouJu / Music / About 就绪；Games / Journal 为空状态 | 通过 |
| SEO | 7 页 title/description/canonical/OG/sitemap/robots 已验证 | 通过 |
| 图片 | 3 张 YouJu 截图，alt/尺寸/懒加载正常 | 通过 |
| Social | GitHub / Steam / 网易云，均为真实地址 | 通过 |
| YouJu 仓库 | 未发现公开仓库 | 轨道 A 不阻塞；B 再处理 |
| YouJu 在线体验 | 未部署 | 轨道 A 不启用；B 再处理 |
| `kacyraho.site` / `www` DNS | 负责人确认：A=106.55.31.152，无泛解析/其他记录 | 负责人确认通过 |
| `play.kacyraho.site` DNS | 负责人确认：A=106.55.31.152；轨道 A 仍须 Caddy 统一关闭 | 负责人确认通过 |
| 80/443 | 2026-11-25 本机探测均失败（000） | 阻塞 |
| ICP | 负责人确认：个人主体，三域名已备案，状态正常 | 负责人确认通过；未独立核验官方系统 |
| SSH / `Opencode.pem` | 负责人确认：密钥已绑定；私钥已移出、副本检查无问题 | 负责人确认完成 |
| 本机 Docker/buildx | 已安装：WSL 内 Docker Engine 29.1.3 / Buildx 0.30.1 | 通过；tools 镜像已构建，本机真实 age 31/31（两次）且恢复演练通过 |
| Caddy / Compose / env | 根域旧方案 | 阻塞个人站部署 |

> 负责人确认不等于独立核验；80/443 当前不可达，DNS 记录正确也不等于 HTTPS/服务已开放。

---

## 4. P4-4 个人站部署清单

### 4.1 前置条件

- [x] ICP 负责人确认已备案（个人，三域名，状态正常）。
- [x] 80/443 安全组与 UFW 放通；3000 不暴露。
- [x] `kacyraho.site`、`www.kacyraho.site`、`play.kacyraho.site` 记录已由负责人确认；`play` 的维护/404 处置方式已确定。
- [ ] SSH 使用已核验的服务器登录密钥；密码登录禁用（已用密钥登录，密码登录未核验）。
- [x] `Opencode.pem` 已移出/保护、副本核验完成、腾讯云已绑定（负责人确认）；轮换暂不要求。
- [x] 本机 Docker/buildx 可用；linux/amd64 镜像已构建。
- [ ] age 公钥/私钥、离线副本目标、告警 webhook 已确定（P4-1 冻结）。
- [x] `BETTER_AUTH_SECRET` 已生成；`.env` 600；数据库/备份不在镜像。
- [x] 仓库 secret scan 通过；无 `.env`、数据库、私钥进入镜像/发布包。

### 4.2 配置增量

- [x] 根域 Caddy 站点块：反代 app，安全头，SSE 不缓冲。
- [x] play 站点块：**统一维护/404，不反代 app**，覆盖所有路径。
- [x] `www` 301 到根域。
- [x] 根域 `/api/*` 404；play `/api/health` 等所有 API 也不可达。
- [x] `SITE_HOST=kacyraho.site`、`WWW_HOST=www.kacyraho.site`、`PLAY_HOST=play.kacyraho.site`。
- [x] `SITE_ORIGIN=https://kacyraho.site`、`PLAY_ORIGIN=https://play.kacyraho.site`。
- [x] `APP_URL=https://play.kacyraho.site`；`SITE_URL=https://kacyraho.site`。
- [x] `TRUST_PROXY=true`；Cookie host-only；不设置 `Domain=.kacyraho.site`（登录面未开放，Cookie 未在线验证）。
- [x] `ENABLE_ENGINE_FIXTURE=false`、`ENABLE_PERSISTENT_FIXTURE=false`。
- [x] migrate/backup 挂载 `data` / `backups`；首次空库迁移跳过备份（P4-1 冻结）。

### 4.3 部署与验收

> 线上验收记录：`docs/verification/p4-hub-track-a-deployment-acceptance.md`

- [x] 本地构建 runner/tools 镜像；传输或 registry；VPS 不执行 `next build`。
- [x] 首次迁移成功；数据/备份卷持久化；app/caddy healthy。
- [x] HTTPS 证书有效；HTTP → HTTPS；HSTS。
- [x] 根域 7 页、图片、sitemap、robots 正常。
- [x] 根域 `/games` 不跳 play；根域 `/api/*` 404；根域无 `Set-Cookie`。
- [x] play 全路径统一维护/404；无应用响应、无 Cookie、无 SSE、无登录跳转。
- [x] www 301 根域；未知 Host 不进入应用（HTTPS 为 TLS 不匹配/不可用）。
- [ ] RSC 导航、刷新、前进/后退正常；HUB-09 裸 RSC 复测（导航/后退/前进已通过，裸 RSC 未复测）。
- [ ] 进程重启后数据完整；遗留 SETTLING → LOCKED，不自动 apply。
- [ ] 真实 age 备份 + 独立恢复 + 业务 smoke + 失败注入（P4-1 冻结）。
- [ ] 日志无 secret；错误页无堆栈/SQL/路径；备份失败可见（app 日志无 error，完整审计未做）。
- [ ] 上一版本镜像与回滚步骤可用（首次部署，无上一版本）。

### 4.4 发布签署

- [x] ICP / DNS / 80·443 完成；SSH 密钥登录已验证（密码登录未核验）。
- [x] `Opencode.pem` 硬门禁关闭。
- [ ] P4-1 真实 age/VPS 验收签署。
- [ ] P4-2 公开面安全项完成。
- [ ] P4-3 最低可观测性完成。
- [x] P4-4 个人站检查全通过（线上验收记录见 `docs/verification/p4-hub-track-a-deployment-acceptance.md`）。
- [x] 内容冻结，无假链接。
- [x] 负责人确认轨道 A 上线窗口。

---

## 5. `Opencode.pem` 硬门禁

2026-11-25 负责人确认：该文件是**服务器登录/后台控制台私钥**。

身份确认状态：

- [x] 身份确认：服务器登录/后台控制台私钥。
- [ ] 移出、权限保护、暴露核验、绑定状态确认：未完成。

**身份已确认不等于已经泄露。** 是否轮换取决于暴露结论，不因“它是私钥”而强制轮换。

本仓库核查：

- 未被 Git 跟踪。
- 未进入 2 个提交的历史。
- 无 remote/upstream。
- 未出现在 `.next/standalone`、`public`、`deploy`、`data`、`backups`。
- `.gitignore` / `.dockerignore` 已排除 `*.pem`、`*.key`、`Opencode.pem`。

发布前必须完成（无论是否轮换）：

- [ ] 把私钥移出项目目录，放到受限位置；不进入 Git、镜像、备份或发布包。
- [ ] 保护文件权限；不复制到聊天、云盘或不可信介质。
- [ ] 核对 Git 历史、构建产物、备份、聊天与云盘，确认没有副本。
- [ ] 在腾讯云控制台确认它是否已绑定到实例/密钥对，并核对公钥指纹。
- [ ] 记录来源、生成时间、用途和保管人；不记录私钥内容。

轮换条件：

- **从未提交、上传、共享或暴露给不可信方**：完成移出、权限保护、历史/副本核验后，可以不强制轮换；继续使用或主动换新作为加固均可。
- **曾提交、上传、共享、暴露，或无法排除**：撤销旧公钥授权并轮换；已绑定时先用网页控制台/OrcaTerm 添加新公钥、测试新登录，再移除旧公钥。
- **未绑定且从未暴露**：可在移出/保护后绑定使用；若希望加固，可生成新密钥替代。
- **已绑定且从未暴露**：可保留，但必须确认权限、指纹和副本范围；一旦发现暴露迹象，立即轮换。

硬门禁关闭条件：移出、权限保护、副本/历史核验、绑定状态确认均完成；如曾暴露或无法排除，轮换也已完成。

在处置完成前，**不得用于 SSH，不得绑定公钥，不得公开发布**。

---

## 6. 后续轨道 B

轨道 B 暂缓，以下门禁保留，不因轨道 A 删除：

- P4-1 真实 age/VPS 验收。
- P4-2 完整 HTTPS/Secure Cookie/TOTP/CSP/Secret 轮换。
- P4-3 完整结构化日志、健康检查、告警、维护模式。
- P4-4 双入口 play 正常反代、SSE、5 连接短测、重启恢复。
- YouJu 仓库公开条件与在线体验链接。
- Games/Journal 内容仍按既有决定，不为了 B 补假内容。

---

## 7. 顺序

```text
Phase 3.1 内容冻结（已完成）
  ↓
Phase 3.2 采用轨道 A（本文件）
  ↓
ICP / DNSPod / SSH / Docker / Opencode.pem
  ↓
P4-1 真实 age/VPS 验收
  ↓
P4-2 公开面安全（HTTPS/HSTS/headers/host 隔离）
  ↓
P4-3 最低可观测性
  ↓
P4-4 根域站点 + play 统一维护/404
  ↓
个人站公开发布
  ↓
轨道 B：游局全量门禁（后续）
```

P4-1 与 P4-2 可部分并行，但都必须在真实域名/真实 VPS 上复验，不能用本地替身代替。

---

## 8. 需要负责人确认/提供

1. P4-1 真实 age 执行环境与授权：VPS Docker/tools 镜像、age 密钥、异地目标、告警 webhook。
2. 本机 Docker/buildx 环境；linux/amd64 镜像构建。
3. P4-3 最低可观测性方案。
4. 轨道 B 的 TOTP 库与恢复码策略（A 暂不需要公开管理面）。
5. YouJu 仓库是否公开；公开前 secret scan 与清理。
6. 个人站上线窗口与回滚联系人。

---

## 9. 发布前环境核验（进行中）

状态：未获部署授权；只做核验，不修改配置，不连接 VPS（除负责人明确授权）。

当前进度：ICP、DNSPod、SSH / `Opencode.pem` 已按负责人确认记录；P4-1 真实 age 为下一项。

### 9.1 ICP

- [x] 负责人确认已备案，控制台状态正常。
- [x] 主体类型：个人。
- [x] `kacyraho.site`、`www`、`play` 均完成备案相关手续。
- [ ] 官方系统独立核验：本轮未做，记录口径为“负责人确认通过”。
- [ ] 页脚备案号展示要求：上线前确认；如需要，补 footer + 工信部链接（代码改动另行授权）。

#### ICP 核验记录

| 字段 | 结果 |
| --- | --- |
| 备案状态 | 已备案（负责人确认，状态正常） |
| 备案号 | 未提供；本轮不要求 |
| 主体类型 | 个人 |
| 主体与域名持有者一致 | 负责人确认已办理完成；本轮未单独核验 |
| 覆盖域名 | `kacyraho.site` / `www` / `play` 均已包含（负责人确认） |
| 网站性质/服务范围 | 个人站/域名备案完成；游戏或交互服务的额外资质未在本轮确认；轨道 A 只公开个人站 |
| 最近核验日期与来源 | 2026-11-25；负责人确认（腾讯云备案控制台），未提供截图或备案号 |
| 页脚备案号展示 | 上线前确认；如需要，补 footer + 工信部链接（代码改动另行授权） |

结论：**负责人确认通过**；不声称已独立查询官方系统。轨道 A 只公开个人站，游戏/交互服务不在本轮范围。

### 9.2 DNSPod

- [x] 根域 A 记录：`106.55.31.152`（负责人确认）。
- [x] `www` A 记录：`106.55.31.152`（负责人确认）。
- [x] `play` A 记录：`106.55.31.152`（负责人确认）。
- [x] 解析状态正常；截图完整列表中没有泛解析或其他记录（负责人确认）。
- [ ] 80/443 与 HTTPS：独立门禁，尚未完成。

记录日期与来源：2026-11-25，负责人确认；未保存截图。

结论：**DNS 配置按负责人确认通过**。这不证明 VPS 的 80/443 已开放，也不证明 HTTPS 已配置。

### 9.3 SSH / 密钥

- [x] `Opencode.pem` 已移出项目目录。
- [x] Git 历史、构建产物、备份、聊天、云盘副本检查：负责人确认无问题。
- [x] 腾讯云控制台：密钥已绑定到服务器。
- [x] 文件权限保护：负责人按“已完成”记录；本轮未独立核验。
- [x] 轮换结论：未发现必须轮换的暴露证据；本轮不要求轮换。

结论：**负责人确认完成**。如未来发现提交、上传、共享或不可信副本，按暴露处理：撤销旧公钥并轮换。

禁止：未经授权连接 VPS；不读取、复制或回显私钥内容。

### 9.4 P4-1 真实 age

- [x] 本机 `youju-tools:0.1.0` 内真实 age / age-keygen 1.1.1。
- [x] 本机真实 age 测试套件 31/31，`external-age`。
- [ ] VPS 上生产备份与 tools 容器运行。
- [ ] 真实离线副本、独立机器恢复、失败注入（VPS 生产数据）。
- 当前：本机真实 age 31/31（复验）且本机恢复演练通过；生产 identity 已生成并本地验证；未接入 VPS；VPS/真实电脑离线副本/独立恢复未验收。
- 执行清单：`docs/verification/p4-1-real-age-execution-checklist.md`（准备阶段，未执行）。

### 9.5 P4-1 准备阶段（本机 WSL2 + Docker Engine）

构建方案：**本机 Windows 11 + WSL2 Ubuntu 26.04（VHDX 在 D:）+ WSL 内 Docker Engine；未安装 Docker Desktop；VPS 暂不安装 Docker。**

| 阶段 | 工作 | 当前状态 |
| --- | --- | --- |
| A | 本机 WSL2 + Docker Engine 构建环境 | **已安装并完成真实 age 验证**：WSL 3.0.1、Ubuntu 26.04、Docker Engine 29.1.3、Buildx 0.30.1；`youju-tools:0.1.0` 内 age 1.1.1；本机验收 31/31 两次（`external-age`），本机恢复演练通过 |
| B | age 密钥保管、离线副本、告警 webhook | 方案 B（简化）已确定：生产 identity 已生成并本地验证（2026-11-26）；未接入 VPS；单份电脑加密备份副本待建立；本机测试备份恢复演练已通过（31/31）；多 recipient / 轮换 7/7 作为未来 C 参考；P4 轻量生产标准已冻结（不采购对象存储；飞书告警可选或每周人工检查；同地点风险已记录）；镜像 digest 上游核对通过 |
| C | VPS Docker 环境、tools 镜像交付、真实备份/恢复 | 未执行 |

2026-11-26 实际环境：

- Windows 11 Build 26300；约 16GB 内存；C: 可用约 50GB；D: 可用约 290GB。
- WSL 3.0.1.0；Ubuntu 26.04.1 LTS；`wsl -l -v` 显示 VERSION 2。
- Ubuntu VHDX 位于 `D:\WSL\Ubuntu-26.04\ext4.vhdx`；Docker 数据在 WSL VHDX 内，也在 D:。
- Docker Engine 29.1.3、Compose 2.40.3、Buildx 0.30.1；`hello-world` 成功。
- `youju-tools:0.1.0` 构建成功；容器内 age / age-keygen 1.1.1。
- 本机真实 age 测试套件 31/31 通过，`encryptionMode=external-age`。
- 未安装 Docker Desktop；C: 仅保留 WSL 运行时等小体积文件。
- Docker Hub 直连被拒，已配置 DaoCloud 等 registry mirror；构建使用镜像源。
- 仓库没有 `.github/workflows`；没有 remote/upstream。
- 工作区 128 项未提交变更保持原样，不清理、不重置、不提交。

安装与验证记录：`docs/verification/wsl2-docker-local-build-environment.md`。

冻结边界：

- 不安装 VPS Docker。
- 不连接 VPS。
- 本机 tools 镜像已构建；镜像传输 VPS 未执行。
- 不执行备份/恢复。
- tools 镜像真实 age 已验证；先批准密钥/异地/告警方案，再分别授权。

需要负责人决策/提供：

- 确认单份电脑离线副本与首次恢复演练；如未来有第二物理位置或明确需求，再评估增加副本或升级 C。
- 离线副本目标；告警 webhook。
- 基础镜像 digest 固定已原则批准，待代码实现授权。
- VPS 执行范围与授权时点。

### 9.6 退出条件

- ICP、DNSPod、SSH / 密钥已有负责人确认结论；P4-1 本地真实 age 已通过，VPS/离线副本/独立恢复仍需证据。
- P4-1 准备阶段 A 已完成；B/C 待确认/执行。
- 80/443、HTTPS、Caddy 个人站配置仍未完成。
- 未满足前不制定/执行部署，不修改 Caddy。
- 结果记录到本文件或独立验证报告。

---

## 10. 本轮边界与验收

- 仅修改文档；未修改代码、Caddy、Compose、env、数据库、认证或 VPS。
- 未连接 VPS；未执行 DNS/ICP/SSH 操作。
- 未读取、复制、移动或删除 `Opencode.pem`。
- 未部署、未 commit、未 push。
- 变更文件：
  - `docs/decisions/p4-hub-phase-3-2-release-readiness.md`
  - `AGENTS.md`
  - `PROJECT_PLAN.md`
  - `README.md`
  - `docs/decisions/p4-hub-content-plan.md`
  - `docs/decisions/p4-hub-routing.md`
  - `docs/decisions/p4-4-vps-deployment-plan.md`
  - `docs/decisions/p4-1-production-key-management.md`
  - `docs/decisions/p4-1-production-infrastructure-selection.md`
  - `docs/decisions/p4-lightweight-production-standard.md`
  - `docs/verification/p4-1-acceptance.md`
  - `docs/verification/p4-1-real-age-execution-checklist.md`
  - `docs/verification/p4-1-real-age-local-acceptance.md`
  - `docs/verification/p4-1-real-age-local-evidence.json`
  - `docs/verification/p4-1-image-provenance-verification.md`
  - `docs/verification/p4-1-multi-recipient-check.md`
  - `docs/verification/wsl2-docker-local-build-environment.md`
  - `docs/verification/p4-4-1-acceptance.md`
- 决策收敛检查：
  - [x] 轨道 A 已写入文档并冻结。
  - [x] 发布门禁收敛为个人站最小面。
  - [x] P4-1 真实 age 保留为 S0。
  - [x] play 全路径统一维护/404 写入硬性要求。
  - [x] `Opencode.pem` 已记录为服务器登录私钥；移出/副本/绑定完成，轮换暂不要求。
  - [x] 轨道 B 门禁保留，未豁免。
  - [x] 发布前环境核验清单已建立（ICP / DNSPod / SSH / P4-1）。
  - [x] ICP / DNSPod / SSH 已记录负责人确认结论。
  - [x] P4-1 执行清单与本机 WSL2 + Docker Engine 方案已记录。
  - [x] 本机 WSL2 + Docker Engine 已安装；tools 镜像已构建（age 1.1.1）。
  - [x] 本机真实 age 测试套件 31/31 两次（`external-age`）；本机测试备份恢复演练通过。
  - [x] 多 recipient / 轮换 / 异地取回本机 7/7。
  - [x] P4 轻量生产标准已冻结（不采购对象存储；单份电脑离线副本；飞书告警可选或每周人工检查；同地点风险已记录）。
  - [x] 基础镜像 digest 上游核对一致；Dockerfile 未改。
  - [x] 生产 identity 已生成并本地验证（2026-11-26）；未接入 VPS；真实电脑加密备份副本待建立。
  - [ ] P4-1 VPS/真实电脑离线副本/独立机器恢复待验收。
