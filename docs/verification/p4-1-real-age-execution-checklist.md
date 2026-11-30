# P4-1 真实 age 执行清单（准备阶段）

> 日期：2026-11-25
> 状态：**清单已准备，尚未执行；未连接 VPS；等待明确授权**
> 目标：把本地测试替身的 31/31 升级为真实 age CLI + 真实备份 + 独立恢复 + 失败注入验收
> 依据：`docs/verification/p4-1-acceptance.md`、`docs/decisions/p4-4-vps-deployment-plan.md`、`docs/ops.md`、`deploy/README.md`、`scripts/p4-1-*.mjs`、`Dockerfile`

---

## 0. 先修正常见误区

**生产备份/恢复使用 `youju-tools` 镜像内的真实 age；验收测试套件在完整仓库的 Linux/WSL/CI 环境运行。**

- `Dockerfile` 的 `tools` 阶段已安装 Debian `age` 包。
- 宿主机不需要 `age`；备份/恢复通过 tools 容器执行。
- 验收时必须确认容器内是真实的 `/usr/bin/age`，不是 Windows 的 `.cmd` 测试替身。
- P4-1 验收文档已改为 tools 镜像口径；不要为了验收在宿主机额外安装 apt age 代替镜像。

---

## 1. 当前进展

已完成（2026-11-26）：

- 本机 WSL2 + Docker Engine 环境可用；Ubuntu/Docker 数据在 D:。
- `youju-tools:0.1.0` 构建成功；容器内 age / age-keygen 1.1.1。
- 本机真实 age 测试套件 **31/31 通过**（2026-11-26 两次），`encryptionMode=external-age`，0 失败；本机测试备份恢复演练通过。
- 覆盖备份、加密、校验、失败注入、恢复 smoke、`SETTLING → LOCKED`、迁移前备份。

仍未完成：

- VPS 上的真实生产数据库备份与 tools 容器运行。
- 真实离线副本目标（自己的电脑；对象存储为未来可选）。
- 独立机器使用离线私钥恢复。
- 生产规模数据、VPS 重启恢复、正式 P4-1 签署。
- age recipient/identity 的生产保管流程、告警 webhook。

本文件是执行清单；本机结果见 `docs/verification/p4-1-real-age-local-acceptance.md`，证据见 `docs/verification/p4-1-real-age-local-evidence.json`（首次）和 `docs/verification/p4-1-acceptance-evidence.json`（复验）。

---

## 2. 安全规则

- 不在聊天、日志、仓库、镜像或备份目录中记录 age 私钥。
- 私钥只在独立恢复环境；VPS 只保存公钥 recipient。
- 不使用唯一生产数据库做失败注入；失败注入只在隔离副本/测试库。
- 恢复目标必须是新路径；默认拒绝覆盖已有数据库。
- 不把 `Opencode.pem` 当作 age 密钥；两者用途不同。
- 所有 VPS/容器操作都需要单独授权；本清单不构成授权。

---

## 3. 阶段 A：本机构建环境与真实 age CLI 检查

> 在本机 WSL2 Ubuntu / Docker Engine 执行；不需要 VPS 访问。只读检查，不备份、不恢复。

- [x] A1. 确认 Docker/buildx 可用（Docker Engine 29.1.3 / Buildx 0.30.1）。
- [x] A2. 构建/确认 linux/amd64 tools 镜像（`youju-tools:0.1.0`，ID `sha256:66442bf13d71a942c852c15a47cd740714c1379598ff9ad52e47c576c8c0f2c5`）。
- [x] A3. 在 tools 容器内确认真实 age 与 age-keygen：age 1.1.1 / age-keygen 1.1.1，`/usr/bin/age`。
- [x] A4. 确认宿主机没有把测试替身注入容器；`BACKUP_AGE_BIN` 不指向 `.cmd`/`.mjs`。
- [x] A5. 记录镜像 digest、age 版本、执行时间、执行人。
- [x] A6. A1–A5 均通过，未进入失败分支。

---

## 4. 阶段 B：真实 age 密钥

> 密钥生成在离线/独立环境完成，不在 VPS。

- [ ] B1. 在可信离线环境生成真实 identity：

```bash
age-keygen -o ~/.config/youju/age-identity.txt
chmod 600 ~/.config/youju/age-identity.txt
```

