# P4-1-OPS：SQLite 每日备份 cron 收口

- 日期：2026-11-29
- 状态：**DONE（仅运维调度，不改 P4-1 备份实现）**
- 触发：检查 VPS 发现 ubuntu crontab 为空，`youju_backups/daily` 的 SQLite 快照是手工/验收产物，每日 `db:backup` 实际未运行。

## 1. 实施

新增 `/opt/youju/db-backup.sh`，在 `youju-tools:0.1.2` 中运行现有 `scripts/backup-db.mjs`：

```bash
docker run --rm \
  --read-only \
  --cap-drop=ALL \
  --security-opt no-new-privileges \
  --network none \
  --tmpfs /tmp:rw,noexec,nosuid,size=64m \
  --user 1000:1000 \
  --env-file /opt/youju/.env \
  -e BACKUP_DIR=/app/backups \
  -v youju_data:/app/data:ro \
  -v youju_backups:/app/backups \
  youju-tools:0.1.2 \
  node scripts/backup-db.mjs
```

- 数据卷只读；只有 `youju_backups` 可写。
- 根文件系统只读、无网络、drop capabilities、非 root。
- `BACKUP_AGE_RECIPIENT` 由 env-file 提供；identity 不进入容器。
- 脚本仍是 P4-1 的 SQLite `.backup` + gzip + age，没有改业务实现。

cron：

```cron
0 3 * * * flock -n /tmp/p4-db-backup.lock /opt/youju/db-backup.sh >> /opt/youju/db-backup.log 2>&1
20 3 * * * /opt/youju/studio-backup.sh >> /opt/youju/studio-backup.log 2>&1
```

`cron` 服务 active；DB 03:00 与 Studio 03:20 分开。

## 2. 生产验证

手动执行两次：

| 时间（UTC） | 文件 | 字节 |
| --- | --- | --- |
| 14:46:12 | `youju-20261129T144612067Z-a4d060f7.db.gz.age` | 12,517 |
| 14:46:32 | `youju-20261129T144632403Z-25b2a2b8.db.gz.age` | 12,517 |

最新产物：

- header：`age-encryption.org/v1`
- SHA-256：`32326676e3cad706d75bf9309d7415b078774e74676d526ae290a42a313d37c2`
- `.meta.json`：`integrity=ok`、22 tables、10 migrations、1 user、1 account、1 session、1 audit。
- daily / weekly 均生成 sidecar；未产生明文数据库。

## 3. 恢复演练

用临时 age 密钥（不是生产 identity）重新备份生产数据库，再恢复到独立目录：

```text
backup_succeeded  bytes=12517
restore_succeeded target=/app/restore/youju.db tables=22 migrations=10
restore_smoke_succeeded integrity=ok tables=22 migrations=10 users=1 accounts=1 audits=1
```

- `RESTORE_SMOKE_REQUIRE_DATA=false`：生产库当前没有 rooms/games/days/revisions/snapshots，不能要求这些数据存在；基础完整性、迁移、用户/账户/审计通过。
- 临时密钥、备份、恢复库已删除。
- **生产 age identity 不在 VPS**；这次不是“生产密文完整恢复”验收，真实灾难恢复仍由 owner 在离线环境执行。

## 4. 限制

- 未配置 `BACKUP_OFFSITE_DIR`；异地复制未启用。
- `db-backup.log` 没有单独 logrotate；当前每日日志很小，后续可随系统日志一起收口。
- 没有改 P4-1 脚本、数据库、Caddy、app 镜像。
- 本次只证明备份生成、加密、临时身份恢复和基础 Smoke；完整的“生产 identity 恢复 + 启动应用”演练仍需离线执行。

## 5. 结论

SQLite 每日自动备份恢复为真实运行状态；内容库 03:20 备份不受影响。P4-1 的业务实现未改动。
