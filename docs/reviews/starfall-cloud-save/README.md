# 星渡公会云存档外部评审记录

> 日期：2026-12-12
> 评审者：ChatGPT 网页（独立会话）
> 执行者：OpenCode / DeepSeek V4.1 Flash
> 最终结论：APPROVE

## 轮次

1. **方案讨论**：确认选择独立同步码（方案 B），不接游局账号；先做失败安全，不迁 SQLite。
2. **v1.1 代码评审**：`CHANGES_REQUESTED`，2 个 P1 + 3 个 P2。
3. **修复复核**：继续发现初始化标记清理失败、目录 fsync 降级等断电边界。
4. **最终复核**：`APPROVE`，无 P0/P1。

最终候选：`abd2d42b6c2252e96a74d8d803e45895a5602a69`
`review_run_id`：`ARL-6bd1eb67-99f1-43e6-aa66-8aa1e8cfc27a`

## 评审发现与修复

| 级别 | 问题 | 修复 |
|---|---|---|
| P1 | 下载前本地备份失败仍覆盖 | `backupSave` 返回 boolean 并回读；备份/写入失败中止 |
| P1 | 服务端只验证 JSON | 增加版本化 `SaveState` 结构校验 |
| P1 | 主文件/`.bak` 同时缺失被当成首次初始化 | `allow-init` 只允许一次空初始化；提交前严格删除并同步目录 |
| P1 | 删除账户 unlink 整个 `.bak`，可能复活账户/破坏其他账户恢复 | 原子重写不含被删账户的 `.bak` 与正式文件 |
| P1 | 两阶段换码前关闭会永久失去访问 | prepare/confirm 两阶段；确认前旧码有效 |
| P2 | 目录 fsync 失败被静默忽略 | 普通写入区分平台错误码；首次初始化严格失败 |
| P2 | 历史恢复成功后 GET 失败仍用旧 meta | `needsRefresh` 禁用上传/下载并提供重新读取 |
| P2 | 删除返回 401 被当作成功 | 401 与删除成功分离 |
| P2 | fetch 无超时 | 统一超时与错误分类 |
| P2 | IP 限流信任可伪造头 | 只取 `X-Forwarded-For` 最后一跳 |

## 验证

- `node apps/starfall-server/cloud-save.test.mjs` 通过。
- `node apps/starfall-server/cloud-save.api.test.mjs` 通过。
- `apps/starfall-guild`：47 tests passed，`npm.cmd run build` 通过。
- 生产 smoke：创建/上传/读取/两阶段换码/删除；并发同 revision 只成功一个；非法 400、超大 413、错误 key 401；删除后 `.bak` 不含被删账户。
- 未验证：真实断电/文件系统故障注入、真实 iPhone/Safari、高并发压测、VPS 整盘故障。

## 备注

- 本次评审使用临时评审包、diff 和测试日志；大文件已清理，只保留本摘要和最终 JSON。
- `APPROVE` 仅代表当前候选在现有证据下无 P0/P1，不代表真实断电或所有浏览器环境已验证。
