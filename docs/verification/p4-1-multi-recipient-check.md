# P4-1 多 recipient 与异地副本完整性检查

> 日期：2026-11-26
> 状态：**本机检查 7/7 通过；真实离线副本/独立机器恢复仍待验收（当前不采购对象存储）**
> 环境：WSL Ubuntu 26.04 + Node 26.7.0 + tools 镜像 age 1.1.1
> 数据：仅使用迁移后的空测试库与临时测试 identity；不包含真实玩家数据或生产密钥

---

## 1. 目的

验证密钥方案 C 依赖的两个技术前提：

1. 逗号分隔的 `BACKUP_AGE_RECIPIENT` 是否被正确拆分并传给 age。
2. 从异地副本取回后，能否用独立 identity 恢复，而不是只验证上传成功。

---

## 2. 方法

- 使用 `scripts/p4-1-lib.mjs` 的 `runBackup` / `runRestore`。
- age / age-keygen 1.1.1（从 `youju-tools:0.1.0` 复制，与生产 tools 镜像一致）。
- 测试库：`prisma migrate deploy` 创建的空库（20 表、8 migrations，无真实数据）。
- 生成两套临时 identity：A（Primary 模拟）、B（Recovery 模拟）。
- 多 recipient 配置使用带空格的逗号分隔：

```text
BACKUP_AGE_RECIPIENT=age1..., age1...
```

---

## 3. 结果

```text
checks: 7
failed: 0
```

| 检查 | 结果 |
| --- | --- |
| 多 recipient 备份成功生成 | 通过 |
| A、B 两套 identity 都能独立解密同一份备份 | 通过 |
| 单 recipient 备份只能被对应 identity 恢复 | 通过 |
| 错误 recipient 备份失败，且 daily 目录无残留 | 通过 |
| 轮换：旧备份用旧 key 恢复；新备份只接受新 key | 通过 |
| 异地目录副本存在 | 通过 |
| 从异地副本取回 `.db.gz.age` + `.sha256` + `.meta.json` 后独立恢复 | 通过 |

补充确认：

- `readRecipients` 按逗号拆分并 trim；带空格的多 recipient 配置正常。
- `encryptAge` 对每个 recipient 传 `-r`；两套 identity 均可解密。
- 单 recipient 场景下，另一套 identity 恢复失败且不创建目标。
- 轮换后旧 identity 不能解密新备份，符合密钥轮换预期。
- 异地副本取回后，恢复 validation 为 `integrity=ok`、20 表、8 migrations。

---

## 4. 局限

- 异地副本是**本机目录模拟**，不是真实对象存储；真实上传、权限、版本控制、生命周期与下载仍未验证。
- 测试库为空库，不是生产规模数据。
- 未在 VPS/tools 生产容器内执行。
- 未使用生产 identity；测试 identity 不得转为生产。

因此本次只证明多 recipient 解析、轮换语义和“异地取回后可恢复”的脚本链路；P4-1 生产验收仍待完成。

---

## 5. 结论

- 方案 C 的双 recipient 配置在当前代码中**可用**，不是把整串当作单个 recipient。
- 轮换行为符合预期：旧备份保留旧 key 可恢复，新备份只接受新 key。
- 异地副本完整性不能只看上传；本次已用“取回 + 校验 + 恢复”验证脚本链路，真实对象存储仍需复验。

本轮未连接 VPS；未修改代码、Caddy、Compose、env 或数据库；未生成生产密钥。
