# P4-1 本机真实 age 验收报告（部分）

> 日期：2026-11-26
> 状态：**本机真实 age 测试套件 31/31 通过（2026-11-26 两次）；本机测试备份恢复演练通过；生产 identity 已生成并本地验证；2026-11-28 已完成 VPS 真实备份、离线副本、WSL2 独立恢复、生产 migration；生产管理员 TOTP/E 未完成，P4-1 尚未正式签署**
> 范围：本机 WSL2 Ubuntu 26.04 + Docker Engine 29.1.3；真实 age 1.1.1；完整仓库生产构建
> 边界：未连接 VPS；未修改 P3/数据库/游局 API/认证/Caddy/Compose/env
> 2026-11-28 更新：VPS 真实备份、离线副本、WSL2 独立恢复和生产迁移已完成；本报告是当时本机验收的历史记录，最新状态见 `docs/verification/t-076-production-cutover-20261128.md`。

---

## 1. 环境

| 项目 | 值 |
| --- | --- |
| 主机 | Windows 11 Build 26300 |
| WSL | Microsoft WSL 3.0.1.0 |
| Linux | Ubuntu 26.04.1 LTS，VHDX 位于 `D:\WSL\Ubuntu-26.04\ext4.vhdx` |
| Docker Engine | 29.1.3（WSL 内） |
| Docker Compose | 2.40.3 |
| Docker Buildx | 0.30.1 |
| Node | 26.7.0 |
| age | 1.1.1（从 tools 镜像复制到 `/root/youju-acceptance/bin/age`） |
| age-keygen | 1.1.1（同一路径） |
| WSL apt age | 1.2.1（已安装，但未用于本次验收） |
| tools 镜像 | `youju-tools:0.1.0`，容器内 age 1.1.1 |
| tools 镜像 ID | `sha256:66442bf13d71a942c852c15a47cd740714c1379598ff9ad52e47c576c8c0f2c5` |
| 仓库副本 | `/root/youju-acceptance`（WSL ext4） |
| 验收脚本 | `scripts/p4-1-acceptance.mjs` |
| 加密模式 | `external-age`（真实 age，不是 test-shim） |

Docker Hub 直连被拒，本机构建使用 DaoCloud 等 registry mirror；构建日志已清理。

---

## 2. 执行命令

```bash
cd /root/youju-acceptance
export P4_AGE_BIN="$PWD/bin/age"
export P4_AGE_KEYGEN_BIN="$PWD/bin/age-keygen"
unset P4_ALLOW_TEST_AGE
node scripts/p4-1-acceptance.mjs
```

验收使用的 age 1.1.1 来自 tools 镜像，与生产 tools 容器版本一致；WSL apt 的 age 1.2.1 未用于本次验收。

完整输出已清理；关键结果见 `docs/verification/p4-1-real-age-local-evidence.json`（首次）和 `docs/verification/p4-1-acceptance-evidence.json`（2026-11-26 复验）。

---

## 3. 结果

```text
[p4-1] evidence: /root/youju-acceptance/data/p4-1-acceptance-evidence.json
[p4-1] 31/31 checks passed
```

Evidence 摘要：

```text
startedAt:       2026-11-26T04:14:32.904Z
encryptionMode:  external-age
checks:          31
failed:          0
```

### 3.1 2026-11-26 复验记录

在 WSL `/root/youju-acceptance` 再次运行同一套 `scripts/p4-1-acceptance.mjs`，使用真实 age 1.1.1：

```text
startedAt:       2026-11-26T05:42:38.298Z
finishedAt:      2026-11-26T05:42:46.664Z
encryptionMode:  external-age
checks:          31
failed:          0
backup bytes:    17,572
backup sha256:   b12f797b198da78a2b28e7f0d665ceb8d2e2bafab9e906caaca36f7ec0854373
restored:        20 tables / 8 migrations / 11 users / 2 games
```

本次额外确认：

- 错误 identity、损坏加密备份、缺失 recipient、已有目标未强制时拒绝覆盖，均按预期失败。
- 恢复库 `restore-smoke` 通过，`requireData=true`。
- 恢复库启动生产构建后，管理员登录、管理员游戏数据、房间创建/读取通过。
- `SETTLING → LOCKED`、SYSTEM 恢复审计正常。
- 测试 identity、源库、恢复库、测试备份和 offsite 目录已清理；`data/` 仅保留 evidence。

Evidence 已原样归档到 `docs/verification/p4-1-acceptance-evidence.json`（SHA-256 `2f198b26e3b860d53852d6625e9278e5bb62434353513612e76e1fe9dc3fac97`），WSL 原件保留在 `/root/youju-acceptance/data/p4-1-acceptance-evidence.json`。

**边界**：这次是 WSL 内测试库 + 测试 identity 的本机演练；offsite 目录只是本机模拟，不等于 Windows 电脑上的真实离线副本；没有生成生产 identity，也没有连接 VPS。

覆盖：

- 源数据库迁移、认证账号与长期游戏数据 seed。
- 真实 age identity / wrong identity 生成。
- 可写状态下 SQLite 一致性备份。
- 真实 age 加密；`.sha256` / `.meta.json`；异地目录复制。
- 无明文数据库进入保留目录。
- daily 保留与过期清理。
- 缺失 recipient 的失败与 webhook。
- 损坏源数据库、错误 identity、损坏加密备份的失败注入。
- 已存在目标拒绝覆盖。
- 合法备份恢复到全新目标；关键表与业务数据 smoke。
- 恢复库启动生产服务器；`SETTLING → LOCKED`；SYSTEM 审计。
- 恢复后管理员登录、游戏数据、房间创建/读取。
- 迁移前自动备份与迁移成功。

---

## 4. 这证明了什么

- 备份/恢复脚本能在**真实 age CLI** 下完成加密、解密、校验和恢复，而不是测试替身。
- 失败注入在真实 age 下按预期拒绝，不创建半恢复目标。
- 恢复库能启动生产服务器，并完成业务 smoke 与 `SETTLING → LOCKED`。
- `youju-tools` 镜像内的 age 与验收环境中的 age 均为真实 1.1.1。

---

## 5. 这还不能证明什么

P4-1 仍不能正式签署，因为以下未完成：

- VPS 上真实生产数据库的 `.db.gz.age` 备份。
- 真实离线副本目标（自己的电脑；对象存储为未来可选），而不是本地目录复制。
- 独立机器/隔离环境使用离线私钥恢复。
- 生产规模数据、真实迁移流程、VPS 重启恢复。
- VPS Docker/Compose/tools 镜像交付与运行。
- 真实生产 age recipient/identity 的保管流程。

这些必须在 VPS/独立环境另行授权执行；本报告不能替代 P4-1 正式验收。

---

## 6. 结论

本机真实 age 部分：**通过（31/31，external-age，0 失败；2026-11-26 两次）**。
本机测试备份恢复演练：**通过**。

P4-1 总体：**实现与本地真实 age 验证通过；生产 identity 已生成并本地验证；未接入 VPS；VPS/真实电脑加密备份副本/独立恢复待验收，暂不签署正式验收。**

本轮未连接 VPS，未修改代码、Caddy、Compose、env 或数据库；未部署、未 commit、未 push。
