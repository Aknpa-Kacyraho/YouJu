# P4-HUB 线上维护基线

> 日期：2026-11-26
> 状态：**轨道 A 首次部署完成；个人站线上运行；play 继续统一 404；P4-1 冻结；P4-2/P4-3 仅梳理范围**
> 依据：`docs/verification/p4-hub-track-a-deployment-acceptance.md`
> 边界：本文只记录现状与人工检查方法，不代表新的部署、备份或监控授权。

---

## 1. 当前线上状态

| 项目 | 状态 |
| --- | --- |
| `https://kacyraho.site` | HTTPS 200，个人站 |
| `https://www.kacyraho.site` | 301 到根域 |
| `https://play.kacyraho.site` | 全路径统一 404，不代理 app |
| 根域 `/api/*` | 404，无 `Set-Cookie`；`/api/health` 由 Caddy 屏蔽 |
| 根域 `/games` | 200，不跳 play |
| 根域未知路径 | 个人站 404，`noindex` |
| 公网 3000 | 不可达；app 仅 Docker 内部暴露 |
| TLS | 三个域名证书已签发；Caddy 自动续期 |
| app | healthy；内部 `/api/health` 200，DB ok |
| Caddy | 运行中；TCP 80/443 |
| 防火墙 | Lighthouse 防火墙保留 22/80/Ping，新增 443；UFW 允许 22/80/443 |
| 数据 | 全新空库；8 个 migration；未迁移旧数据 |
| P4-1 | 未接入；无 `BACKUP_AGE_RECIPIENT`、无备份 cron、无恢复验收 |
| Git | 未 commit、未 push |

部署目录：`/opt/youju`；容器：`youju-app-1`、`youju-caddy-1`；镜像：`youju:0.1.0`、`youju-tools:0.1.0`、`caddy:2.11.9-alpine`。

## 2. 已知限制

1. **没有生产备份/恢复能力**：P4-1 冻结；数据库或卷损坏时不能承诺恢复。已有数据后再次迁移前必须先完成 P4-1 备份决策。
2. **没有外部监控/告警**：没有 Uptime、Healthchecks、Sentry 或付费监控；只能人工检查。
3. **play 保持关闭**：`play` 的 404 是预期状态，不是故障；开放 play 会触发 P4-1～P4-3 的独立范围。
4. **管理面/登录面未开放**：play 关闭期间不验证 TOTP、CSP、完整 Cookie 安全属性；这些属于 P4-2。
5. **首次部署无上一版本回滚镜像**：当前是首次部署；后续部署需保留上一版镜像标签。
6. **内容已知缺口**：Journal 空状态、YouJu 仓库暂不公开、`og:image` 暂不提供；均为既定内容口径。
7. **未知 Host HTTPS**：TLS 不匹配/不可用，不进入应用；HTTP 会被 Caddy 自动跳 HTTPS。

## 3. 人工维护节奏

### 每周（约 10 分钟）

只读检查，不修改配置：

```bash
cd /opt/youju
sudo docker compose ps
sudo docker compose logs --tail=80 app
sudo docker compose logs --tail=80 caddy
sudo docker compose exec -T app node -e "fetch('http://127.0.0.1:3000/api/health').then(async r=>console.log(r.status, await r.text()))"
df -h /
```

公网检查：

```bash
curl -I https://kacyraho.site/
curl -s -o /dev/null -w '%{http_code}\n' https://kacyraho.site/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://play.kacyraho.site/
curl -I https://www.kacyraho.site/
```

预期：

- 根域 200；
- 根域 API 404；
- play 404；
- www 301；
- app/caddy 均为 Up/healthy；
- 日志无持续 error/exception；
- 磁盘有充足余量。

### 每月（约 20–30 分钟）

- 检查证书剩余有效期（浏览器或 `openssl s_client`）。
- 检查 `sudo docker compose ps`、`sudo docker image ls`、`sudo docker volume ls`。
- 检查根域 7 个页面与图片、sitemap、robots。
- 检查 Lighthouse 防火墙与 UFW 是否仍只放通 22/80/443。
- 检查 `BACKUP_AGE_RECIPIENT` 是否仍为空（P4-1 未接入）；不要误以为已有备份。
- 检查 Journal/About/Projects 内容是否有明显过期或错误。
- 记录检查结果与异常，不在未授权时改配置。

### 配置/部署变更后

- 重新验证根域、play、www、根域 API、`/games`、静态资源、3000 不可达。
- 保留上一版镜像标签与配置；不得 `docker compose down -v`。
- 若变更 Caddy/Compose/env，必须重新跑双域边界检查。

## 4. 异常判断

| 现象 | 先检查 | 处理边界 |
| --- | --- | --- |
| 根域 5xx/502 | `docker compose ps`、app/caddy logs | 不改配置；先定位 app 是否 healthy、Caddy 是否运行 |
| 根域 404（首页） | Caddy 日志、app 日志、Host 头 | 不直接重启/重建卷；先确认 Host 与容器 |
| play 404 | 预期行为 | 不是故障；不要为“修复”开放 play |
| 根域 API 404 | 预期行为 | 不要改成 200；根域不提供 API |
| 证书异常 | Caddy 日志、DNS、80/443 | 不改 DNS/防火墙；先确认证书申请失败原因 |
| 数据库异常 | app 日志、`/api/health` | 停止写入、保留卷；P4-1 未完成前不承诺恢复 |
| 磁盘不足 | `df -h`、`docker system df` | 不删除 `data`/`backups` 卷；清理镜像需单独确认 |

**禁止**：`docker compose down -v`、删除 `data`/`backups` 卷、直接编辑 SQLite、未授权修改 Caddy/Compose/env、为通过检查放宽断言。

## 5. 变更与授权

- 个人站保持线上；play 继续关闭。
- P4-1 继续冻结；不创建备份任务、不配置 age recipient、不做恢复验收。
- P4-2/P4-3 只梳理范围，不实施。
- 不增加监控平台或付费服务。
- 不自动 commit/push。
- 任何生产配置修改、play 开放、P4-1 接入均需单独授权。

## 6. 维护记录模板

| 日期 | 检查项 | 结果 | 异常/后续 |
| --- | --- | --- | --- |
|  | 每周/每月/变更后 | 通过/异常 |  |

---

## 7. 下一步（只梳理，不实施）

- P4-2：明确公开面安全的最小范围与依赖。
- P4-3：明确日志、健康检查、备份失败可见性的最小范围。
- 两者都不自动包含 P4-1；开放 play 前必须单独完成备份/恢复决策。
