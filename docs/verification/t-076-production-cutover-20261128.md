# T-076 生产切换记录：A→D 完成，E 待管理员 TOTP

> 日期：2026-11-28
> 授权：用户明确 **A→B→C→D→E 顺序授权、自动执行、最后统一报告**；E 只在 D 通过后开放，D 失败则停止。
> 当前结论：**A/B/C/D 完成；E 未开放，`play.kacyraho.site` 仍 404。** 阻塞点是生产管理员 TOTP 的人类绑定步骤。
> 边界：未 commit/push；未开放 play；未删除数据卷。

## 1. A：只读审计

VPS：`ubuntu@106.55.31.152`，Ubuntu 26.04 LTS。

| 项目 | 结果 |
|---|---|
| 资源 | 2 vCPU / 1.9GiB RAM / 2GiB swap / 49G 盘（39G 可用，18%） |
| Docker | 29.1.3，Compose 2.40.3，active/enabled |
| 容器 | `youju-app-1`（`youju:0.1.0`，healthy，内部 3000）；`youju-caddy-1`（80/443） |
| 数据卷 | `youju_data` 436K（`youju.db` 396K，WAL 0）；`youju_backups` **空** |
| 端口/防火墙 | 22/80/443；UFW active |
| `/opt/youju` | `.env` 600；Caddyfile/docker-compose 664；无备份脚本/cron |
| 公开端点 | 根域 200；play 404；www 301 |
| 数据库 | 8 条 migration；待 `p4_2_3_admin_totp`、`feedback_entry` |
| 备份自动化 | **无 YouJu cron/timer** |

A 未做任何写操作；仅发现并记录问题。

## 2. B：真实备份与离线副本

### 2.1 配置

- `BACKUP_AGE_RECIPIENT` 原为空，备份脚本按安全策略拒绝。
- 写入 P4-1 文档记录的生产 recipient 公钥（`age126la...8vzf`）；`.env` 保持 600。
- tools 容器内 `age 1.1.1` 可用。

### 2.2 备份

```text
backup_succeeded reason=manual
file=/app/backups/daily/youju-20261128T050158422Z-cee2a97f.db.gz.age
bytes=9987
```

校验：

- `sha256sum -c`：`OK`
- sha256：`7f40481aafdd279319cea158bcb4f6fe98888330f054f28b9303079f1310616f`
- age 头：`age-encryption.org/v1`
- meta：`integrity=ok`、20 表、8 migrations、users/games 等均为 0
- 离线副本：`D:\YouJu-Backups\youju-20261128T050158422Z-cee2a97f.db.gz.age`（迁移前，8 migrations）
- 迁移后离线副本：`D:\YouJu-Backups\youju-20261128T052336342Z-6f33cdff.db.gz.age`（10 migrations）
- 本地重新计算 sha256、meta 与 age 头全部一致。

### 2.3 发现与修复

- 旧 tools 0.1.1 会在 `staging/` 留下 SQLite `-shm/-wal` 明文残留。
- 已清理当前残留；修复 `scripts/p4-1-lib.mjs` 的 cleanup，构建 `youju-tools:0.1.2` 并部署。
- 用 0.1.2 重新备份后，`staging/` 文件数 0。

## 3. C：从离线副本独立恢复

环境：本机 WSL2 隔离 Docker，不在 VPS。

- 备份：`D:\YouJu-Backups\youju-20261128T050158422Z-cee2a97f.db.gz.age`
- identity：`D:\YouJu-Secrets\youju-production-identity.txt`，只读挂载；未读取/回显/复制私钥内容。
- `age-keygen -y` 输出 recipient 与 VPS 配置一致：`age126la...8vzf`。
- `scripts/restore-db.mjs` 解密 + gunzip + 恢复到全新 `/restore/youju.db`：

```text
restore_succeeded tables=20 migrations=8
restore_smoke_succeeded integrity=ok tables=20 migrations=8 requireData=false
```

- 生产库为空（0 users/rooms/games），所以业务 smoke 只能验证 schema/integrity，不能验证真实业务行；这是数据现状，不是跳过恢复。
- 明文恢复库位于 WSL `/tmp`，验证后删除；未写入仓库或备份目录。
- 迁移后再次把最新备份 `youju-20261128T052336342Z-6f33cdff.db.gz.age` 复制到 `D:\YouJu-Backups`，本地 sha256/meta/age 头一致；在 WSL2 独立环境再次恢复：`tables=22 migrations=10`、`integrity=ok`，smoke 通过。说明当前 schema 的备份也可独立恢复。

