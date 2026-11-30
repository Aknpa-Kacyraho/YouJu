# P4-4 VPS 部署准备与实施计划

> 日期：2026-11-25
> 状态：**P4-4-1 部署文件已准备；轨道 A 已于 2026-11-26 首次部署并通过线上验收；P4-1 继续冻结；未 commit / push**
> 发布决策：**2026-11-25 轨道 A 决策已冻结：`kacyraho.site` 先公开；`play.kacyraho.site` 暂不开放，Caddy 对 play 全路径统一维护/404。**
> P4-1 准备：**本机 WSL2 + Docker Engine 已安装（Ubuntu 26.04 与 Docker 数据在 D:）；tools 镜像已构建、age 1.1.1；本机真实 age 31/31（复验）且本机恢复演练通过；生产 identity 已生成并本地验证；P4-1 未接入 VPS；VPS/真实电脑加密备份副本/独立恢复待验收；**
> P4-HUB Phase 0 已确认双入口：`kacyraho.site` 个人站，`play.kacyraho.site` 游局。Caddy/Compose/env 已按轨道 A 更新并部署；P4-1 独立。
> 目标：Ubuntu Server 26.04 LTS + Docker + Caddy + 单实例 Node + SQLite + SSE
> 资源：2 vCPU / 2GB RAM / 50GB SSD / 4Mbps
> 前置：P3 已验收；P4-1 数据安全基线已实现，真实 age/VPS 验收待完成

---

## 1. 结论

当前仓库已具备 P4-4-1 的部署文件，但**尚未完成真实容器与 VPS 验证**：

- 已启用 Next.js `output: "standalone"`，本地构建、启动、健康检查与首页已验证。
- 已新增 Dockerfile（runner/tools）、docker-compose、Caddyfile、`.dockerignore`、生产 env 模板与部署手册。
- 已有 SQLite 一致性备份/恢复/迁移保护脚本，并接入 tools 容器。
- 本机 WSL Docker/buildx 可用；runner/tools/Caddy 镜像已构建并在 VPS 运行；Dockerfile、Compose、Caddyfile 已校验。
- VPS Docker/Compose 已安装；SSH 已绑定并使用；80/443 已放通，UFW 与 Lighthouse 防火墙保留 22。
- Caddy/Compose/env 已按轨道 A 更新并部署；P4-1 备份未接入。

### 1.1 VPS 实例检查（2026-11-25）

控制台与只读终端检查结果：

| 项目 | 结果 |
| --- | --- |
| 状态 | 运行中 |
| 地域 | 广州四区 |
| 操作系统 | Ubuntu 26.04 LTS（resolute） |
| 内核 | Linux 7.0.0-30-generic |
| 架构 | x86_64 |
| 虚拟化 | KVM / Tencent Cloud |
| CPU | 2 vCPU |
| 内存 | 1.9GiB，当前可用约 1.5GiB |
| Swap | 2.0GiB 已配置 |
| 磁盘 | 49GB，已用 5.6GB，可用约 41GB |
| 登录用户 | `ubuntu`，uid 1000，具备 sudo |
| SSH 密钥 | 已绑定（2026-11-25 负责人确认） |
| Docker | 未安装；apt 候选 `docker.io 29.1.3`、`docker-compose-v2 2.40.3` |
| age | 未安装；不需要装宿主机，`tools` 镜像内置 age |
| Caddy | 未安装；apt 候选 `caddy 2.6.2`（建议用较新的 Caddy 容器） |
| Node.js | 未安装（不需要在 VPS 构建） |
| git/curl/ufw | 已安装 |
| 监听端口 | 22/53/323；80/443 未监听 |
| 外部探测 | 22 可达；80/443 不可达 |

**当前第一阻塞项：安装 Docker/Compose 并完成镜像构建/传输。**
SSH 公钥已绑定；80/443 仍未开放。在 Docker/镜像与 P4-1 门禁完成前，不进行部署操作。

Docker 安装建议：

