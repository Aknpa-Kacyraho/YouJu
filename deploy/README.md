# 游局 VPS 部署手册（P4-4-1）

> **P4-HUB Phase 0 已确认双入口；play 已于 2026-12-05 公开开放**：`kacyraho.site` 个人站，`play.kacyraho.site` 反代游局 app，`www.kacyraho.site` 301 到根域。
> 路由设计：`docs/decisions/p4-hub-routing.md`。2026-11-26 线上验收通过；P4-1 未接入。
> 目标形态：Ubuntu Server 26.04 LTS + Docker Compose + Caddy + Next.js standalone + 单实例 Node + SQLite + SSE。
> 本手册区分：**本地 Windows 命令**、**VPS Ubuntu 命令**、**必须由负责人人工执行的操作**。
> 首次部署已完成；后续变更仍需按本手册验证，不能把本地构建结果当作线上验收。

---

## 1. 文件与拓扑

```text
Internet
  │ 80/443
  ▼
Caddy 容器（自动 HTTPS；根域反代个人站；play 反代游局；www → 根域）
  │ app:3000（仅 Docker 内部网络）
  ▼
app 容器（Next.js standalone，非 root，768MB 限制）
  └─ /app/data/youju.db（命名卷 data）

tools 容器（按需运行，不对外）
  ├─ migrate：迁移前备份 + prisma migrate deploy
  └─ backup：SQLite 一致性备份 + gzip + age + 校验
       └─ /app/backups（命名卷 backups）
```

| 文件 | 用途 |
| --- | --- |
| `Dockerfile` | `runner` 运行镜像、`tools` 迁移/备份镜像、`deps`/`builder` 构建阶段 |
| `docker-compose.yml` | app、caddy、migrate、backup 服务与资源/日志限制 |
| `Caddyfile` | 自动 HTTPS、根域个人站反代、play 反代游局、www 301、安全头 |
| `.dockerignore` | 排除 `.env`、数据、备份、密钥、本地生成物 |
| `deploy/youju.env.example` | 生产环境变量模板（只有占位符） |
| `deploy/docker-compose.offsite.yml` | 可选的异地备份目录覆盖 |
| `deploy/backup.cron.example` | 每日备份 cron 模板 |
| `scripts/prepare-standalone.mjs` | 构建后复制 `public` 与 `.next/static` |
| `scripts/start-standalone.mjs` | 本地 `npm start` 入口，解析相对数据库路径 |

**规范域名是根域 `kacyraho.site`；`www` 301 到根域；`play` 反代 app:3000，公网 `/api/health` 继续 404。**

---

## 2. 前置条件（必须人工确认）

- [ ] VPS 控制台已绑定 SSH 公钥；私钥只保存在本地，绝不放进仓库。
- [ ] 能通过 SSH 登录 `ubuntu@106.55.31.152`（或实际 IP）。
- [ ] 域名 `kacyraho.site`、`www.kacyraho.site` 的 A 记录都指向该 VPS。
- [ ] 广州地域的 ICP 备案状态已确认。**备案完成前不要把 80/443 对公网开放给真实用户。**
- [ ] 已准备本地 Docker：WSL2 Ubuntu + Docker Engine 已可用（见 `docs/verification/wsl2-docker-local-build-environment.md`）。
- [ ] 已准备 age 密钥对：私钥离线保存，VPS 只放公钥。
- [ ] 已确认离线副本目标（自己的电脑）。未确认前，`backups` 卷只是同机备份；对象存储为未来可选。

---

## 3. 本地构建镜像（Windows PowerShell / Linux）

在仓库根目录执行。目标平台必须是 VPS 的 `linux/amd64`。

```powershell
docker buildx build --platform linux/amd64 --target runner -t youju:0.1.0 --load .
docker buildx build --platform linux/amd64 --target tools -t youju-tools:0.1.0 --load .
docker pull caddy:2.11.9-alpine
```

检查：

```powershell
docker image ls youju:0.1.0
docker image ls youju-tools:0.1.0
docker run --rm youju:0.1.0 node --version
docker run --rm youju-tools:0.1.0 age --version
```

导出镜像：

```powershell
docker save -o youju-0.1.0.tar youju:0.1.0
docker save -o youju-tools-0.1.0.tar youju-tools:0.1.0
docker save -o caddy-2.11.9-alpine.tar caddy:2.11.9-alpine
```

> 不在 VPS 上执行 `npm ci` / `next build`。2GB 内存下构建有 OOM 风险。