## 4. D：生产切换

### 4.1 镜像

本机 WSL2 构建，VPS 只 `docker load`：

- `youju:0.1.1`（426MB）
- `youju-tools:0.1.1`（2.12GB）
- `youju-tools:0.1.2`（备份 cleanup 修复）

### 4.2 变更前备份

- `youju-20261128T051856755Z-5c005476.db.gz.age`：sha256 OK，8 migrations
- `youju-20261128T051914877Z-c5cbdcc6.db.gz.age`：pre-migrate，sha256 `e5f783...f139e2`，8 migrations

### 4.3 迁移

- 停 app；用新 tools 执行 `migrate-deploy-safe.mjs`。
- 自动先做 pre-migrate 备份，再应用：

```text
20261126120000_p4_2_3_admin_totp
20261128043823_feedback_entry
migration_succeeded
```

- 生产库：10 条 migration，`Feedback` 表存在。

### 4.4 启动与健康

- `youju-app-1`：`youju:0.1.1`，healthy。
- 内部 `GET /api/health`（Host play）：200；DB ok；migrations 10，latest `feedback_entry`；无 unfinished/stale。
- 内部 `GET /feedback`：307 → `/enter`（未登录正常）。
- 根域：200；www：301；**play：404（E 未执行）**。

### 4.5 Post-migration 备份

```text
youju-20261128T052336342Z-6f33cdff.db.gz.age
bytes=10505
sha256=5a65d23ee87ad716d4bf01b0a4200c0687e9a2d171d5a5037c2f6071c4cb20bc
integrity=ok tables=22 migrations=10
```

### 4.6 备份自动化

- 安装 `/etc/cron.d/youju-backup`：每天 03:15 执行 `docker compose --profile tools run --rm backup`。
- 安装 `/etc/logrotate.d/youju-backup`：周轮转 8 份、压缩。
- `cron` active；每周仍需人工把最新加密备份复制到离线目录。
- 未配置 `BACKUP_ALERT_WEBHOOK`；当前靠每周人工检查日志。

## 5. 回滚资产

- 旧 app 镜像 `youju:0.1.0` 仍在 VPS。
- 迁移前备份：`051856`、`051914`（8 migrations）。
- Caddyfile 未修改，play 仍 404。
- 回滚步骤：停 app → `.env` 改回 `youju:0.1.0` → 用 pre-migrate 备份恢复 data 卷 → 启动旧 app；不自动 down migration。

## 6. E 状态：BLOCKED（管理员 TOTP + 域名备案/接入）

未开放 play。当前状态：

1. **管理员账号已创建**：`kacyraho@163.com` / `Kacyraho`，role=ADMIN、status=ACTIVE、account=1、Session=0、TOTP 未绑定。密码由用户在本机环境变量设置，未经过聊天/仓库/日志。
2. **TOTP 未绑定**：需要持有人本人在 `/admin/security` 完成；应用侧绑定/错误码/重登录/恢复码一次性已用独立 e2e 库本地演练通过（`t-078-admin-totp-browser-drill.md`）；当前 play 仍 404。
3. **域名外部访问部分恢复**：根域 `https://kacyraho.site` 浏览器 200；但 `http://play.kacyraho.site` 仍 302 到 DNSPod `webblock.html?d=play.kacyraho.site`，HTTPS 被 reset。VPS 本机根域 200、play 404。**ICP 个人备案已提交、审核中**（用户最新口径）；`play` 子域被备案/接入层拦截，不是 Caddy 故障。备案完成前不得开放 play，也不得用隧道/镜像绕过给玩家使用。
4. **临时 IP 白名单已回滚**：曾按授权临时只允许 `156.243.244.147` 访问 play；因外部域名被阻断，无法完成 TOTP，已恢复 Caddyfile 到 play 全路径 404。
5. **Caddy play 切换**：未执行。
6. **公开 smoke**：未执行。

在 TOTP 绑定和域名备案/接入恢复前，play 保持 404；不会因为 D 完成自动开放。

## 7. 证据与边界

- 本记录 + `t-075-feedback-entry.md` + `t-075-local-migration-compatibility.md` + `t-075-launch-gates.md`。
- 未 commit/push；未删除数据/备份卷；未把私钥、密码、Secret 写入仓库或对话。
