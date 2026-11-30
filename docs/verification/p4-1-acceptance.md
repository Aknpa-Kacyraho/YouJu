# P4-1 验收报告：数据安全基线

> 日期：2026-11-24
> 状态：**实现完成；本机真实 age 测试套件 31/31 通过（2026-11-26 两次）；本机测试备份恢复演练通过；生产 identity 已生成并本地验证（2026-11-26）；2026-11-28 已完成 VPS 真实备份、真实电脑离线副本、WSL2 独立恢复、生产 migration；生产管理员 TOTP/E 未完成，P4-1 正式签署待最终验收**
> 部署形态：**VPS + Docker + Caddy**
> 范围：一致性备份、age 加密、恢复、迁移前保护、失败告警
> 不包含：HTTPS/Caddy、TOTP、UI、P3 游戏引擎改动

---

## 1. 交付内容

### 1.1 一致性备份

- 使用 SQLite `better-sqlite3` 原生 `.backup`，不是复制主数据库文件。
- 备份期间允许正常读写，WAL 由 SQLite backup API 处理。
- 备份后执行：
  - `PRAGMA integrity_check`
  - `PRAGMA foreign_key_check`
  - 关键表检查（user/account/session/Game/GameDay/Submission/SubmissionRevision/GameSnapshot/AdminAuditLog 等）
  - 未完成 migration 检查
- 校验失败不进入保留目录、不上传异地、不标记成功。
- 产物：
  - `backups/daily/youju-<timestamp>-<id>.db.gz.age`
  - `.sha256`
  - `.meta.json`
- 保留：daily 14 天，weekly 56 天（周日/强制）。
- 异地：`BACKUP_OFFSITE_DIR` 复制并校验哈希；对象存储可用 rclone 同步。
- 失败：清理 staging，退出码非 0，发送 `backup_failed` webhook。

### 1.2 age 加密

- 先 gzip，再 `age -r <recipient>`。
- 备份服务器只需公钥；解密私钥不得位于备份目录/数据库目录/仓库。
- 恢复脚本拒绝位于备份目录内的 identity。
- 实现文件：`scripts/p4-1-lib.mjs`、`scripts/backup-db.mjs`、`scripts/restore-db.mjs`。
- 环境变量与运维步骤已写入 `docs/ops.md`。

### 1.3 恢复

- `age -d -i <identity>` 解密 → gunzip → 临时数据库。
- 在写入目标前完成：
  - integrity_check
  - foreign_key_check
  - 关键表
  - migration 完成状态
- 默认拒绝覆盖已存在目标。
- `RESTORE_FORCE=true` 时旧目标改名为 `.pre-restore-<timestamp>`，不删除。
- `restore-smoke.mjs` 校验迁移、用户、账号、游戏、Day、Revision、Snapshot、Audit。
- 恢复后启动生产服务器验证：
  - 管理员登录；
  - 管理员游戏列表；
  - 房间创建/读取；
  - `SETTLING → LOCKED` 启动恢复；
  - SYSTEM 审计。

### 1.4 迁移前保护

- `npm run db:deploy` 改为：
  1. 现有数据库一致性备份；
  2. 备份失败停止；
  3. `prisma migrate deploy`。
- `npm run db:deploy:raw` 仅用于可丢弃的本地/测试数据库。
- 新增 `db:backup`、`db:restore`、`db:restore:smoke` 脚本命令。

### 1.5 告警接口

- `BACKUP_ALERT_WEBHOOK`：
  - `backup_failed`
  - `restore_failed`
  - `migration_failed`
  - `migration_safe_failed`
- Webhook 失败只记录日志，不掩盖原始失败。

---

## 2. 验收结果

P4-1 验收脚本：

```text
scripts/p4-1-acceptance.mjs
31/31 checks passed
```

覆盖：