- 使用 Ubuntu 仓库的 `docker.io` + `docker-compose-v2`，版本已满足需求；
- 或使用 Docker 官方仓库（需先确认 Ubuntu 26.04 codename 支持）。
- Caddy 使用容器镜像，不安装 apt 的旧版 2.6.2。
- age 放进 `tools` 镜像，不在宿主机安装；私钥仍只在离线环境。

建议顺序：

```text
P4-4-0 确认 VPS 信息与 DNS
  ↓
P4-4-1 新增容器化部署文件（本地构建）
  ↓
P4-4-2 VPS 初始化（用户/SSH/防火墙/swap/Docker）
  ↓
P4-4-3 传输镜像 + 配置持久化 + 迁移
  ↓
P4-4-4 Caddy/HTTPS/SSE
  ↓
P4-4-5 真实 age 备份与独立恢复演练
  ↓
P4-4-6 公网前检查与小规模测试
```

**不要在 VPS 上执行 `next build`。** 2GB RAM 下构建有 OOM 风险；应在本地构建 linux/amd64 镜像后推送或传输。

---

## 2. 当前部署准备审计

| 项目 | 现状 | 结论 |
| --- | --- | --- |
| Dockerfile | 已新增 deps/builder/runner/tools 多阶段构建 | hadolint 通过；未实际构建 |
| docker-compose | 已新增 app/caddy/migrate/backup | `docker compose config` 通过；未实际启动 |
| Caddyfile | 已新增 HTTPS/SSE/安全头 | `caddy validate` 通过；未实测 HTTPS/SSE |
| `.dockerignore` | 已新增，排除 env/数据/密钥 | 已人工审查 |
| Next standalone | `output: "standalone"` 已启用 | 本地构建/启动通过；linux 镜像未验证 |
| Prisma 7 + SQLite | adapter + `prisma7.config.ts` 已可用 | Windows 本地通过；linux ABI 待镜像验证 |
| SQLite 持久化 | compose `data` 命名卷 | 未实测 |
| WAL | `ensureDatabaseConfigured` 设置 WAL | 需验证容器内 data 目录权限 |
| 备份脚本 | `scripts/p4-1-lib.mjs` 等已实现 | 已接入 tools 服务；未实测 |
| 恢复脚本 | 已实现；默认拒绝覆盖 | 需独立环境演练 |
| 迁移保护 | `npm run db:deploy` 先备份 | 已接入 migrate 服务；未实测 |
| 健康检查 | `/api/health` 检查 DB | 镜像/Compose healthcheck 已配置 |
| SSE | 应用设置 `X-Accel-Buffering: no` + no-store | Caddy 对 `text/event-stream` 自动立即刷出；未实测 |
| 环境变量 | `deploy/youju.env.example` | 已新增生产模板 |
| Secrets | 未进入仓库；`.gitignore` 增加 `*.pem`/`*.key` | 需 VPS `.env` 600 |
| 日志 | Compose json-file 10MB×3 | P4-3 结构化日志未做 |
| 公网安全 | HTTPS/TOTP/CSP 未做 | P4-2 范围 |

---

## 3. 目标容器拓扑

```text
Internet
  │ 80/443
  ▼
Caddy (container)
  │ reverse_proxy app:3000, SSE 自动立即刷出
  ▼
Next.js standalone (container, node:26-bookworm-slim)
  ├─ /app/data/youju.db + WAL/SHM   (volume)
  └─ /app/backups                  (volume)
        ▲
        │ docker compose run --rm tools
  tools image（Node + Prisma CLI + better-sqlite3 + age）
  ├─ migrate-deploy-safe
  ├─ backup-db
  └─ restore-db / restore-smoke（恢复演练在独立环境）
```

- app 不直接暴露 3000；只通过 Docker 内部网络给 Caddy。
- 80/443 只暴露 Caddy。
- 迁移和备份使用独立的 `tools` 镜像，避免把 Prisma CLI/dev 依赖塞进运行镜像。
- age 私钥**不在 VPS**；VPS 只保存公钥 recipient。

---

