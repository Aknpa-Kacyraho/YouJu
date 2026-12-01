# 备份产物完整性审计

- 日期：2026-12-01
- 状态：**ARTIFACT VERIFIED；独立恢复仍待执行**
- 来源：VPS `youju_backups` 卷的最新每日备份
- 方法：从 VPS 复制加密备份到本地临时目录，核对 SHA-256 与元数据；未解密、未读取 age identity

## 结果

### SQLite

- 文件：`youju-20261130T191502565Z-5fe74681.db.gz.age`
- 大小：12,529 bytes
- SHA-256：与 `.sha256` 一致
- 元数据：`integrity=ok`、22 张表、10 条 migration
- 数据量：users 1、accounts 1、sessions 1、rooms 0、games 0、audits 1

### Studio 内容库

- 文件：`studio-20261130T192003726Z-3b823ae1.tar.gz.age`
- 大小：2,174 bytes
- SHA-256：与 `.sha256` 一致
- manifest：
  - `format=youju-studio-backup`、`version=1`
  - `sourceDir=/app/data/studio`
  - `mediaSourceDir=/app/data/media`
  - `appImage=youju:0.1.22`
  - `consistency.stable=true`
  - files：仅 `games.json`（3,967 bytes，4 条记录）
  - 媒体文件：0

## VPS 外副本

- 已把最新 DB/Studio 加密备份复制到 `D:\YouJu-Backups\2026-12-01\`
- 共 6 个文件：`.age`、`.meta.json`、`.sha256` 各两份
- 复制后 SHA-256 与源文件一致
- 这是 VPS 外副本；仍在同一台电脑上，**不是真正的异地/离线副本**
- 没有复制 age 私钥

## 范围决定（2026-12-01）

- **真正异地/离线副本不做**；保留 `D:\YouJu-Backups\2026-12-01` 作为同机 VPS 外副本。
- **专用联系邮箱不做**；公开联系继续用 GitHub。
- 以上两项从待办中移除，不再作为阻塞项重复提出。

## 判断

- 备份文件本身完整，SHA 与元数据一致。
- Studio 备份仍只有 `games.json`；M2 媒体首次备份尚未发生。
- 日志显示 `offsite:false`；已补一份 VPS 外副本到 `D:\YouJu-Backups\2026-12-01`，但仍在同一台电脑，不是真正异地。
- age identity 不在 VPS；本次没有解密或恢复，**不能替代独立恢复验收**。

## 仍未完成

1. 用 VPS 外 age identity 在独立环境实际恢复 SQLite。
2. 用同一 identity 恢复 Studio 内容库，并校验 manifest 中的文件 SHA。
3. 完成 M2 真实管理员上传后，再验证首次含媒体备份与恢复。