| 项目 | 结果 |
| --- | --- |
| 可写状态下一致性备份 | 通过 |
| 备份 integrity_check | 通过 |
| gzip + age 格式加密 | 通过（测试替身） |
| checksum / metadata sidecar | 通过 |
| offsite 复制与哈希 | 通过 |
| daily 保留与过期清理 | 通过 |
| 无明文数据库进入保留目录 | 通过 |
| 缺少 recipient 备份失败 | 通过 |
| 备份失败 webhook | 通过 |
| 损坏源数据库备份失败 | 通过 |
| 错误 identity 恢复失败且不创建目标 | 通过 |
| 损坏加密备份恢复失败且不创建目标 | 通过 |
| 已存在目标默认拒绝覆盖 | 通过 |
| 合法备份恢复到全新目标 | 通过 |
| 恢复库基础完整性/关键表 | 通过 |
| 恢复库业务数据 smoke | 通过 |
| 恢复库启动生产服务器 | 通过 |
| 恢复库 SETTLING → LOCKED | 通过 |
| 恢复库 SYSTEM 审计 | 通过 |
| 恢复后管理员登录 | 通过 |
| 恢复后管理员游戏数据 | 通过 |
| 恢复后房间创建/读取 | 通过 |
| 迁移前自动备份 | 通过 |
| `npm run verify` | 通过（141/141） |

证据：

```text
data/p4-1-acceptance-evidence.json
```

---

## 3. 真实 age 验证边界

本机 Windows 环境没有 `age` CLI，GitHub release 下载多次超时。

本次验收使用 `scripts/p4-test-age-*.cmd` 测试替身验证：

- CLI 参数契约；
- 加密文件头；
- 正确/错误 identity；
- 损坏备份。

**这不等价于真实 age CLI 互操作验证。** 2026-11-26 已在本机 WSL 完成真实 age 验收，见 3.1；VPS 生产备份与独立机器恢复仍未完成。

### 3.1 本机真实 age 结果（2026-11-26）

环境：

- WSL 3.0.1 + Ubuntu 26.04.1，Node 26.7.0。
- 验收使用从 `youju-tools:0.1.0` 复制的 age / age-keygen 1.1.1，与生产 tools 容器版本一致；WSL apt 的 age 1.2.1 未用于验收。
- 完整仓库副本 `/root/youju-acceptance`，生产构建 `.next` 可用。
- `P4_AGE_BIN=/root/youju-acceptance/bin/age`、`P4_AGE_KEYGEN_BIN=/root/youju-acceptance/bin/age-keygen`，未设置 `P4_ALLOW_TEST_AGE`。

结果：

```text
[p4-1] 31/31 checks passed
encryptionMode: external-age
failed: 0
```

证据与报告：

```text
docs/verification/p4-1-real-age-local-evidence.json
docs/verification/p4-1-real-age-local-acceptance.md
```

这证明真实 age CLI 的加密/解密、失败注入、恢复 smoke、`SETTLING → LOCKED` 和迁移前备份可在本机通过。仍不能替代 VPS 生产备份、真实异地目标与独立机器恢复。

正式签署 P4-1 前，必须验证真实 age/age-keygen：生产备份/恢复使用 `youju-tools` 容器内的真实 age；验收脚本在完整仓库的 Linux/WSL/CI 环境运行。宿主机无需安装 `age`。

1. 构建或加载 `youju-tools` 镜像，确认容器内 `age --version` / `age-keygen --version` 为真实 1.x CLI。
2. 在离线/独立环境用 `age-keygen` 生成真实 identity；VPS 只保存公钥 recipient。
3. 设置真实 `BACKUP_AGE_BIN`、`BACKUP_AGE_RECIPIENT`；恢复环境设置 `BACKUP_AGE_IDENTITY`。
4. 在完整仓库的 Linux/WSL/CI 环境以 `P4_AGE_BIN=/usr/bin/age` 重新运行 `scripts/p4-1-acceptance.mjs`，确认 `encryptionMode` 不是 test-shim；最小 tools 镜像不包含 `.next`/`src`，不要直接在其中运行该脚本。
5. 在 VPS 执行真实备份，并在独立环境用私钥恢复。
6. 执行失败注入与业务 smoke。