## 4. 需要新增的部署文件（P4-4-1）

```text
Dockerfile
docker-compose.yml
Caddyfile
.dockerignore
deploy/
  README.md
  youju.env.example              # 只放占位符，不含真实 secret
  docker-compose.offsite.yml     # 可选异地备份覆盖
  backup.cron.example
scripts/
  prepare-standalone.mjs
  start-standalone.mjs
```

### 4.1 Dockerfile 建议

多阶段：

1. `deps`：`node:26.7.0-bookworm` + `npm ci`；完整镜像确保 better-sqlite3 可本地编译。
2. `builder`：复制源码，`prisma generate` + `next build`；`next.config.ts` 已开启 `output: "standalone"`。
3. `runner`：只复制 `.next/standalone`、`.next/static`、`public`；非 root `node` 用户运行；不包含 Prisma CLI。
4. `tools`：完整依赖 + scripts + Prisma CLI + `age`；仅用于 migrate/backup/restore，不对外。
5. `linux/amd64`：本地 buildx 构建，不在 VPS build。
6. 构建后用 `scripts/prepare-standalone.mjs` 补齐静态文件；本地 `npm start` 走 `scripts/start-standalone.mjs`。

### 4.2 Compose 建议

- `app`：
  - `DATABASE_URL=file:/app/data/youju.db`
  - `APP_URL=https://play.kacyraho.site`
  - `SITE_HOST=kacyraho.site`、`WWW_HOST=www.kacyraho.site`、`PLAY_HOST=play.kacyraho.site`
  - `SITE_ORIGIN=https://kacyraho.site`、`PLAY_ORIGIN=https://play.kacyraho.site`
  - `TRUST_PROXY=true`
  - volume `data:/app/data`
  - `restart: unless-stopped`、`mem_limit: 768m`、`NODE_OPTIONS=--max-old-space-size=640`
  - healthcheck `/api/health`
- `caddy`：
  - ports `80:80`, `443:443`（HTTP/1.1 + HTTP/2；不启用 UDP 443）
  - volumes Caddyfile/data/config
  - depends_on app healthy
- `migrate`（`profiles: ["tools"]`，one-shot）：
  - tools image
  - `node scripts/migrate-deploy-safe.mjs`
  - 挂载 data/backups
  - 由部署命令显式执行，app 启动前完成
- `backup`（`profiles: ["tools"]`，one-shot）：
  - tools image
  - `node scripts/backup-db.mjs`
  - 挂载 data/backups；异地复制用 `deploy/docker-compose.offsite.yml`
  - host cron 调用 `docker compose --profile tools run --rm backup`

### 4.3 Caddy 关键点

```caddyfile
(security_headers) {
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Content-Type-Options "nosniff"
    Referrer-Policy "strict-origin-when-cross-origin"
    X-Frame-Options "DENY"
    Permissions-Policy "camera=(), microphone=(), geolocation=()"
    -Server
    -X-Powered-By
  }
}

{$YOUJU_DOMAIN} {
  import security_headers

  @health path /api/health
  respond @health 404

  reverse_proxy app:3000 {
    # SSE 带 text/event-stream 且无 Content-Length，Caddy 自动立即刷出；
    # 不设置 flush_interval -1，保留断开时取消上游请求的行为。
    header_up X-Real-IP {remote_host}
  }
}

{$YOUJU_WWW_DOMAIN} {
  import security_headers
  redir https://{$YOUJU_DOMAIN}{uri} permanent
}

# 轨道 A：play 全路径统一关闭，不反代 app。
{$YOUJU_PLAY_DOMAIN} {
  import security_headers

  header {
    Cache-Control "no-store"
    X-Robots-Tag "noindex"
  }

  respond 404
}
```

- 全局只启用 HTTP/1.1 + HTTP/2，不发布 UDP 443。
- 未启用 Caddy `encode`，避免压缩层影响 SSE；如需压缩，先单独实测 event-stream。
- `/api/health` 公网 404；容器 healthcheck 直接访问 app:3000。
- SSE 必须实测不缓冲。
- `TRUST_PROXY=true` 后限流才能使用真实客户端 IP；只在反向代理内部网络使用。
- CSP 在 P4-2 单独做，不在此阶段临时放开。

