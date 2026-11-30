# 运维与安全手册（P4-1 版）

> 正式公网部署在 P4；P4-1 已实现一致性备份、age 加密、恢复与迁移前保护。实际 VPS/Docker/Caddy 步骤在 P4-4 完善。

## 1. Session 安全策略（方案 A）

- Better Auth 1.7.27，Session 7 天，24 小时刷新。
- 接受 Better Auth 默认：`session.token` 在数据库中为明文；Cookie 为 `token.signature`。
- 补偿措施：
  - 数据库文件仅运行用户可读写；
  - 备份必须加密，且与数据库分离存放；
  - `BETTER_AUTH_SECRET` 独立于数据库，不提交 Git、不输出日志；
  - 会话可撤销；
  - 泄露时轮换 secret + 全部 Session 失效。
- `BETTER_AUTH_SECRET` 也用于加密 TOTP secret 与恢复码；轮换后旧 TOTP 无法解密，必须用 `npm run admin:reset-2fa -- <email>` 清除并让管理员重新绑定。

## 2. 数据库文件权限

Linux（生产）：

```bash
chmod 700 data backups
chmod 600 data/youju.db data/youju.db-wal data/youju.db-shm
```

Windows（开发/自托管）：

```powershell
icacls data /inheritance:r /grant:r "$env:USERNAME:(OI)(CI)(F)"
icacls backups /inheritance:r /grant:r "$env:USERNAME:(OI)(CI)(F)"
```

- 不要把 `data/` 或 `backups/` 放在 Web 可访问目录。
- 运行应用的账号与备份账号尽量分离。

## 3. Secret 管理

- `BETTER_AUTH_SECRET` 至少 32 字节随机值；只放在服务器环境变量或密钥管理。
- 不写入 `.env.example`、代码、日志、截图、Issue。
- 本地生成：`openssl rand -base64 32`（或 `node -e "..."`，不要打印到日志）。
- 轮换步骤：
  1. 生成新 secret；
  2. 更新环境变量；
  3. 重启应用（旧 Cookie 失效）；
  4. 执行 `npm run admin:revoke-sessions`，清空全部数据库 Session；
  5. 记录轮换时间、原因、影响范围；
  6. 通知用户重新登录。

## 4. Session 撤销

| 场景 | 操作 |
| --- | --- |
| 当前设备登出 | Better Auth `POST /api/auth/sign-out` |
| 当前用户全部设备 | `POST /api/auth/logout-all` |
| 管理员撤销指定用户 | `POST /api/admin/users/:id/sessions/revoke` |
| 全部用户（应急） | `POST /api/admin/security/revoke-all-sessions` + 确认 `{ "confirm": true }` |
| CLI 全量撤销 | `npm run admin:revoke-sessions` |
| 管理员 TOTP 重置 | `npm run admin:reset-2fa -- <email>`（同时删除该管理员全部 Session） |

- 管理员操作写 `AdminAuditLog`。
- 封禁用户时同时删除其全部 Session。

### 4.1 管理员 TOTP

- 管理 API 要求管理员已绑定 TOTP；未绑定时，管理 API 返回 403 `TOTP_SETUP_REQUIRED`。
- 首位管理员创建后，登录会进入 `/admin/security` 完成绑定；普通用户不能进入该流程。
- 恢复码只在绑定成功时展示一次，插件加密存储；每个恢复码只能消费一次。
- 每次登录都验证 TOTP，不使用“信任设备”；不要在客户端保存恢复码或 secret。
- 重置使用 `npm run admin:reset-2fa -- <email>`，清除 TOTP、恢复码和全部 Session，并写 `ADMIN_TOTP_RESET` 审计；不提供网页禁用/重置入口。

## 5. 备份与恢复（P4-1 已实现）

### 5.1 设计约束

- 使用 SQLite 原生 `.backup`，不直接复制运行中的数据库文件；正常读写期间可备份。
- WAL 由 SQLite backup API 处理；备份完成后执行 `PRAGMA integrity_check` 和 `PRAGMA foreign_key_check`。
- 校验失败不得进入保留目录、不得上传异地、不得标记成功。
- 备份先 gzip，再使用 `age` 加密。
- 公钥可放在服务器；解密私钥不得在服务器备份目录、数据库目录或代码仓库中。
- 恢复目标必须是独立路径；默认拒绝覆盖已存在文件。
- 恢复验证分两层：基础完整性 + 业务数据/启动恢复 Smoke Test。

