# 星渡公会排行榜服务

独立轻量服务：多人探索积分 / 排行榜 / 全服周目标 / 云存档 / 游局账号登录。
不接游局数据库，不处理账号密码；游局只通过一次性授权码提供稳定用户 ID 和公开昵称。

## 运行

```powershell
cd apps/starfall-server
node server.mjs
# http://127.0.0.1:8787
```

环境变量：

- `PORT`：端口，默认 8787。
- `STARFALL_DATA_DIR`：数据目录，默认 `./data`。
- `STARFALL_RATE_LIMIT`：每 IP 每分钟总请求上限，默认 30。

账号登录（可选；不配置时游戏、排行榜、同步码云存档仍可用）：

- `STARFALL_CLIENT_SECRET`：与游局一致；缺失时 `/api/auth/youju/start` 返回 503。
- `STARFALL_AUTH_SECRET`：至少 32 字符；缺失时自动生成并写入 `data/auth.secret`。
- `STARFALL_CLOUD_SECRET`：账号云存档派生密钥，至少 32 字符；缺失时自动生成到 `data/cloud.secret`。
- `STARFALL_PUBLIC_ORIGIN`：星渡对外源，默认生产 `https://starfall.kacyraho.site`。
- `STARFALL_APP_ORIGIN`：登录完成后的前端回跳源；开发 `http://localhost:5173`。
- `STARFALL_REDIRECT_URI`：回调地址，必须与游局白名单完全一致。
- `YOUJU_BASE_URL`：游局源，默认 `https://play.kacyraho.site`。
- `STARFALL_ALLOWED_ORIGINS`：Cookie 认证写操作的允许来源，逗号分隔。

本地账号登录示例：

```powershell
$env:PORT="8787"
$env:STARFALL_PUBLIC_ORIGIN="http://localhost:8787"
$env:STARFALL_APP_ORIGIN="http://localhost:5173"
$env:STARFALL_REDIRECT_URI="http://localhost:8787/api/auth/youju/callback"
$env:STARFALL_ALLOWED_ORIGINS="http://localhost:5173,http://localhost:8787"
$env:STARFALL_CLIENT_SECRET="<与游局 .env 相同>"
node server.mjs
```

游局 `.env` 同时设置相同的 `STARFALL_CLIENT_SECRET` 和
`STARFALL_REDIRECT_URI=http://localhost:8787/api/auth/youju/callback`。

## API

```text
GET  /api/health
GET  /api/leaderboard                # 410；旧匿名榜已退役
POST /api/leaderboard/submit         # 410；不再接受客户端直接提交分数

GET  /api/auth/youju/start          # 302 到游局授权页
GET  /api/auth/youju/callback       # 游局回调；建立星渡 Session
GET  /api/auth/me                   # 当前登录状态
POST /api/auth/logout               # 退出并清除 Cookie

POST /api/cloud/v1/register         # 匿名同步码
GET  /api/cloud/v1/save             # Bearer 同步码，或账号 Session
PUT  /api/cloud/v1/save
GET  /api/cloud/v1/history
POST /api/cloud/v1/restore
POST /api/cloud/v1/rotate/prepare
POST /api/cloud/v1/rotate/confirm
DELETE /api/cloud/v1/save
```

服务器权威存档（登录游局账号后；客户端只提交意图）：

```text
GET  /api/game/v1/state                 # 只读；未初始化返回 404
POST /api/game/v1/session.enter         # 结算并返回离线报告
POST /api/game/v1/action                # { operationId, type, payload, expectedRevision? }
POST /api/game/v1/import                # { localSave? } 一次性迁移
POST /api/game/v1/import/cleanup-ack    # 客户端本地清理完成
GET  /api/game/v1/leaderboard?week=...   # 匿名可读；登录时额外返回 me
GET  /api/game/v1/build                 # 建造公开进度；登录时附带个人贡献
POST /api/game/v1/build/contribute      # { operationId, points }；仅登录
POST /api/game/v1/build/claim           # { operationId, tierId }；仅登录
```

版本建造与付费远征：

- 建造是全服共享状态，存 `build_projects` / `build_contributions` / `build_rewards`；捐献、扣金币、加进度和收据在同一个 SQLite 事务内。
- 建造只允许登录账号捐献；游客可读取公共进度，但本地金币不参与服务端活动。
- 付费远征使用现有 `applyAction`：`paidExpedition.start` / `paidExpedition.claim` / `paidExpedition.exchange`；1% 彩蛋结果随 receipt 一起提交，重放不会重新抽取。
- S1 星海委托窗口：2026-12-13 至 2027-01-18（UTC）。结束后 `start`/`exchange` 拒绝，已开始的委托仍可 `claim`；奖励池按 `startedAt` 归属版本，不跨版本抽取。
- 背包不增加新接口/资产表，直接读取现有 state；收藏品图片在 `public/art/items/`。