> **不要执行 `docker compose down -v` 或 `docker system prune --volumes`**：`data` 与 `backups` 是命名卷，删除后数据库和备份会一起丢失。

---

## 4. VPS 初始化（Ubuntu，人工执行）

以下命令在 VPS 上执行。不要在这里粘贴 SSH 私钥、生产 Secret 或 age 私钥。

### 4.1 基础软件

```bash
sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu
```

退出并重新登录，使 docker 组生效，然后检查：

```bash
docker version
docker compose version
swapon --show
```

`age` 不安装在宿主机；备份/恢复使用 `tools` 镜像内的 age。

### 4.2 防火墙

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

**不要开放 3000。** app 只通过 Docker 内部网络给 Caddy。

> Docker 发布端口可能绕过 UFW；本项目只发布 80/443，不要额外 `ports`。同时确认腾讯云控制台安全组已放通 80/443（SSH 端口按实际配置）。

### 4.3 运行目录

```bash
sudo mkdir -p /opt/youju
sudo chown ubuntu:ubuntu /opt/youju
chmod 700 /opt/youju
```

从本地复制部署文件：

```powershell
# 本地 Windows
scp docker-compose.yml Caddyfile ubuntu@106.55.31.152:/opt/youju/
scp deploy/youju.env.example ubuntu@106.55.31.152:/opt/youju/youju.env.example
scp deploy/docker-compose.offsite.yml ubuntu@106.55.31.152:/opt/youju/docker-compose.offsite.yml
scp deploy/backup.cron.example ubuntu@106.55.31.152:/opt/youju/backup.cron.example
```

```bash
# VPS
cd /opt/youju
mv youju.env.example .env
chmod 600 .env
nano .env
```

### 4.4 填写 `.env`

至少修改：

- `YOUJU_IMAGE` / `YOUJU_TOOLS_IMAGE`：与本地构建标签一致。
- `YOUJU_DOMAIN` / `YOUJU_WWW_DOMAIN` / `YOUJU_PLAY_DOMAIN`。
- `SITE_HOST`、`WWW_HOST`、`PLAY_HOST`、`SITE_ORIGIN`、`PLAY_ORIGIN`、`SITE_URL`。
- `APP_URL=https://play.kacyraho.site`（不要带结尾斜杠；认证只属于 play）。
- `BETTER_AUTH_SECRET`：`openssl rand -base64 48` 生成，只写本机 `.env`。
- `BACKUP_AGE_RECIPIENT`：P4-1 冻结期间留空；首次空库迁移会跳过备份。已有数据后再次迁移前，必须先完成 P4-1 备份决策，否则迁移会被安全脚本拒绝。

### 4.5 age 密钥（在本地/离线环境执行，不在 VPS）

```bash
age-keygen -o ~/.config/youju/age-identity.txt
chmod 600 ~/.config/youju/age-identity.txt
```

把输出的 `Public key: age1...` 填入 VPS 的 `.env`。私钥只留在本地离线位置；不要上传 VPS，不要放进备份目录。Windows 本机没有 age 时，可在 WSL 或另一台 Linux 机器生成，私钥不要放进仓库。

### 4.6 导入镜像

```powershell
# 本地 Windows
scp .\youju-0.1.0.tar .\youju-tools-0.1.0.tar .\caddy-2.11.9-alpine.tar ubuntu@106.55.31.152:/tmp/
```

```bash
# VPS
docker load -i /tmp/youju-0.1.0.tar
docker load -i /tmp/youju-tools-0.1.0.tar
docker load -i /tmp/caddy-2.11.9-alpine.tar
docker image ls
```

---

## 5. 首次部署

```bash
cd /opt/youju

# 1) 迁移（首次数据库不存在时跳过迁移前备份）
docker compose --profile tools run --rm migrate

# 2) 启动 app + caddy
docker compose up -d app caddy

# 3) 检查
docker compose ps
docker compose logs --tail=100 app
```

Caddy 首次启动会自动申请证书；需要 80/443 可达、DNS 已生效。若 ICP 未完成或端口未放通，HTTPS 不会成功。

### 5.1 基础验证