不要为了 P4-1 在 VPS 宿主机额外安装 apt `age` 来代替 tools 镜像；真实 age 以 tools 容器为准。执行清单见 `docs/verification/p4-1-real-age-execution-checklist.md`。

在 VPS 生产备份、真实异地与独立恢复完成前，P4-1 只能认定为“本地真实 age 已通过、待 VPS/异地/独立恢复验收”。

---

## 4. 文件变更

```text
新增：
scripts/p4-1-lib.mjs
scripts/backup-db.mjs
scripts/restore-db.mjs
scripts/restore-smoke.mjs
scripts/migrate-deploy-safe.mjs
scripts/p4-1-acceptance.mjs
scripts/p4-test-age-shim.mjs（仅本地验收替身）
scripts/p4-test-age-keygen.mjs
scripts/p4-test-age-shim.cmd
scripts/p4-test-age-keygen.cmd
docs/verification/p4-1-acceptance.md

修改：
package.json（db:backup / db:restore / db:deploy safe）
docs/ops.md（备份、恢复、迁移、密钥）
docs/decisions/p4-risk-register.md
AGENTS.md / PROJECT_PLAN.md / README.md
```

---

## 5. VPS 真实环境状态（2026-11-25）

> 2026-11-28 更新：本节为 2026-11-25 历史状态；VPS 真实备份、离线副本、WSL2 独立恢复和生产迁移已完成，见 `docs/verification/t-076-production-cutover-20261128.md`。E（生产管理员 TOTP / play 开放）仍未完成。

已确认目标部署形态：

```text
Ubuntu Server 26.04 LTS
2 vCPU / 2GB RAM / 50GB SSD / 4Mbps
Docker + Caddy + 单实例 Node + SQLite + SSE
```

当前状态（2026-11-25，含后续更新）：

- VPS 已购买并运行：Ubuntu 26.04 LTS x86_64，2 vCPU / 1.9GiB RAM / 2GiB swap / 41GB 可用。
- SSH 公钥已于 2026-11-25 绑定；80/443 仍未开放。
- 已安装：git、curl、ufw；未安装：Docker/Compose、Caddy、Node。宿主机不需要安装 age。
- apt 候选：docker.io 29.1.3、docker-compose-v2 2.40.3、caddy 2.6.2（使用 Caddy 容器，不装 apt 版本）。
- ICP/DNSPod 已由负责人确认（2026-11-25）：个人主体，三域名已备案；A 记录均指向 `106.55.31.152`。
- 真实 age 已在本地 `youju-tools` 镜像验证（1.1.1）；VPS 容器尚未加载镜像；宿主机不安装 age。
- 本机同机恢复已通过；独立机器/VPS 生产恢复未执行。
- 容器化迁移/备份服务尚未落地。

仓库部署准备审计与实施计划见：

```text
docs/decisions/p4-4-vps-deployment-plan.md
```

在 VPS 生产备份与独立恢复演练完成前，P4-1 不正式关闭。

---

## 6. 残余风险

1. **本机真实 age 与恢复演练已通过；VPS/真实电脑副本/独立机器验收未完成**：VPS 生产备份与独立机器恢复仍为阻塞项。
2. **异地存储**：目前是目录复制；当前轻量标准要求至少一份离线副本离开 VPS，对象存储为未来可选。
3. **定时任务**：cron/系统计划任务尚未在服务器实际配置。
4. **完整 Docker/Caddy 部署**：P4-4 范围。
5. **真实生产库恢复演练**：只在验收测试库完成，生产副本需再演练。
6. **密钥丢失/轮换**：脚本会拒绝错误密钥，但密钥托管流程需人工确认。
7. **P4-1 不包含 HTTPS/TOTP/UI**。
8. **未 commit、未 push**。
