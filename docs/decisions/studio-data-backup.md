# STUDIO-DATA-01：文件型内容库备份与恢复（提案）

- 日期：2026-11-29
- 状态：**IMPLEMENTED（2026-11-29；VPS 每日 03:20 cron + 临时密钥恢复演练通过）**
- 背景：`data/studio/{games,posts,music}.json` 已经是生产内容真相，但现有 P4-1 自动备份只覆盖 SQLite。T-106 已验证管理链路，下一步应先补数据保护，再做媒体上传。
- 约束：单实例、单管理员、文件量很小；不引入 Redis/队列/对象存储服务；复用现有 `backups/`、age 加密和 cron 习惯。

## 1. 目标

1. `data/studio` 定期备份，保留多个历史版本。
2. 备份不放在 Web 可访问路径；权限最小化。
3. JSON 写入已经是“临时文件 + 原子 rename”，备份读取到的每个文件要么是旧版要么是新版，不会是半个文件。
4. 能验证备份完整性，并能在独立目录真实恢复。
5. 容器重建/镜像切换后，`data` 卷中的内容仍存在。
6. SQLite 备份与 JSON 备份是两条独立路径，互不覆盖。

## 2. 最小方案

### 2.1 目录

```text
/opt/youju/backups/
├── daily/                     # 现有 SQLite 备份，不动
├── weekly/
└── studio/
    ├── daily/
    │   └── studio-20261129T032000Z-<id>/
    │       ├── games.json
    │       ├── posts.json
    │       ├── music.json
    │       ├── *.bak          # 存在才复制
    │       ├── audit.log      # 可选，追加型
    │       └── manifest.json
    └── weekly/
```

- 不打包进 Web 根目录；`/opt/youju/backups` 在 Caddy 的 Web root 之外。
- 目录权限 `700`，文件 `600`；属主与运行账号分离时，备份账号只读 `data/studio`。
- 快照目录不可变：写入完成后不再修改；下一次备份写新目录。

### 2.2 脚本

新增 `scripts/backup-studio.mjs`，不新增运行时依赖：

1. 读取 `STUDIO_DATA_DIR`（默认 `data/studio`）和 `BACKUP_DIR`（默认 `backups`）。
2. 创建 staging 目录 `backups/studio/.staging-<uuid>`。
3. 对 `games.json`、`posts.json`、`music.json`、对应 `.bak`、`audit.log` 逐个 `copyFile`；不存在则跳过。
4. 对每个文件计算 SHA-256 和字节数；对 JSON 做 `JSON.parse`，记录 `version`/`entries` 数量；解析失败标记 `invalid`，但**不删除**旧快照。
5. 写 `manifest.json`：时间、源目录、文件列表、哈希、大小、解析结果、app 镜像版本（如环境变量提供）。
6. staging 原子改名为 `backups/studio/daily/studio-<UTC>-<shortid>`。
7. 复制一份到 `BACKUP_OFFSITE_DIR/studio/...`（若配置），复制后校验哈希。
8. 只有新快照成功且校验通过后才执行 retention。

可选增强：若现有 P4-1 工具链已提供 age 加密，则在快照完成后对整个目录做 `tar.gz` + `age`，复用 `BACKUP_AGE_RECIPIENT`；不新建第二套密钥。若暂不加密，至少保证备份目录不在 Web 路径且权限 700，并尽快补加密。

### 2.3 保留

- daily：保留最近 30 份。
- weekly：每周日复制当日快照，保留 8 份。
- 只按目录名中的 UTC 时间排序，不依赖文件 mtime。
- 清理只删除 `backups/studio/**` 下匹配命名规则的目录；不碰 SQLite 备份。
- 内容库总量 <100KB，30 份的磁盘成本可以忽略。

### 2.4 恢复

新增 `scripts/restore-studio.mjs`：

```text
--snapshot <dir>     必填，指向某个 studio-* 快照
--target <dir>       默认 data/studio；恢复演练时指向临时目录
--force              目标已存在时，先改名为 .pre-restore-<timestamp>
--check              只校验 manifest 和 JSON，不写文件
```

流程：

1. 读取 `manifest.json`，逐个校验 SHA-256 和大小；任一不符即失败。
2. 对 JSON 再做一次 `JSON.parse`；失败即拒绝恢复。
3. 目标存在且非空时，默认拒绝；`--force` 时改名保留，不删除。
4. 复制文件到目标，保留 `.bak`/`audit.log` 的可选性。
5. 恢复后不需要重启应用：公开页是 `force-dynamic`，下次请求读取新文件。
6. 恢复演练后启动 standalone/容器，检查：
   - `/music` 行数与 manifest 的 `entries` 一致；
   - `/games` 卡片数量正确；
   - `/journal` 可打开；
   - `music.json` 无测试数据；
   - 审计日志只追加，不覆盖旧内容。

### 2.5 验证与告警

- 每次备份后自动 `--check` 最新快照；失败退出码非 0。
- 每日 cron 在 SQLite 备份之后运行：

```cron
20 3 * * * cd /opt/youju && set -a && . ./.env.production && set +a && npm run studio:backup >> /var/log/youju-studio-backup.log 2>&1
```

- 复用现有备份失败 webhook/日志规范；不新增常驻服务。
- 每月一次真实恢复演练：恢复到临时目录 → 校验 manifest → 用临时 `STUDIO_DATA_DIR` 启动应用 → 检查页面 → 删除临时目录。
- 部署重建后检查：`docker compose up -d app` 后 `data/studio` 文件仍在，`/music` 行数不变。

## 3. 风险与取舍