- [ ] B2. 记录公钥 `age1...`；只把公钥写入 VPS `.env` 的 `BACKUP_AGE_RECIPIENT`。
- [ ] B3. 私钥不上传 VPS，不放进仓库、备份目录或聊天。
- [ ] B4. 确认 recipient 不是测试占位符；格式为 `age1...`。
- [ ] B5. 如已有真实密钥：核对公钥指纹与保管位置；没有暴露证据时不强制轮换。

---

## 5. 阶段 C：真实 age 测试套件（隔离环境）

> 目标：证明脚本能在真实 age 下跑通 31/31，而不是测试替身。

> 注意：`p4-1-acceptance.mjs` 需要完整仓库、`next start` 可用的 `.next` 构建和 `better-sqlite3` 原生模块；最小 `youju-tools` 镜像只包含 scripts/prisma，不包含 `src`/`.next`，**不要直接在 tools 镜像里跑这个脚本**。生产备份仍使用 tools 镜像；测试套件在完整仓库的 Linux/WSL/CI 环境运行。

- [x] C0. 准备一次性完整仓库环境 `/root/youju-acceptance`；复用 tools 镜像的 Linux `node_modules`，`npm run build` 成功；真实 age 1.1.1。
- [x] C1. 在完整仓库环境运行（真实 age 1.1.1）。
- [x] C2. 未设置 `P4_ALLOW_TEST_AGE=true`。
- [x] C3. evidence 的 `encryptionMode` 为 `external-age`，不是 test-shim。
- [x] C4. 31/31 通过；evidence 已保存并复制到 `docs/verification/p4-1-real-age-local-evidence.json`。
- [x] C5. 无失败；未使用生产库。
- [x] C6. 在 WSL 一次性副本中运行，未指向生产数据卷。

---

## 6. 阶段 D：真实备份（VPS / tools）

> 需要 VPS 与备份执行授权。先确认备份目录/卷。

- [ ] D1. 确认数据库路径与卷：`DATABASE_URL=file:/app/data/youju.db`。
- [ ] D2. 确认环境变量：

```text
BACKUP_DIR=/app/backups
BACKUP_AGE_RECIPIENT=age1...
BACKUP_AGE_BIN=age
BACKUP_KEEP_DAYS=14
BACKUP_WEEKLY_KEEP_DAYS=56
# 可选
BACKUP_OFFSITE_DIR=/mnt/youju-offsite
BACKUP_ALERT_WEBHOOK=https://...
```

- [ ] D3. 执行：

```bash
docker compose --profile tools run --rm backup
```

- [ ] D4. 检查产物：

```text
daily/youju-<timestamp>-<id>.db.gz.age
daily/....sha256
daily/....meta.json
```

- [ ] D5. 校验：

```bash
sha256sum -c <backup>.sha256
head -c 22 <backup>   # 预期 age-encryption.org/v1
```

- [ ] D6. 确认没有明文 `.db`/`.db.gz` 留在 `backups/` 或 staging。
- [ ] D7. 如配置异地目录：确认副本存在、哈希一致。
- [ ] D8. 如配置 webhook：确认成功/失败信号可送达；失败注入时另行验证。
- [ ] D9. 记录备份路径、大小、哈希、时间；不记录私钥。

---

## 7. 阶段 E：独立恢复

> 必须在独立机器/目录执行，不覆盖生产库。恢复环境必须能运行真实 age；Windows 没有 age 时在 WSL/Linux 执行，不要使用 `p4-test-age` 替身。

- [ ] E1. 把加密备份与 `.sha256`/`.meta.json` 复制到独立恢复环境。
- [ ] E2. 设置：

```powershell
$env:RESTORE_BACKUP="D:\restore\youju-....db.gz.age"
$env:RESTORE_DB_PATH="D:\Game\Webgames\.tmp\restore\youju.db"
$env:BACKUP_AGE_IDENTITY="C:\Users\<you>\.config\youju\age-identity.txt"
$env:BACKUP_AGE_BIN="age"
```

- [ ] E3. 默认不要设置 `RESTORE_FORCE`；目标已存在时先换新路径。
- [ ] E4. 执行：

```powershell
npm.cmd run db:restore
npm.cmd run db:restore:smoke
```

