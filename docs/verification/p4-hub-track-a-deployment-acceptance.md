# P4-HUB 轨道 A 个人站部署验收

> 日期：2026-11-26
> 状态：**个人站 `kacyraho.site` 已部署并通过线上验收；play 全路径 404；P4-1 继续冻结；未 commit / push**
> 范围：个人站轨道 A、HTTPS、双 Host 隔离、静态页面与资源、基础回滚准备
> 不包含：P4-1 生产备份、游局公开、数据库迁移旧数据、额外服务或费用

---

## 1. 部署环境

| 项目 | 值 |
| --- | --- |
| 实例 | 腾讯云 Lighthouse `Ubuntu-DKsQ`，广州，2 vCPU / 2GB / 50GB |
| 公网 IPv4 | `106.55.31.152` |
| 系统 | Ubuntu 26.04 LTS |
| Docker | 29.1.3 |
| Docker Compose | 2.40.3 |
| 应用镜像 | `youju:0.1.0`（424MB；导出包 SHA-256 `7ef4fc47...e14a0`） |
| 工具镜像 | `youju-tools:0.1.0`（2.12GB；导出包 SHA-256 `b5be8d64...14a66`） |
| Caddy | `caddy:2.11.9-alpine`（导出包 SHA-256 `543c9b55...bf27a`） |
| 运行目录 | `/opt/youju` |
| 数据库 | 全新空库；首次迁移应用 8 个 migration |
| P4-1 | 未接入；`BACKUP_AGE_RECIPIENT` 为空；首次迁移跳过备份 |

## 2. 配置

- `Caddyfile`：根域反代个人站；play 全路径 `respond 404`，不反代 app；www 301 到根域。
- `docker-compose.yml`：Caddy 注入 `YOUJU_PLAY_DOMAIN`；app 保持仅 `expose 3000`。
- `.env`：权限 `600`；`BETTER_AUTH_SECRET` 在 VPS 本地生成，未回显；P4-1 备份未配置。
- `.dockerignore`：已补；构建上下文仅约 1.81MB，未包含 `.env`、`data`、`backups`、密钥和本地生成物。

## 3. 线上验收

### 3.1 HTTPS 与入口

| 检查 | 结果 |
| --- | --- |
| Let's Encrypt 证书 | `kacyraho.site`、`www.kacyraho.site`、`play.kacyraho.site` 均签发成功 |
| HTTP → HTTPS | `http://kacyraho.site/` → 308 `https://kacyraho.site/` |
| HSTS / 安全头 | 存在 HSTS、nosniff、Frame、Referrer、Permissions-Policy |
| www | 301 到 `https://kacyraho.site/`，保留 path/query |
| 3000 公网 | 不可达；VPS 仅监听 80/443 |

### 3.2 Host 隔离与路由

| 请求 | 结果 |
| --- | --- |
| `kacyraho.site/` | 200 个人站 |
| `/projects`、`/projects/youju`、`/games`、`/music`、`/journal`、`/about` | 200 |
| `/games/foo` | 404 个人站 404，不跳 play |
| `/does-not-exist` | 404；标题 `Kacyraho · Personal Digital Space`；个人站 header/footer；`noindex` |
| `/api/health`、`/api/` | 404；无 `Set-Cookie` |
| `/rooms`、`/enter`、`/register` | 308 到 play |
| `/site` | 404 |
| `play.kacyraho.site/`、`/api/health`、`/rooms`、`/site` | 统一 404；无应用响应、无 Cookie、`noindex` |
| 未知 Host HTTPS | TLS 不匹配/不可用；不进入应用 |

### 3.3 页面、SEO 与移动端

- 7 个站点 URL 标题、description、canonical 正常；线上无 `Set-Cookie`。
- sitemap、robots、favicon、站点图标、三张 YouJu 截图均 200。
- 线上导航点击、浏览器后退/前进正常。
- 375px 视口无横向溢出；移动端 header/footer 导航高度 44px（本机回归同源构建）。
- `og:image` 继续按既定决定不提供。

### 3.4 容器与日志

- `youju-app-1`：healthy；内部 `/api/health` 200，DB ok。
- `youju-caddy-1`：运行中；三张证书获取成功。
- app 日志无 error/exception；Caddy 证书申请日志无最终失败。
- UFW 已启用：22/80/443 允许；Lighthouse 防火墙 22/80/443，保留 Ping。

## 4. 回滚与恢复

- 首次部署保留当前镜像标签；配置和 `.env` 在 `/opt/youju`，`.env` 权限 600。
- 失败时先 `docker compose logs` 定位；不得执行 `docker compose down -v`，不得删除 `data`/`backups` 卷。
- 当前无上一版本镜像可切换；首次回滚为停止/修复后重新启动，保留数据库卷。
- P4-1 备份、异地副本和独立恢复未执行；已有数据后再次迁移前必须先完成 P4-1 备份决策。

## 5. 边界

- 未执行 commit / push。
- 未接入 P4-1、未配置生产备份、未迁移旧游戏数据。
- 未增加服务或费用。
- play 保持关闭；游局公开仍属轨道 B。
