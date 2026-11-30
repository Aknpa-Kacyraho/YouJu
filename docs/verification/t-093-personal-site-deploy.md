# T-093 个人站新版上线（youju:0.1.4）

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 09:43Z）** — 生产 app 已切到 `youju:0.1.4` healthy；备份完成；Caddy/DNS 未动；play 仍 404。
- 后续：T-094 已部署 `youju:0.1.5`（2026-11-29 10:15Z，见 `t-094-hero-v2.md`）；本文档保留 0.1.4 上线记录。
- 镜像：`youju:0.1.4`（本地 WSL Docker 构建成功，linux/amd64 runner）；回滚镜像 `youju:0.1.3`、`youju:0.1.2`
- 备份：`/app/backups/daily/youju-20261129T093642853Z-ac8a3140.db.gz.age`（11,297 B，manual）
- 线上验证：root 200、角色/背景 WebP 200（角色 96,874 B）、H1 `Garden M`、`/projects` 与详情页 200、robots/sitemap 200、未知路径 404、play 全 404、root `/api/health` 404、容器内 health 200（DB 10 migrations）。
- 外部浏览器复验：首次代理网络出现短暂 `ERR_CONNECTION_CLOSED`，重试后 200，H1/角色图正常；未回滚。

## 1. 已完成

- `npm.cmd run verify`：61 文件 / 332 项通过，退出码 0。
- Docker `--platform linux/amd64 --target runner` 构建成功；镜像内 `/app/public/hub/art` 已包含：
  - `m-archivist.webp` 96,874 B（v3 年轻版，透明）
  - `garden-night.webp` 30,054 B
- 用临时 schema 库跑容器：
  - `/` 200
  - `/hub/art/m-archivist.webp` 200 `image/webp` 96874
  - `/api/health` 200
- 空库直接跑容器会因 instrumentation 查 `GameDay` 返回 500；生产库已有 10 条 migration，不属于镜像缺陷。

## 2. SSH 访问（已解决）

首次连接 `ubuntu@106.55.31.152` 返回 `Permission denied (publickey)`；用户提供 SSH key 后已连通。本文档不记录 key 内容或路径。

Windows `ssh-agent` 为 Stopped/Disabled；`C:\Users\q1162\.ssh` 只有 known_hosts；WSL root 也没有 key。

需要用户任选其一：
1. 把生产 key 加载到 ssh-agent；
2. 明确授权使用 `D:\YouJu-Secrets` 中某个 key 文件（只传路径给 `ssh`/`scp`，不读取/回显内容）；
3. 用户本人执行下面的 `scp`/`ssh`，镜像与命令已准备好。

## 3. 部署步骤（待授权）

```powershell
# 本地
scp .tmp/youju-0.1.4.tar ubuntu@106.55.31.152:/tmp/
```

```bash
# VPS
docker load -i /tmp/youju-0.1.4.tar
cd /opt/youju

# 先备份（生产库当前含管理员/反馈等数据）
docker compose --profile tools run --rm backup

# 切换 app 镜像；无 migration，不需要跑 migrate
sed -i 's/^YOUJU_IMAGE=.*/YOUJU_IMAGE=youju:0.1.4/' .env
docker compose up -d app

# 健康检查
docker compose ps
docker compose exec app node -e "fetch('http://127.0.0.1:3000/api/health').then(async r=>console.log(r.status, await r.text()))"
```

## 4. 线上验收

- 根域 `/`：H1 `Kacyra / Garden M`、角色/环境图、CTA；
- `/projects`、5 个详情页、About/Games/Journal；
- `/hub/art/m-archivist.webp`、`/hub/art/garden-night.webp` 200；
- `robots.txt`、`sitemap.xml`、404；
- 375/768/1440 无横向溢出；控制台无 error；
- `play.kacyraho.site/`、`/api/health`、`/rooms` 仍 404；
- Caddy/DNS 未改。

## 5. 回滚

- 旧镜像 `youju:0.1.3`（上一版）、`youju:0.1.2` 保留；
- 失败时把 `.env` 改回 `YOUJU_IMAGE=youju:0.1.3`，`docker compose up -d app`；再评估是否回 0.1.2；
- 本次无数据库迁移，不需要 DB 回滚；不要执行 `down -v` 或删除 data/backups 卷。