### 5.2 age 密钥

在独立恢复环境生成密钥：

```bash
mkdir -p ~/.config/youju
age-keygen -o ~/.config/youju/age-identity.txt
chmod 600 ~/.config/youju/age-identity.txt
```

- `Public key: age1...` 只放到备份服务器的环境变量 `BACKUP_AGE_RECIPIENT`。
- 私钥文件只保存在恢复环境/密钥管理系统，不随备份上传。
- `p4-1-lib` 会拒绝位于 `BACKUP_DIR` 内的 identity 路径。
- 必须定期验证私钥可用；私钥丢失时备份不可恢复。

### 5.3 备份

环境变量：

```bash
DATABASE_URL="file:./data/youju.db"
BACKUP_DIR="/srv/youju/backups"
BACKUP_OFFSITE_DIR="/mnt/offsite/youju"
BACKUP_AGE_RECIPIENT="age1..."
BACKUP_AGE_BIN="age"
BACKUP_KEEP_DAYS="14"
BACKUP_WEEKLY_KEEP_DAYS="56"
BACKUP_ALERT_WEBHOOK="https://..."
```

执行：

```bash
npm run db:backup
```

产物：

```text
backups/daily/youju-<UTC timestamp>-<id>.db.gz.age
backups/daily/...sha256
backups/daily/...meta.json
backups/weekly/...（默认周日；可用 BACKUP_WEEKLY_FORCE=true）
```

- 本地保留 14 天；每周副本保留 56 天。
- `BACKUP_OFFSITE_DIR` 可为挂载的异地盘；对象存储可在备份成功后用 rclone 同步，脚本本身只负责复制到指定目录并校验哈希。
- 失败时发送 `backup_failed` webhook，退出码非 0；不影响现有数据库。

建议 cron（VPS）：

```cron
0 3 * * * flock -n /tmp/p4-db-backup.lock /opt/youju/db-backup.sh >> /opt/youju/db-backup.log 2>&1
20 3 * * * /opt/youju/studio-backup.sh >> /opt/youju/studio-backup.log 2>&1
```

> **2026-11-29 已收口 P4-1-OPS**：VPS 安装 `/opt/youju/db-backup.sh`，tools 容器只读数据卷、无网络、非 root，03:00 运行现有 `db:backup`，与 03:20 内容库备份分开。手动备份 age 头/SHA-256/meta 正常，临时身份恢复/基础 Smoke 通过；生产 age identity 仍只在离线恢复环境。详见 `docs/verification/p4-1-ops.md`。源文档中的旧 `cd /srv/youju` 示例是早期方案，实际路径以 VPS 为准。

### 5.3.1 文件型内容库（STUDIO-DATA-01）

`data/studio/{games,posts,music,media}.json`、对应 `.bak` 与 `data/media/*` 现在有独立的每日备份，**不混入 SQLite 备份**：

```bash
# 本地/恢复环境
STUDIO_DATA_DIR=data/studio STUDIO_BACKUP_DIR=backups/studio npm run studio:backup
STUDIO_DATA_DIR=data/studio RESTORE_STUDIO_BACKUP=... RESTORE_STUDIO_DIR=/tmp/restore \
  STUDIO_MEDIA_TARGET_DIR=/tmp/restore-media npm run studio:restore
```

- 产物：`backups/studio/daily/studio-<UTC>-<id>.tar.gz[.age]` + `.sha256` + `.meta.json`。
- manifest 记录每个 JSON 的大小、SHA-256、Zod 校验结果、records 和版本，媒体二进制记录大小/SHA-256；`.bak` 允许 `valid:false`。
- 默认保留 30 daily / 8 weekly；`STUDIO_BACKUP_KEEP_DAILY` / `STUDIO_BACKUP_KEEP_WEEKLY` 可覆盖。
- 生产 VPS 使用 `youju-tools` + `/opt/youju/studio-tools` 只读挂载，备份写入 `youju_backups` 卷；cron：

```cron
20 3 * * * /opt/youju/studio-backup.sh >> /opt/youju/studio-backup.log 2>&1
```