```bash
# app 内部健康检查（不经过 Caddy）
docker compose exec app node -e "fetch('http://127.0.0.1:3000/api/health').then(async r=>console.log(r.status, await r.text()))"

# 根域 API 公网 404，且不应产生 Set-Cookie
curl -s -D - -o /dev/null https://kacyraho.site/api/health
curl -s -D - -o /dev/null https://kacyraho.site/api/

# HTTP → HTTPS
curl -I http://kacyraho.site

# www → 根域
curl -I https://www.kacyraho.site

# 根域 /games 必须 200，不能跳 play
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://kacyraho.site/games

# play 已开放：首页 200，公网健康检查仍 404
curl -s -o /dev/null -w '%{http_code}\n' https://play.kacyraho.site/
curl -s -o /dev/null -w '%{http_code}\n' https://play.kacyraho.site/api/health
curl -s -o /dev/null -w '%{http_code}\n' https://play.kacyraho.site/rooms

# 3000 不应出现在宿主机监听端口
ss -lntp | grep -E ':(80|443|3000)\b'
docker compose port app 3000
```

期望：根域 `/api/*` 404、内部健康 200；80 跳 443；www 301 到根域；根域 `/games` 200 且无 play 跳转；play 首页 200、公网健康检查 404；3000 无输出。

### 5.2 SSE 验证

用浏览器登录测试账号，打开对局/房间页面，在 Network 中确认：

- 响应 `Content-Type: text/event-stream`；
- 每 15 秒收到 `: ping`；
- 新事件在 1 秒内到达，不出现整段缓冲；
- 断开/重连后视图从数据库重新投影。

命令行测试需要会话 Cookie，**不要把真实 Cookie 写入日志或提交到仓库**。

---

## 6. 备份

> **2026-11-29 实际状态**：SQLite `db:backup` 已安装 03:00 cron（`deploy/db-backup.sh` → `/opt/youju/db-backup.sh`，flock，tools 容器只读数据卷/无网络）；内容库 JSON + `.bak` 已安装 03:20 cron（`deploy/studio-backup.sh` → `/opt/youju/studio-backup.sh`）。两者都写 `youju_backups`，互不覆盖。下面 6.1–6.4 保留 P4-1 早期模板，其中“冻结期间不配置 cron”的旧说明已过时；当前操作以本段和 `docs/ops.md` 为准。

### 6.1 手动备份

```bash
cd /opt/youju
docker compose --profile tools run --rm backup
docker compose --profile tools run --rm --entrypoint sh backup -c 'ls -lh /app/backups/daily | tail -5'
```

检查 `.db.gz.age`、`.sha256`、`.meta.json` 三件套。

### 6.2 每日 cron

```bash
sudo cp /opt/youju/backup.cron.example /etc/cron.d/youju-backup
sudo chmod 644 /etc/cron.d/youju-backup
```

当前实际：SQLite 03:00（`db-backup.sh`，flock）+ 内容库 03:20（`studio-backup.sh`），日志在 `/opt/youju/db-backup.log`、`/opt/youju/studio-backup.log`。`backup.cron.example` 的 03:15 是早期模板，不再作为当前配置。建议配置 logrotate。

### 6.3 异地复制（可选，需先确认目标）

```bash
# .env 增加：
# BACKUP_OFFSITE_DIR=/mnt/youju-offsite

docker compose -f docker-compose.yml -f docker-compose.offsite.yml \
  --profile tools run --rm backup
```

`docker-compose.offsite.yml` 默认把宿主机 `/srv/youju-offsite` 挂到容器 `/mnt/youju-offsite`。该目录不会自动清理，需要自行设置保留策略；真正的异地需要把加密备份复制到自己的电脑，对象存储为未来可选。

### 6.4 从 VPS 取出备份

```bash
mkdir -p /opt/youju/export
docker run --rm \
  -v youju_backups:/from \
  -v /opt/youju/export:/to \
  alpine sh -c 'cp /from/daily/*.db.gz.age /to/'
```

然后用 `scp` 拉到本地独立恢复环境。

---

## 7. 独立恢复演练（P4-1 真实 age 验收）

必须在**独立环境**执行，不要在生产 VPS 上覆盖生产库。

本地 PowerShell：

```powershell
$env:RESTORE_BACKUP="D:\backups\youju-....db.gz.age"
$env:RESTORE_DB_PATH="D:\Game\Webgames\.tmp\restore\youju.db"
$env:BACKUP_AGE_IDENTITY="C:\Users\<you>\.config\youju\age-identity.txt"
$env:RESTORE_FORCE="true"

npm.cmd run db:restore
npm.cmd run db:restore:smoke
```

说明：

- `RESTORE_FORCE=true` 会覆盖目标文件；只对独立恢复目录使用。
- `restore-smoke` 默认要求 users/accounts/games/days/revisions/snapshots/audits 均非空；空库演练可临时设 `RESTORE_SMOKE_REQUIRE_DATA=false`，但不能替代真实验收。
- 用恢复库启动本地生产构建：