---

## 5. VPS 初始化计划（P4-4-2）

1. 创建非 root 运行用户；SSH key 登录；禁用密码登录。
2. UFW：
   - allow 22/tcp（或自定义 SSH 端口）
   - allow 80/tcp
   - allow 443/tcp
   - 不开放 3000。
3. 安装 Docker Engine + Compose plugin（官方源；先确认 Ubuntu 26.04 codename 支持）。
4. 2GB swap（建议 2GB），设置 `vm.swappiness`。
5. 时间同步、unattended-upgrades、fail2ban（可选）。
6. 数据目录权限：仅运行用户可读写；备份目录 700；数据库 600。
7. 不在 VPS 上安装 Node/npm 构建工具（除非工具镜像方案调整）。

---

## 6. 构建与传输（P4-4-3）

- 本地构建：

```bash
docker buildx build --platform linux/amd64 --target runner -t youju:<version> --load .
docker buildx build --platform linux/amd64 --target tools -t youju-tools:<version> --load .
```

- 传输方式二选一：
  1. 推送到私有 registry，VPS `docker compose pull`；
  2. `docker save youju:<version> | gzip > youju.tar.gz`，`scp` 到 VPS 后 `docker load`。
- 4Mbps 带宽下，镜像传输可能较慢；建议压缩并选择低峰时段。
- 不在 VPS 上 `npm ci`/`next build`。

---

## 7. 环境变量与 Secret 清单

VPS 上的 `/etc/youju/youju.env`（`chmod 600`，仅 root/运行用户）：

```text
DATABASE_URL=file:/app/data/youju.db
APP_URL=https://play.kacyraho.site
SITE_URL=https://kacyraho.site
SITE_HOST=kacyraho.site
WWW_HOST=www.kacyraho.site
PLAY_HOST=play.kacyraho.site
SITE_ORIGIN=https://kacyraho.site
PLAY_ORIGIN=https://play.kacyraho.site
TRUST_PROXY=true
TRUSTED_ORIGINS=
# 游客始终可用；公开注册关闭，注册仅接受邀请码。
LOG_LEVEL=info
ENABLE_ENGINE_FIXTURE=false
ENABLE_PERSISTENT_FIXTURE=false
BETTER_AUTH_SECRET=<32+ random bytes>
```

备份/维护容器额外：

```text
BACKUP_DIR=/app/backups
BACKUP_OFFSITE_DIR=/mnt/youju-offsite
BACKUP_AGE_RECIPIENT=<age public key>
BACKUP_AGE_BIN=age
BACKUP_ALERT_WEBHOOK=<webhook>
BACKUP_KEEP_DAYS=14
BACKUP_WEEKLY_KEEP_DAYS=56
```

> P4-1 冻结期间不配置 `BACKUP_AGE_RECIPIENT`、备份 cron 或异地副本；首次空库迁移会跳过迁移前备份。已有数据后再次迁移前必须先完成 P4-1 备份决策。

禁止：

- 将 `BETTER_AUTH_SECRET`、数据库文件、备份、age 私钥提交仓库。
- 将 age 私钥放入 VPS 或备份目录。
- 在对话中发送 VPS 密码/SSH 私钥/生产 secret。

---

## 8. P4-1 真实环境验收（P4-4-5）

### 8.1 密钥

- 在开发者本地/独立安全环境生成：

```bash
age-keygen -o ~/.config/youju/age-identity.txt
chmod 600 ~/.config/youju/age-identity.txt
```

- 只把 `Public key: age1...` 写入 VPS 的 `BACKUP_AGE_RECIPIENT`。
- 私钥不上传 VPS。

### 8.2 真实备份

- 在 VPS 用 tools 容器执行：

```bash
docker compose run --rm backup
```