- age 私钥不在 VPS；真实恢复必须在独立恢复环境用 owner 的 identity 解密。当前生产快照只有 `games.json`（`posts.json`/`music.json` 尚未创建）。
- `audit.log` 不在快照内。
- **不要因为 `db:backup` 成功就认为内容库已受保护**：两条路径独立，检查 `backups/studio/` 的 sidecar 和 cron 日志。

### 5.4 恢复

在独立恢复环境：

```bash
RESTORE_BACKUP="/srv/youju/backups/daily/youju-....db.gz.age" \
RESTORE_DB_PATH="/srv/youju-restore/data/youju.db" \
BACKUP_AGE_IDENTITY="$HOME/.config/youju/age-identity.txt" \
npm run db:restore
```

- 默认拒绝覆盖已存在的 `RESTORE_DB_PATH`。
- 显式 `RESTORE_FORCE=true` 时，旧目标会改名为 `.pre-restore-<timestamp>`，不删除。
- 解密、解压、完整性校验、关键表与 migration 校验在写入目标前完成。
- 恢复后执行：

```bash
RESTORE_DB_PATH="/srv/youju-restore/data/youju.db" \
RESTORE_SMOKE_REQUIRE_DATA=true \
npm run db:restore:smoke
```

业务 Smoke Test：

1. 用恢复库启动生产构建。
2. `/api/health` 返回 200。
3. 管理员登录成功。
4. 房间列表/创建可用。
5. 长期游戏列表与 Day 可读。
6. 公开历史报告可读。
7. Submission/Revision、Snapshot、AdminAuditLog 存在且可读。
8. 若存在 `SETTLING`，启动恢复将其改为 `LOCKED`，保留 `settlementSeed`/`previewHash`/`previewedAt`，并写 SYSTEM 审计；不自动 apply。

恢复完成后如需迁移：

```bash
# 在恢复库环境，先确认备份策略后执行
npm run db:deploy
```

### 5.5 迁移前保护

- 生产发布使用：

```bash
npm run db:deploy
```

该命令会先对现有数据库执行一致性备份；备份失败则停止迁移。

- `npm run db:deploy:raw` 仅用于可丢弃的本地/测试数据库，不得用于生产。
- 迁移前必须在 staging 预演；失败停止，不自动执行破坏性回滚。
- 迁移前备份失败、备份校验失败、加密失败、上传失败均视为部署失败。

### 5.5.1 升级顺序与回滚（2026-11-28 本地兼容验证）

本地已在开发库副本上验证三条 pending migration（`p3_3_snapshot_attempt_identity`、`p4_2_3_admin_totp`、`feedback_entry`）可从旧库升级、数据不丢、索引/新表正确；证据 `docs/verification/t-075-local-migration-compatibility.md`。

生产顺序固定为：

1. 本地构建新镜像并传送到 VPS；不在 VPS 上 `npm ci`/`next build`。
2. 停旧 app，保留旧镜像。
3. 执行 `npm run db:deploy`：先一致性备份 + age 加密，再 `prisma migrate deploy`；备份/加密/迁移任一步失败即停止。
4. 启动新 app，检查 `/api/health`、登录、房间、对局、SSE。
5. 若新版本失败：停新 app，用迁移前备份恢复到空目标库，启动旧镜像；不执行自动 down migration。
6. 不在新代码启动前跳过迁移；新代码依赖 `twoFactorEnabled`/`twoFactor` 等新结构。

本地验证只证明 migration SQL 与 SQLite 数据兼容；**真实 VPS 磁盘/锁/备份/独立恢复仍需 P4-1 授权验收**。

## 6. 部署前检查（P4）

- HTTPS 生效，Cookie `Secure` 实际出现。
- 管理员 TOTP：本机已实现；部署后必须由生产管理员完成绑定并登录验证。
- 数据库/备份权限符合本文件。
- Secret 未进入日志/仓库。
- 默认管理员密码未使用；管理员由 CLI 创建。
- 全量 Session 撤销流程演练通过。

---

## 7. P4-4 VPS 部署准备

当前目标部署形态：**Ubuntu Server 26.04 LTS + Docker + Caddy + 单实例 Node + SQLite + SSE**。