```powershell
$env:DATABASE_URL="file:D:/Game/Webgames/.tmp/restore/youju.db"
npm.cmd run build
npm.cmd start
```

  检查 `/api/health`、管理员登录、房间、长期游戏 Day/历史、Submission/Revision/Snapshot/Audit。
- 若备份含 `SETTLING`，启动后应变 `LOCKED`，保留 `settlementSeed`/`previewHash`，不自动结算。

失败注入也必须验证：错误私钥、损坏备份、错误 recipient、缺失 recipient。真实 age 通过后，P4-1 才能正式关闭。

---

## 8. 更新与回滚

### 8.1 更新

```powershell
# 本地构建新标签；tools 镜像包含迁移文件与备份脚本，有变更时必须一起重建
docker buildx build --platform linux/amd64 --target runner -t youju:0.1.1 --load .
docker buildx build --platform linux/amd64 --target tools -t youju-tools:0.1.1 --load .
docker save -o youju-0.1.1.tar youju:0.1.1
docker save -o youju-tools-0.1.1.tar youju-tools:0.1.1
scp .\youju-0.1.1.tar .\youju-tools-0.1.1.tar ubuntu@106.55.31.152:/tmp/
```

```bash
# VPS
docker load -i /tmp/youju-0.1.1.tar
docker load -i /tmp/youju-tools-0.1.1.tar
cd /opt/youju
sed -i 's/^YOUJU_IMAGE=.*/YOUJU_IMAGE=youju:0.1.1/' .env
sed -i 's/^YOUJU_TOOLS_IMAGE=.*/YOUJU_TOOLS_IMAGE=youju-tools:0.1.1/' .env

# 迁移期间停止 app，避免旧进程在 schema 变更时继续读写；Caddy 会短暂返回 502。
docker compose stop app
docker compose --profile tools run --rm migrate   # 先备份再迁移
docker compose up -d app caddy
```

迁移失败时 app 保持停止；先看刚才命令的输出。需要保留容器排查时，去掉 `--rm` 重跑 `migrate`，再执行 `docker compose logs migrate`；不要直接启动新版本。必要时恢复旧镜像并评估数据库状态。

### 8.2 回滚

- 应用回滚：保留旧镜像标签，修改 `.env` 的 `YOUJU_IMAGE`，`docker compose up -d app`。
- 数据库迁移是前滚的；若新版本已执行不兼容迁移，回滚应用前必须评估。
- 需要恢复数据库时：停止 app，使用迁移前备份在独立环境验证，再按明确授权执行生产恢复；不要直接覆盖唯一生产库。

---

## 9. 公网前检查清单

- [ ] DNS A 记录正确，80/443 可达。
- [ ] HTTPS 证书有效，HTTP → HTTPS。
- [ ] www → 根域 301。
- [ ] `/api/health` 公网 404，容器内部 200。
- [ ] 3000 未发布到宿主机。
- [ ] Cookie 实际带 `Secure`（HTTPS 下）。
- [ ] SSE 不缓冲，15 秒心跳，断线重连正常。
- [ ] SQLite `data` 卷与 `backups` 卷持久化；重启后数据完整。
- [ ] 迁移在 app 启动前完成；启动恢复日志正常。
- [ ] 真实 age 备份 + 独立恢复 + 业务 smoke 通过。
- [ ] 备份失败 webhook 可用。
- [ ] `.env` 权限 600，日志无 Secret。
- [ ] 游局已公开（2026-12-05）；TOTP、CSP、完整安全头已完成 P4-2 验收。
- [ ] ICP 备案完成（广州地域公网服务）。

---

## 10. 当前未验证/阻塞

| 项目 | 状态 |
| --- | --- |
| 本地 standalone 构建与启动 | 已验证：`npm run build`、`npm start`、`/api/health`、首页 200 |
| Docker 镜像构建 | **未验证**：当前开发机没有 Docker/buildx |
| `docker compose config` | 已用 Compose v5.8.0 静态校验；**未实际启动** |
| Caddy 实际 HTTPS/SSE | **未验证**：未部署、80/443 未开放 |
| Prisma/better-sqlite3 的 linux/amd64 ABI | **未验证**：需在 Docker 构建后确认 |
| VPS 初始化 | **未执行**：SSH 公钥未绑定 |
| 真实 age 备份/恢复 | **未执行**：P4-1 仍以真实 age 验收为准 |
| ICP 备案 | **未确认**：公网开放前必须完成 |

> 本手册中的命令按当前仓库与 VPS 版本编写；首次执行时如遇版本/标签不存在，先停下核对，不要在生产上试错。