- [ ] E5. 用恢复库启动本地生产构建，检查：

```text
/api/health
管理员登录
房间读取
长期游戏 Day
Submission / Revision
Snapshot
AdminAuditLog
```

- [ ] E6. 若备份含 `SETTLING`：启动后应为 `LOCKED`，保留 `settlementSeed`、`previewHash`、`previewedAt`，不自动 apply。
- [ ] E7. 确认恢复过程没有覆盖或修改生产库。

---

## 8. 阶段 F：失败注入

> 只在隔离环境；不要对唯一生产库执行。

- [ ] F1. 错误 identity：恢复失败，不创建目标。
- [ ] F2. 损坏备份：解密/完整性失败，不创建目标。
- [ ] F3. 缺失 recipient：备份失败，staging 清理，不进入 daily/weekly/offsite。
- [ ] F4. 已存在目标且未设置 `RESTORE_FORCE`：拒绝覆盖。
- [ ] F5. `RESTORE_FORCE=true`：旧目标改名为 `.pre-restore-<timestamp>`，不删除。
- [ ] F6. 异地哈希不匹配：备份失败/告警（隔离目录模拟）。
- [ ] F7. 记录每个失败注入的命令、退出码、错误摘要；不记录 secret。

---

## 9. 验收映射

| P4-1 验收项 | 本机真实 age | VPS / 独立环境 |
| --- | --- | --- |
| 一致性备份 / integrity_check | 通过 | 待 VPS 生产库 |
| 真实 age 加密 | 通过（1.1.1） | 待 VPS tools 容器 |
| `.sha256` / `.meta.json` | 通过 | 待 VPS 真实备份 |
| 异地副本 | 本机目录通过 | 待真实离线副本 |
| 独立恢复 | 本机同机通过 | 待独立机器 |
| 业务 smoke | 通过 | 待 VPS 恢复库 |
| `SETTLING → LOCKED` | 通过 | 待 VPS 恢复库 |
| 错误私钥/损坏备份/缺失 recipient | 通过（真实 age） | 待 VPS/独立复验 |
| 迁移前备份 | 通过（本机） | 待 VPS migrate 流程 |
| 正式签署 | 未签署 | **完成 VPS/异地/独立后签署** |

---

## 10. 执行顺序与授权点

```text
本机 WSL2 Ubuntu + Docker Engine（已安装，Ubuntu/Docker 在 D:）
  ↓
验证 Docker Engine / Compose / Buildx / WSL2 backend（已通过）
  ↓
构建 linux/amd64 tools 镜像（进行中）
  ↓
本机真实 age CLI 检查（阶段 A）
  ↓
真实 age 测试套件（WSL/完整仓库环境）
  ↓
镜像交付 VPS + 安装 Docker/Compose（后续单独授权）
  ↓
VPS 真实备份（生产库只读备份）
  ↓
独立环境恢复 + 业务 smoke
  ↓
失败注入（隔离环境）
  ↓
P4-1 正式签署
```

每一步单独授权；不要用一次“部署授权”覆盖全部操作。

---

## 11. 当前下一步

1. 本机 WSL2 Ubuntu 26.04 + Docker Engine 已安装；VHDX/Docker 数据在 D:。
2. `youju-tools:0.1.0` 已构建；容器内 age / age-keygen 1.1.1；image digest 已记录。
3. 本机真实 age 测试套件 31/31 通过，`external-age`；evidence 已保存并归档（`p4-1-real-age-local-evidence.json`、`p4-1-acceptance-evidence.json`）。
4. 密钥方案 B（简化）已确定：单 identity、单份电脑加密备份副本；本机测试备份恢复演练已通过（2026-11-26）；生产 identity 已生成并本地验证；未接入 VPS；多 recipient / 轮换 7/7 作为未来 C 参考。
5. P4 轻量生产标准已冻结（不采购对象存储；单份电脑离线副本；飞书告警可选或每周人工检查）；基础镜像 digest 上游核对通过，Dockerfile 未改；不创建凭据。
6. 上述具备后，VPS Docker 安装、tools 镜像交付、生产备份与独立机器恢复需分别授权。

在获得明确授权前，不连接 VPS、不安装 VPS Docker、不传输镜像、不执行备份/恢复，也不修改 Caddy/Compose/env。