- 不引入文件锁：单管理员、写入原子 rename，备份可能拿到“新 JSON + 旧 .bak”的组合；两者都是有效快照，恢复以 JSON 为准，`.bak` 只作辅助。
- 不把 JSON 放进 SQLite：保持 M1 的文件型简单性；未来内容量/多写者上来再迁移。
- 不做实时备份：每天一次 + 写前 `.bak` 已足够；若需要 RPO < 1 天，再评估每次写入后触发快照。
- 加密：若沿用 age，私钥仍只在恢复环境；服务器只有公钥。不要为了省事把 JSON 明文同步到对象存储。

## 4. 实施顺序

1. `scripts/backup-studio.mjs` + `npm run studio:backup`（含 manifest/checksum/retention）。
2. 用生产只读副本在本地跑一次快照 + `--check`。
3. `scripts/restore-studio.mjs` + 临时目录恢复演练。
4. 上 VPS 配置 cron/日志/异地复制；不触碰现有 SQLite 备份。
5. 更新 `docs/ops.md`、`AGENTS.md` 的备份段落；在 BOARD 记录一次真实恢复证据。

## 5. 验收底线

- 连续两次备份产生两个独立快照，旧快照不被覆盖。
- 删除一个 JSON 后，能从快照恢复到相同内容并通过哈希校验。
- 篡改快照中的一个字节，`--check` 必须失败。
- 恢复目标非空且未 `--force` 时必须拒绝。
- 容器重建后 `data/studio` 仍在，公开页内容不变。
- 备份目录不能通过 `https://kacyraho.site/...` 访问。

## 6. 实际实现（2026-11-29）

### 6.1 代码

- `src/lib/studio-backup.ts`：快照、manifest、SHA-256、tar.gz、age、保留、恢复、校验。
- `scripts/studio-backup.ts` / `studio-restore.ts` / `studio-validate.ts`。
- `npm run studio:backup` / `studio:restore` / `studio:validate`。
- 备份范围：`games.json`、`posts.json`、`music.json`、`media.json` 及对应 `.bak`，以及 `data/media/*` 媒体文件；**不包含** `audit.log`。
- 快照一致性：逐文件复制后二次哈希比对；内容在 5 次尝试内不稳定则失败，不写入 daily。
- 主 JSON 必须通过 Zod；`.bak` 允许保留为 `valid:false`，不阻塞主文件备份。
- 恢复校验：manifest 格式/版本、文件名白名单、大小、SHA-256、JSON、Zod；`music.json`/`media.json` 只接受 version 1；媒体二进制只校验 hash/size，不做图片解码。
- 媒体恢复目标默认是 `data/media`（`STUDIO_MEDIA_TARGET_DIR` 或 `--media-target` 可覆盖）；目标非空需 `RESTORE_FORCE=true`，旧目录保留 `.pre-restore-<timestamp>`。
- 恢复后实际调用 `readGames` / `readPosts` / `readMusicStore`，输出 counts；验证脚本失败则回滚目标。
- 默认保留 30 daily / 8 weekly；可用 `STUDIO_BACKUP_KEEP_DAILY` / `STUDIO_BACKUP_KEEP_WEEKLY` 覆盖。
- `BACKUP_OFFSITE_DIR` 存在时复制到 `<offsite>/studio/` 并校验哈希；当前生产未配置异地目录。
- 加密：有 `BACKUP_AGE_RECIPIENT` 时 tar.gz 再 age；`STUDIO_BACKUP_REQUIRE_AGE=true` 时无 recipient 直接失败。

### 6.2 VPS

- 备份卷：`youju_backups`，容器内 `/app/backups`；快照在 `/app/backups/studio/{daily,weekly}`。
- 数据卷：`youju_data`，只读挂载；不挂载生产 `.env` 之外的目录。
- 运行方式：`youju-tools:0.1.2` + `/opt/youju/studio-tools`（scripts/src/tsconfig 只读挂载），无需重建 2GB tools 镜像。
- 包装脚本：`/opt/youju/studio-backup.sh`；cron：

```cron
20 3 * * * /opt/youju/studio-backup.sh >> /opt/youju/studio-backup.log 2>&1
```

- 首次生产备份：`studio-20261129T142620793Z-39f5aa2a.tar.gz.age`，2162 B，manifest 记录 `games.json` 4 条；当前生产没有 `posts.json` / `music.json`，所以快照只有 games。
- 恢复演练：在 tools 容器内用临时 age 密钥重新加密同一份生产数据，恢复到 `/app/restore/target`；Store 读取 `games=4, posts=0, music=10`，随后删除临时密钥和目录。生产 age 私钥不在 VPS。
- `Dockerfile` tools stage 已补 `COPY src` / `tsconfig.json`，未来重建 tools 镜像可直接运行脚本；本次为避免传输 2.2GB 镜像，使用只读挂载。

### 6.3 已知限制

- 生产 `data/studio` 目前只有 `games.json`；首次保存音乐/文章后，下一次 cron 才会把它们纳入快照。
- 生产 age 身份不在 VPS；真实灾难恢复需要在恢复环境用 owner 的 identity 解密。本次演练用的是临时密钥，不是生产密钥。
- 未配置 `BACKUP_OFFSITE_DIR`；异地复制能力已实现但未启用。
- `audit.log` 不在快照内，是否符合审计留存要求需单独决定。
- 快照是跨文件非事务的；通过逐文件原子写 + 二次哈希保证每个文件完整、可解析，但不保证 games/posts/music 属于同一瞬间。
- 恢复后不自动重启应用（公开页 force-dynamic，下一次请求读取新文件）；如果恢复时进程持有旧缓存，需要人工刷新/重启确认。