完整实施计划：`docs/decisions/p4-4-vps-deployment-plan.md`。
双入口路由设计：`docs/decisions/p4-hub-routing.md`。
可执行部署手册：`deploy/README.md`。

> **P4-HUB Phase 0 已确认双入口**：`kacyraho.site` 个人站，`play.kacyraho.site` 游局。当前 `Caddyfile`/Compose/env 仍是根域旧方案，P4-4 实施时更新；Phase 0 不修改配置，也不要按旧手册上线。

当前状态：

- VPS 已购买并运行（Ubuntu 26.04 LTS x86_64，广州四区；2GB RAM，2GB swap，41GB 可用）。
- SSH 公钥尚未绑定；22/53/323 监听，80/443 未开放。
- 已安装：git、curl、ufw。
- 未安装：Docker/Compose、Caddy、Node；age 不需要装宿主机，由 `tools` 镜像提供。
- apt 候选：docker.io 29.1.3、docker-compose-v2 2.40.3、caddy 2.6.2（使用 Caddy 容器，不装 apt 版本）。
- 已有：`output: "standalone"`、Dockerfile（runner/tools）、`docker-compose.yml`、`Caddyfile`、`.dockerignore`、生产 env 模板、部署手册。
- 本地已验证：`npm run build`、standalone 启动、`/api/health` 200、首页 200。
- 未验证：Docker 镜像构建、linux/amd64 native ABI、Compose 配置、Caddy HTTPS/SSE。
- 未完成：VPS 初始化、SSH 密钥绑定、真实 age 验证、HTTPS、ICP 备案、公网前检查。

硬性约束：

- 不在 VPS 上执行 `next build`；本地构建 linux/amd64 镜像后推送/传输。
- app 容器不直接暴露 3000；只让 Caddy 暴露 80/443。
- SQLite `data/` 和 `backups/` 必须使用持久化 volume。
- 数据库迁移由独立 tools/migrate 步骤执行，且先备份。
- age 私钥只保存在独立恢复环境，VPS 只放公钥 recipient。
- 游局公开邀请真实用户前，完成 HTTPS/TOTP/CSP；轨道 A 仅个人站时不暴露管理面。

### 7.1 VPS 初始化顺序

1. 非 root 用户 + SSH key + 禁用密码。
2. UFW：22/80/443；不开放 3000。
3. Docker Engine + Compose plugin。
4. 2GB swap（2GB RAM 环境）。
5. 数据/备份目录权限；不在 Web 可访问目录。
6. 本地构建镜像 → 传输/registry → VPS 导入。
7. 手动运行 `migrate` 服务 → 启动 app → Caddy。
8. 真实 age 备份 + 独立恢复演练。
9. 公网前检查。

### 7.2 2GB RAM 注意事项

- 禁止在 VPS 上构建 Next/Prisma。
- app 内存限制建议 768MB～1GB，观察后调整。
- 备份/恢复使用 tools 容器，低峰执行。
- 开启 swap，监控磁盘/内存/备份失败。

### 7.3 容器化运维命令

在 VPS 的 `/opt/youju` 执行：

```bash
# 迁移（先停止 app，再做迁移前备份；首次空库跳过备份）
docker compose stop app
docker compose --profile tools run --rm migrate
docker compose up -d app caddy

# 手动备份
docker compose --profile tools run --rm backup

# 查看服务状态与日志
docker compose ps
docker compose logs --tail=200 app
docker compose logs --tail=100 caddy

# 重启 app（不重建）
docker compose restart app

# 更新镜像后重建 app
docker compose up -d app caddy
```

- `app` 的 3000 端口只暴露在 Docker 内部网络，不映射到宿主机；Docker 发布端口会绕过 UFW，只发布 80/443，并同步腾讯云安全组。
- `/api/health` 由 Caddy 对公网返回 404；容器 healthcheck 直接访问 `app:3000`。
- 备份文件在 `youju_backups` 命名卷；取出方式见 `deploy/README.md`。
- 生产环境不要执行 `prisma migrate reset` / `db push`，不要直接编辑 SQLite 文件。
- 不要执行 `docker compose down -v` 或 `docker system prune --volumes`；这会删除 `data`/`backups` 命名卷。