- `state` 读取不写库、不增加 revision；`session.enter` 和每次动作才结算。
- 每个动作一个 SQLite 事务；`operationId` 带账号作用域幂等；抽卡随机数在服务端。
- 登录后 `localStorage` 只保留 UI 偏好，不再保存可写主存档。
- 迁移来源：已有 SQLite 权威档 → 账号云存档 → 游客本地档 → 新建。同步码不参与自动迁移。
- 迁移成功后清空探索积分、进入 `S1` 新赛季，并删除旧账号云存档；冷备保留 30 天。

S1 探索榜：

- 目标 300 / 700 / 1,200（星火/星潮/星海）；个人 300 / 900 / 1,800。
- 探索积分只由服务器 `expedition.claim` 在事务内写入，客户端不能提交分数。
- 游客可匿名读取公开周榜/总榜/进度（`me=null`）；登录用户额外返回当前周个人排名。
- 同分同名次（1,2,2,4）；Top50 外仍返回准确个人排名。
- 历史周可公开查询；非法周标识 400；未来周返回空榜。

旧同步码云存档写接口默认返回 `410 CLOUD_SAVE_DISABLED`（`register`/`PUT`/`DELETE`/`rotate`）；只有本地旧接口测试设置 `STARFALL_LEGACY_CLOUD_WRITE=1` 才开启。`GET` 只读保留，用于迁移/诊断。

带游局 Session 时，云存档接口自动使用账号派生密钥，不需要同步码；
排行榜身份由 Session 决定，客户端不能指定 `playerId`。
Cookie 认证的写操作在带 `Origin` 时必须位于 `STARFALL_ALLOWED_ORIGINS` 内；缺失 `Origin` 时依赖 `SameSite=Lax` 防护。

## 限制

- 排行榜读取：匿名 60 次/小时/IP；登录 120 次/小时/用户；429 带 `Retry-After`。
- IP 每分钟 30 次；登录 start/callback 每 IP 每分钟 20 次。
- 昵称 2-16 字，过滤 HTML/控制字符。
- 排行榜只做展示，名次不发金币/抽卡货币；阶段奖励由服务器校验领取资格。
- 匿名 UUID，不收集邮箱或 IP 明文。
- Session 30 天，只存 SHA-256 哈希；账号映射存 `data/auth.json`，损坏时回退 `.bak`。

## 测试

```powershell
npm.cmd run test
npm.cmd run test:game
npm.cmd run test:migrate
npm.cmd run test:backup
```

`test` 覆盖规则、云存档、账号、SQLite 事务/幂等、游戏 HTTP API、迁移与备份。

## 迁移与备份

```powershell
# 只读预检；有无法解释的缺失时退出码 1
$env:STARFALL_DATA_DIR="D:\path\to\data"
node migration-preflight.mjs

# 停服后执行：JSON → SQLite；不删除源文件
node migrate-to-sqlite.mjs

# 迁移验证通过后：先 dry-run，再显式 --apply 清空旧云存档（先冷备；不可逆）
node cleanup-legacy.mjs
node cleanup-legacy.mjs --apply

# 导出 / 回灌 / 再导出，验证灾备可恢复性
node export-starfall-json.mjs data/starfall.db backup-export
node verify-export.mjs data/starfall.db

# 一致性备份（WAL checkpoint + VACUUM INTO + integrity_check）
$env:BACKUP_DIR="D:\path\to\backups"
node backup-db.mjs
```

生产顺序：停 `starfall-api` → 预检 → 备份 JSON → 迁移 → `integrity_check` → 启动 → smoke → 部署前端 → 观察 7 天。旧数据 cleanup 至少延后 30 天，且先 dry-run。

## 部署

Caddy 反代示例（需单独授权）：

```text
starfall.kacyraho.site {
  @api path /api/*
  handle @api {
    reverse_proxy 127.0.0.1:8787
  }
  handle {
    root * /opt/starfall/dist
    try_files {path} /index.html
    file_server
  }
}
```

生产必须使用 HTTPS；`STARFALL_PUBLIC_ORIGIN` 和 `STARFALL_REDIRECT_URI` 使用
`https://starfall.kacyraho.site`，Cookie 自动带 `Secure`。