- 检查：
  - `.db.gz.age` 存在；
  - `.sha256` 匹配；
  - age 文件头/大小；
  - 备份日志成功；
  - 失败时 webhook。

### 8.3 独立恢复

- 将备份复制到本地独立环境（不是 VPS）。
- 用本地私钥：

```bash
RESTORE_BACKUP=... \
RESTORE_DB_PATH=./restore/youju.db \
BACKUP_AGE_IDENTITY=~/.config/youju/age-identity.txt \
npm run db:restore
```

- 运行 `restore-smoke`。
- 启动本地/临时服务器，验证：
  - `/api/health`；
  - 管理员登录；
  - 房间；
  - 长期游戏 Day/历史；
  - Submission/Revision/Snapshot/Audit；
  - 若备份含 SETTLING，启动后变 LOCKED，seed/preview 保留。

### 8.4 失败注入

- 错误私钥：恢复失败且不覆盖目标。
- 损坏备份：解密/完整性失败。
- 错误 recipient / 缺失 recipient：备份失败、无保留文件、webhook。
- 真实 age 验证通过后，P4-1 才能正式关闭。

---

## 9. 2GB RAM 风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 在 VPS 上 `next build` | OOM/构建失败 | 本地构建镜像，VPS 只运行 |
| Node 运行内存 | 容器 OOM | app 限制 768MB～1GB；设置 `NODE_OPTIONS` |
| SQLite 备份 gzip/age CPU | 短时 CPU 峰值 | 低峰 cron、单次备份、避免并发 restore |
| Caddy + Docker 基础开销 | 内存紧张 | Caddy 低内存；无额外监控栈 |
| 日志/镜像占满 50GB | 磁盘满 | log rotation、镜像清理、备份外部存放 |
| 4Mbps 带宽 | 镜像/备份传输慢 | 压缩、低峰、避免大日志同步 |
| 构建/备份并发 | 资源争抢 | compose profiles，维护窗口 |

建议：

- 2GB swap。
- app 内存限制 768MB（观察后调整）。
- 不在 VPS 跑构建。
- 备份使用 tools 容器，不在 app 容器内。
- 监控磁盘、内存、备份失败（P4-3）。

---

## 10. 公网前检查清单（P4-4-6）

- [ ] DNS A/AAAA 指向 VPS。
- [ ] 80/443 可达；3000 不可达。
- [ ] HTTPS 证书有效；HTTP→HTTPS。
- [ ] Cookie `Secure` 实际出现。
- [ ] Caddy 反代 SSE 不缓冲；5 连接短测（真实压力出现后再扩展）。
- [ ] `/api/health` 正常；容器 healthcheck 正常。
- [ ] 数据库/备份 volume 持久化；重启后数据完整。
- [ ] 迁移服务在 app 启动前完成。
- [ ] 真实 age 备份 + 独立恢复 smoke。
- [ ] 备份失败 webhook。
- [ ] 日志无 secret；错误页无内部细节。
- [ ] 管理员 TOTP/CSP 可延后到游局公开前；轨道 A 仅公开个人站，不暴露管理面。
- [ ] 小规模测试账号与回滚预案。

---

## 11. 需要人工确认/执行

### 必须由负责人提供

| 项目 | 说明 |
| --- | --- |
| VPS 公网 IPv4/IPv6 | `106.55.31.152`；不需要密码/私钥 |
| 域名 | `kacyraho.site`、`www.kacyraho.site`、`play.kacyraho.site` 已指向 VPS（负责人确认 A=`106.55.31.152`） |
| ICP 备案 | 负责人确认已备案（个人，三域名，状态正常）；公网前核对备案号/页脚展示 |
| 腾讯云安全组 | 需放通 80/443；Docker 发布端口会绕过 UFW，只发布 80/443 |
| SSH 是否可用 | 已绑定（2026-11-25）；密码登录状态待确认 |
| 备份离线副本目标 | 自己的电脑；对象存储为未来可选 |
| 告警 webhook | 飞书或免费 IM；没有则人工检查日志 |
| 是否接受先单实例 SQLite | 当前建议：是 |

