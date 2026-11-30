# STUDIO-DATA-01 文件型内容库备份与恢复

- 日期：2026-11-29
- 状态：**DONE（生产每日 cron + 加密快照 + 独立恢复演练）**
- 范围：`data/studio/{games,posts,music,media}.json`、对应 `.bak`，以及 M2 起的 `data/media/*` 媒体文件
- 不包含：SQLite（继续走 P4-1 `db:backup`）、`audit.log`

## 1. 交付

### 代码

- `src/lib/studio-backup.ts`：快照、manifest、SHA-256、tar.gz、age、保留、恢复、Store 校验。
- `scripts/studio-backup.ts` / `scripts/studio-restore.ts` / `scripts/studio-validate.ts`。
- npm：`studio:backup` / `studio:restore` / `studio:validate`。
- `tests/unit/studio-backup.test.ts`：8 项（含媒体二进制快照/恢复）。
- `Dockerfile` tools stage 补 `src` / `tsconfig.json`，未来重建 tools 镜像可直接运行。

### 生产

- 快照目录：`youju_backups` 卷 → `/app/backups/studio/{daily,weekly}`。
- 包装脚本：`/opt/youju/studio-backup.sh`（只读挂载 `youju_data`、源码、scripts、tsconfig）。
- cron：`20 3 * * * /opt/youju/studio-backup.sh >> /opt/youju/studio-backup.log 2>&1`。
- 加密：`BACKUP_AGE_RECIPIENT` + `STUDIO_BACKUP_REQUIRE_AGE=true`；无 recipient 直接失败。
- 当前生产内容：只有 `games.json`（4 条），`posts.json` / `music.json` 尚未创建。

## 2. 生产快照

| 时间（UTC） | 文件 | 字节 | 内容 |
| --- | --- | --- | --- |
| 14:26:20 | `studio-20261129T142620793Z-39f5aa2a.tar.gz.age` | 2162 | `games.json` 4 条 |
| 14:27:41 | `studio-20261129T142741050Z-ede5b596.tar.gz.age` | 2161 | `games.json` 4 条 |
| 14:29:00 | `studio-20261129T142900076Z-fae0b07e.tar.gz.age` | 2160 | `games.json` 4 条 |

- 三次均生成 daily + weekly（2026-11-29 为周日）；sidecar `.sha256` / `.meta.json` 存在。
- archive 头：`age-encryption.org/v1`。
- manifest：`format=youju-studio-backup`、`version=1`、`appImage=youju:0.1.18`、`consistency.attempts=1`、`games.json records=4`。
- 备份未进入 Web 路径；目录在 `youju_backups` 卷内。

## 3. 恢复演练

在同一台 VPS 的 tools 容器内，使用**临时 age 密钥**（不是生产 identity）对生产数据重新加密快照，再恢复到独立目录 `/app/restore/target`：

```text
studio_backup_succeeded  files=["games.json"]
studio_restore_succeeded target=/app/restore/target files=["games.json"]
validation: {"games":4,"posts":0,"music":10}
```

- 恢复后重新调用 Store：`games=4, posts=0, music=10`。
- `music` 为 seed（生产没有 `music.json`），`musicStatus=missing`，符合当前状态。
- 临时密钥、临时快照、恢复目录已删除。
- 生产 age identity 未上传 VPS。

## 4. 本地验证

`npm run studio:backup` + `studio:restore`：

- 用 4 游戏 / 0 文章 / 10 音乐 + `.bak` 生成 `.tar.gz`；
- 恢复到独立目录；
- Store 校验 4/0/10；
- 非空目标默认拒绝；`--force` 将旧目录保留为 `.pre-restore-<timestamp>`；
- 篡改 `music.json` 后 hash/size 校验拒绝；
- 无效主 JSON 不生成快照；
- 无效 `.bak` 保留为 `valid:false`，不阻塞主文件；
- 保留策略按数量删除旧快照及 sidecar。

测试：`tests/unit/studio-backup.test.ts` 8 项通过；M2 后全量 verify 64 文件 / 349 项。

## 5. 限制

- 生产当前只有 `games.json`；首次保存音乐/文章后，下一次 cron 才会纳入。
- 未配置 `BACKUP_OFFSITE_DIR`；异地复制能力已有但未启用。
- age 私钥只在恢复环境；真实灾难恢复需要 owner 解密。
- 快照是跨文件非事务的；每个文件通过原子 rename + 二次哈希保证完整可解析，但三个 JSON 不保证同一瞬间。
- `audit.log` 不在快照内。

## 6. P4-1-OPS 联动

检查 VPS 时发现：`youju_backups/daily` 里已有多次 `youju-*.db.gz.age`（2026-11-28～11-29），但 ubuntu crontab 之前为空，最新 DB 备份停在 11:12，说明这些是手工/验收备份，P4-1 的每日 `db:backup` cron 并未安装。

- 已另开并收口 `P4-1-OPS`：`/opt/youju/db-backup.sh` + 03:00 cron（flock、tools 容器只读数据卷、无网络），与 Studio 03:20 分开。
- 生产密文 age 头/SHA-256/meta 正常；临时 age 身份恢复/基础 Smoke 通过；生产 identity 仍在离线环境。
- 详见 `p4-1-ops.md`；P4-1 脚本未改动。

## 7. 结论

内容库已从“只有写前 `.bak`”提升为“每日加密快照 + manifest/hash/schema + 独立恢复演练”。SQLite 备份实现未改动，其缺失的每日 cron 已由 P4-1-OPS 补齐。
