# 《星渡公会》部署说明

> 状态：**生产包已构建；未上传**。阻塞项：本机没有 VPS SSH 私钥、`starfall.kacyraho.site` 尚未解析。
> 目标：独立静态站点 + 独立排行榜服务；不写游局数据库、不接游局房间制。

## 1. 生产构建

```powershell
cd apps/starfall-guild
$env:VITE_STARFALL_API="https://starfall.kacyraho.site"
npm.cmd run build
```

产物：`apps/starfall-guild/dist/`。

## 2. 部署包

`deploy/starfall/starfall-deploy.zip` 已生成，包含：

- `dist/`：静态站点。
- `server.mjs` + `package.json`：排行榜服务（Node 22+，无 npm 依赖）。
- `starfall.service`：systemd。
- `Caddyfile`：`starfall.kacyraho.site` 站点块。
- `deploy.sh`：VPS 安装静态文件 + 服务。

## 3. DNS

在 DNSPod 添加：

```text
starfall.kacyraho.site  A  106.55.31.152
```

未解析前不要上线，Caddy 无法签发证书。

## 4. 上传与安装

```powershell
scp deploy/starfall/starfall-deploy.zip ubuntu@106.55.31.152:/tmp/
ssh ubuntu@106.55.31.152
cd /tmp && unzip -o starfall-deploy.zip -d starfall
cd starfall && bash deploy.sh
```

服务：

```bash
systemctl status starfall
curl http://127.0.0.1:8787/api/health
```

数据目录：`/opt/starfall/data/`（`leaderboard.json`、`cloud-saves.json`、`auth.json` 及 `.bak` 都需纳入备份）。账号登录环境变量见 `apps/starfall-server/README.md`；生产建议放入 `/opt/starfall/starfall.env`（`chmod 600`）。

## 5. Caddy

不要覆盖现有生产 Caddyfile。把 `Caddyfile` 的站点块追加到 `/etc/caddy/Caddyfile`（或现有 conf.d），然后：

```bash
caddy validate --config /etc/caddy/Caddyfile
docker exec <caddy容器> caddy validate --config /etc/caddy/Caddyfile
docker exec <caddy容器> caddy reload --config /etc/caddy/Caddyfile
```

若 Caddy 在 Docker 中，注意 `/opt/starfall/dist` 需要挂载进容器，或改为反代到本机静态服务。当前部署包默认 Caddy 直接读宿主机路径，适用于宿主机 Caddy；Docker 场景需在 compose 增加只读挂载。

## 6. 游局首页导流

游局 `.env`：

```env
NEXT_PUBLIC_STARFALL_GUILD_URL=https://starfall.kacyraho.site
```

然后重启游局 app。未配置时首页卡片显示“即将开放”。

## 7. 验收

- `https://starfall.kacyraho.site/` 200，资源 200。
- `/api/health` 200；排行榜提交/查询正常。
- 375px 手机可玩，存档刷新不丢。
- 抽卡、远征、进化、导入/导出正常。
- 游局首页卡片跳转正确。
- Caddy 日志无 5xx；资源缓存头正确。

## 8. 回滚

- 静态站：保留 `/opt/starfall/dist` 上一版目录，回滚替换。
- 服务：`systemctl disable --now starfall`，恢复旧 `server.mjs` 后重启。
- Caddy：恢复 `/etc/caddy/Caddyfile` 备份并 reload。
- 游局 env 清空 `NEXT_PUBLIC_STARFALL_GUILD_URL` 并重启。

## 9. 不做

- 不使用隧道/临时 DNS 绕过备案。
- 不在 2GB VPS 上 `npm ci`/`vite build`。
- 不把星渡存档写进游局数据库；继续使用浏览器本地存档。