### 必须在 VPS/独立环境执行

1. 创建用户、SSH key、禁用密码、UFW、swap。
2. 安装 Docker/Compose。
3. 导入镜像、创建 env、启动 compose。
4. DNS + Caddy HTTPS。
5. 本地生成 age 密钥；公钥进 VPS；私钥离线。
6. 真实备份 + 独立恢复演练。
7. 公网前检查。

---

## 12. 阶段验收

| 阶段 | 验收 |
| --- | --- |
| P4-4-1 | Dockerfile/compose/Caddyfile 可在本地构建；standalone 可启动（当前：文件已备、standalone 已启动；Docker 构建未验证） |
| P4-4-2 | VPS 初始化；SSH/UFW/swap/Docker 正常 |
| P4-4-3 | 镜像导入；数据/备份 volume；迁移服务成功 |
| P4-4-4 | HTTPS；SSE 不缓冲；Cookie Secure |
| P4-4-5 | 真实 age 备份 + 独立恢复 + 业务 smoke |
| P4-4-6 | 公网前检查；小规模测试 |

---

## 13. 本轮边界

- 不修改 P3 游戏引擎。
- 不删除/覆盖现有数据库。
- 不写生产 Secret。
- 不将 age 私钥放 VPS。
- 不直接开放公网服务。
- 不伪造 VPS 验收结果。
- 不 commit / 不 push。

---

## 14. 当前阻塞项

1. P4-1 生产备份、真实电脑加密副本和独立恢复未执行；P4-1 不签署。
2. 游局轨道 B 未开放；P4-2 完整 HTTPS/Secure Cookie/TOTP/CSP/Secret 轮换未完成。
3. 备份 cron、age recipient、告警 webhook 未配置（P4-1 冻结）。
4. 上一版本镜像回滚切换未做真实演练；当前为首次部署。
5. 备案号/页脚展示仍需最终核对；未知 Host 的 HTTPS 为 TLS 不匹配/不可用，符合“不进入应用”。

---

## 15. P4-4-1 实施记录（2026-11-25）

### 已完成

- `next.config.ts` 启用 `output: "standalone"`。
- 新增 `Dockerfile`（deps/builder/runner/tools）、`docker-compose.yml`、`Caddyfile`、`.dockerignore`。
- 新增 `deploy/README.md`、`deploy/youju.env.example`、`deploy/docker-compose.offsite.yml`、`deploy/backup.cron.example`。
- 新增 `scripts/prepare-standalone.mjs`、`scripts/start-standalone.mjs`；`npm start` 改为 standalone 入口。
- `.gitignore` 增加 `*.pem`、`*.key`、`deploy/offsite/`。
- 本地 `npm run build` 成功；standalone `server.js` 启动成功；`/api/health` 200、首页 200。
- 确认 standalone 包含 `better-sqlite3` native 模块、Prisma adapter/client 与查询编译器。

### 未完成/未验证

- 未构建 Docker 镜像（本机无 Docker）；未验证 linux/amd64 ABI、镜像体积、容器健康检查。
- 已运行 `docker compose config`（v5.8.0）、`caddy validate`（2.11.9）、`hadolint`（2.15.1）；未实际启动容器，未验证 HTTPS、SSE 不缓冲、Cookie Secure。
- 未连接/修改 VPS；未绑定 SSH 公钥；未安装 Docker；未开放 80/443；age 由 tools 镜像提供。
- 未生成真实 age 密钥；未执行真实备份/恢复。
- 未 commit / 未 push。

### 下一步

1. 负责人在 VPS 控制台绑定 SSH 公钥，确认 ICP 备案与 DNS。
2. 在安装 Docker 的机器上构建 `runner`/`tools` 镜像，先本地 `docker compose config` 与容器启动验证。
3. 按 `deploy/README.md` 初始化 VPS；先不开放公网，完成迁移、备份、恢复演练。
4. 真实 age 通过后再做 HTTPS/SSE/公网前检查。
