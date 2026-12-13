# 星渡 v1.0.0 生产 Runbook

> 生产 host **没有 Node**；所有 `node` 命令必须通过 youju 容器执行：
> `docker run --rm --env-file /opt/starfall/starfall.env -e STARFALL_DATA_DIR=/opt/starfall/data -v /opt/starfall:/opt/starfall -w /opt/starfall/server --entrypoint node youju:0.9.19 <script>`
> 下文命令按逻辑书写；实际操作时套用上面的容器前缀。

> 只由具备 VPS 管理权限的操作者执行。严禁把私钥、`.env`、同步码或真实存档放进发布包。
> 本 runbook 的目标是：窗口前完成演练，窗口内冻结 → 备份 → 迁移 → 验证 → 切换；旧数据至少保留 30 天。

## 0. 发布状态

在 `/opt/starfall/release-state.json` 记录，每一步追加时间、版本、操作者、结果：

`PREPARED → PREFLIGHTED → REHEARSED → BACKED_UP → MIGRATED → DEPLOYED → VERIFIED → COMMITTED`

未到 `COMMITTED` 前，旧系统仍应可恢复。

## 1. 窗口前

### 1.1 校验发布包

把 `starfall-v1.0.0.tar.gz` 解压到 `/opt/starfall/releases/v1.0.0`：

```bash
cd /opt/starfall/releases/v1.0.0
node scripts/verify-release.mjs .
```

要求：`"ok": true`。失败立即停止。

### 1.2 生产 preflight（只读）

```bash
node scripts/production-preflight.mjs \
  --release . \
  --data /opt/starfall/data \
  --server /opt/starfall/server \
  --dist /opt/starfall/dist \
  --backup /opt/starfall/backups
```

要求：没有 `FAIL`。`WARN` 项（生产演练、OAuth）另行完成。

### 1.3 生产数据隔离演练（窗口前必须完成）

```bash
node scripts/rehearsal.mjs \
  --data /opt/starfall/data \
  --work /opt/starfall/rehearsal-$(date +%Y%m%d%H%M) \
  --release .
```

- 脚本把生产数据复制到独立目录，不写生产目录。
- 必须输出 `"ok": true`，并记录 `migration`、`counts`、`integrity`、`exportRoundTrip`。
- 检查 `missingCloud`/`invalidSaves`/`failed` 是否有无法解释的记录。
- 报告审核后，用 `--cleanup` 重跑或手动删除隔离目录；报告不得包含真实存档正文、同步码、隐私数据。

### 1.4 准备回滚资产

来自 VPS 上**实际运行的旧版本**：

```bash
mkdir -p /opt/starfall/archive/v-pre-v1.0.0
cp -a /opt/starfall/server /opt/starfall/archive/v-pre-v1.0.0/server
cp -a /opt/starfall/dist /opt/starfall/archive/v-pre-v1.0.0/dist
docker inspect starfall-api > /opt/starfall/archive/v-pre-v1.0.0/container.json
```

旧 `.env`/Caddy 配置加密保存，不放进普通发布包。

## 2. 维护窗口

### 2.1 冻结写入

```bash
docker stop starfall-api
docker ps --format '{{.Names}}' | grep starfall-api && echo "STILL RUNNING" || echo "STOPPED"
```

确认没有旧进程继续写 `/opt/starfall/data`。

### 2.2 最终生产备份

```bash
TS=$(date +%Y%m%d%H%M)
mkdir -p /opt/starfall/backups/pre-v1.0.0-$TS
cd /opt/starfall/server
STARFALL_DATA_DIR=/opt/starfall/data BACKUP_DIR=/opt/starfall/backups/pre-v1.0.0-$TS node backup-db.mjs || true
cp /opt/starfall/data/cloud-saves.json /opt/starfall/backups/pre-v1.0.0-$TS/ 2>/dev/null || true
cp /opt/starfall/data/cloud-saves.json.bak /opt/starfall/backups/pre-v1.0.0-$TS/ 2>/dev/null || true
cp /opt/starfall/data/auth.json /opt/starfall/backups/pre-v1.0.0-$TS/ 2>/dev/null || true
cp /opt/starfall/data/leaderboard.json /opt/starfall/backups/pre-v1.0.0-$TS/ 2>/dev/null || true
cd /opt/starfall/backups/pre-v1.0.0-$TS
sha256sum * > SHA256SUMS
```

把备份复制到 VPS 之外；同一块磁盘的一份备份不算充分。

### 2.3 回滚检查点

人工确认：

- 旧 `server`/`dist` 已归档；
- 旧数据备份可读，`SHA256SUMS` 已生成；
- 旧容器能重新启动；
- 备份已复制到外部位置。

未确认，不执行迁移。

### 2.4 部署新文件

```bash
cd /opt/starfall/releases/v1.0.0
cp -a app/server/. /opt/starfall/server/
rm -rf /opt/starfall/dist
cp -a app/dist /opt/starfall/dist
```

不要删除 `/opt/starfall/archive/v-pre-v1.0.0`。

### 2.5 正式迁移

```bash
cd /opt/starfall/server
STARFALL_DATA_DIR=/opt/starfall/data node migration-preflight.mjs
STARFALL_DATA_DIR=/opt/starfall/data node migrate-to-sqlite.mjs
STARFALL_DATA_DIR=/opt/starfall/data node verify-export-cli.mjs
```

验收：

- `migrate-to-sqlite` 退出码 0；
- `integrity_check = ok`；
- `foreign_key_check` 无结果；
- `verify-export.ok = true`；
- 玩家/存档/身份/排行榜计数与演练报告可解释；
- 迁移报告无未处理错误。

失败：不启动新服务，按 `ROLLBACK.md` 恢复。

### 2.6 启动与验收

```bash
docker start starfall-api
curl -fsS http://127.0.0.1:8787/api/health
```

然后由真实浏览器完成：

- 游局登录、回调、Session；
- 读取存档；
- 点击/购买后刷新，数据保留；
- 第二台设备登录，读取同一存档；
- 两台设备先后修改，确认状态按服务端最新结果；
- 排行榜读取；
- 静态资源、语音/动画入口、375px 布局。

### 2.7 开放写入

只有 2.5、2.6 全部通过，才把状态写为 `COMMITTED` 并开放新系统写入。

## 3. 禁止项

- 不执行 `cleanup-legacy.mjs --apply`。
- 不删除旧 `cloud-saves.json`、同步码、排行榜、旧 SQLite 备份。
- 不让新旧系统同时接受同一数据范围写入。
- 不在真实生产数据上首次试跑迁移。
- 不把“健康检查 200”当作业务验收通过。

## 4. 30 天后

满足以下条件后才评估 cleanup：

- 新系统稳定运行、无未解决迁移投诉；
- 云存档/排行榜完成对账；
- 备份再次验证可恢复；
- 负责人批准。

即使清理，也保留至少一份长期加密归档。
