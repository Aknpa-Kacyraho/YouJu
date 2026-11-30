# P4-4-1 部署文件与 standalone 验收报告

> 后续变更：P4-HUB Phase 0 已确认双入口（`kacyraho.site` 个人站、`play.kacyraho.site` 游局）。本文记录的是此前“根域 = 游局”的部署文件验证；双入口路由见 `docs/decisions/p4-hub-routing.md`。
>
> 日期：2026-11-25
> 范围：本地生产部署文件、Next.js standalone、Compose/Caddy 静态校验
> 结论：**部署文件已准备，本地 standalone 已通过；以下历史检查保留原状。**
> 后续状态（2026-11-25）：ICP/DNSPod/SSH 已由负责人确认；当时 Docker 未安装，80/443 未开放，真实 age 未验收。
>
> **2026-11-26 更新：轨道 A 已部署并通过线上验收，见 `docs/verification/p4-hub-track-a-deployment-acceptance.md`；P4-1 仍冻结。**

---

## 1. 交付内容

| 文件 | 说明 |
| --- | --- |
| `Dockerfile` | `deps` / `builder` / `runner` / `tools` 四阶段；runner 非 root；tools 含 age、Prisma CLI |
| `docker-compose.yml` | app、caddy、migrate、backup；命名卷、健康检查、资源/日志限制 |
| `Caddyfile` | 自动 HTTPS、根域/www 规范化、SSE 自动立即刷出、安全头、公网 `/api/health` 404 |
| `.dockerignore` | 排除 `.env`、`data`、`backups`、`*.pem`、`*.key`、`src/generated` |
| `deploy/README.md` | 本地构建、VPS 初始化、首次部署、备份、恢复、回滚、公网前检查 |
| `deploy/youju.env.example` | 生产环境变量模板（仅占位符） |
| `deploy/docker-compose.offsite.yml` | 可选异地备份目录覆盖 |
| `deploy/backup.cron.example` | 每日备份 cron 模板 |
| `scripts/prepare-standalone.mjs` | 构建后复制 `public` 与 `.next/static` |
| `scripts/start-standalone.mjs` | 本地 `npm start` 入口；加载 `.env` 并解析相对数据库路径 |
| `next.config.ts` | 启用 `output: "standalone"` |
| `package.json` | `postbuild`、`start` 改为 standalone 流程 |

---

## 2. 已验证

### 2.1 构建与运行

```powershell
npm.cmd run verify
npm.cmd run postbuild
$env:PORT="3101"
$env:HOSTNAME="127.0.0.1"
$env:DATABASE_URL="file:./.tmp/standalone/youju.db"
npm.cmd start
```

结果：

- `npm run verify` 通过：lint、typecheck、Vitest **141/141**、Next build。
- standalone `server.js` 启动成功。
- `/api/health` 返回 200，`db.ok=true`。
- 首页返回 200。
- `.next/standalone` 包含 `better-sqlite3` 的 `better_sqlite3.node`、Prisma adapter/client 与查询编译器。

### 2.2 静态校验

```powershell
# Caddy 2.11.9
caddy validate --config Caddyfile --adapter caddyfile
# Valid configuration

# Docker Compose v5.8.0
docker-compose -f docker-compose.yml config --quiet
docker-compose -f docker-compose.yml -f deploy/docker-compose.offsite.yml config --quiet
# 均 exit 0

# Hadolint 2.15.1
hadolint Dockerfile
# exit 0
```

### 2.3 本地 Caddy 反代验证（HTTP，仅测试）

用 Caddy 2.11.9 启动临时 HTTP 反代，指向本地 standalone，验证：

- `/api/health` 经 Caddy 返回 **404**；
- 首页返回 **200**；
- 响应无 `Server`、无 `X-Powered-By`；
- `X-Content-Type-Options: nosniff` 生效。

未验证 HTTPS/证书、HTTP→HTTPS、www 跳转与真实 SSE；这些必须在 VPS 上实测。

### 2.4 安全审查

- `.dockerignore` 排除 `.env`、`data`、`backups`、`*.pem`、`*.key`；构建上下文不含生产 Secret。
- runner 使用 `USER 1000:1000`，不提供 root shell 运行应用。
- app 不发布 3000；Compose 只有 Caddy 映射 80/443。
- Caddy 对公网 `/api/health` 返回 404；healthcheck 走容器内部。
- `/api/health` 不返回数据库错误细节。
- `.gitignore` 增加 `*.pem`、`*.key`，避免私钥误提交。
- 仓库根目录发现未跟踪的 `Opencode.pem`；2026-11-25 已确认为服务器登录私钥。已移出项目目录、副本核验完成、腾讯云已绑定；轮换暂不要求，如未来发现暴露则撤销/轮换。
- Next 关闭 `X-Powered-By`；Caddy 移除 `Server` / `X-Powered-By`。

---

## 3. 未验证

| 项目 | 原因 | 下一步 |
| --- | --- | --- |
| Docker 镜像构建 | 当前开发机未安装 Docker/buildx | 在安装 Docker 的机器执行 `buildx --target runner/tools` |
| linux/amd64 Prisma/better-sqlite3 ABI | 依赖 Docker 构建 | 构建后运行容器健康检查与备份脚本 |
| Compose 实际启动 | 无 Docker daemon | `docker compose up` 后检查卷权限/健康检查 |
| Caddy HTTPS 与证书 | 未部署，80/443 未开放 | DNS/ICP 已负责人确认；VPS 上配置 HTTPS 后实测 |
| SSE 不缓冲 | 未部署 | 浏览器 Network 检查 15 秒心跳与事件延迟 |
| Cookie `Secure` | 未在 HTTPS 下运行 | HTTPS 后用浏览器/Secure 属性确认 |
| VPS 初始化 | SSH 公钥已绑定（2026-11-25）；Docker/Compose 未安装 | 安装 Docker/构建镜像 |
| 真实 age 备份/恢复 | 本机真实 age 31/31；VPS/异地/独立恢复未验证 | P4-4-5 独立环境演练 |

---

## 4. 关键边界

- 未修改 P3 游戏引擎。
- 未删除/覆盖现有数据库。
- 未写生产 Secret；模板只有占位符。
- 未将 age 私钥放入仓库或 VPS。
- 未连接/修改 VPS，未开放公网。
- 未 commit / 未 push。

---

## 5. 结论

P4-4-1 的**文件准备与本地 standalone 验证**完成；P4-4-1 的**容器构建验收**尚未完成。只有 Docker 镜像构建、容器启动、Caddy HTTPS/SSE 和真实 age 恢复演练都通过后，才能进入公网小规模测试。
