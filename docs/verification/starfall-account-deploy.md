# 星渡公会 · 游局账号接入部署清单

> 状态：**已执行（2026-12-12，`youju:0.9.19`）**。实际结果与验证见 `docs/verification/0.9.19-deployment-2026-12-12.md`；本文保留步骤与回滚方案。
> 设计：`docs/design/starfall-account-integration.md`
> 日期：2026-12-12

## 1. 范围

- 游局新增授权码表与 `/api/integrations/starfall/*`。
- 星渡新增 `/api/auth/youju/*`、`/api/auth/me`、`/api/auth/logout` 和账号云存档。
- 不改 Caddy 站点结构：`starfall.kacyraho.site` 现有 `/api/*` 已反代到 `127.0.0.1:8787`。
- 不改 DNS，不共享父域 Cookie，不把星渡塞进 `/starfall` 子路径。

## 2. 生成密钥

在本地生成两个独立随机值（不要提交到仓库）：

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

- `STARFALL_CLIENT_SECRET`：游局与星渡必须完全一致。
- `STARFALL_AUTH_SECRET` / `STARFALL_CLOUD_SECRET`：只给星渡；未设置时服务会自动生成到 `/opt/starfall/data/auth.secret` 和 `cloud.secret`。生产建议显式设置并纳入密码管理。

## 3. 游局侧

### 3.1 环境变量

生产 `.env` 增加：

```text
STARFALL_CLIENT_SECRET="<与星渡一致>"
STARFALL_REDIRECT_URI="https://starfall.kacyraho.site/api/auth/youju/callback"
```

`APP_URL` 仍为 `https://play.kacyraho.site`，不要改成星渡域名。

### 3.2 迁移

按现有生产迁移顺序：

```bash
docker compose stop app
docker compose --profile tools run --rm migrate
docker compose up -d app
```

新迁移：`20261212141543_starfall_account_integration`。只新增表与索引，不改现有表。

### 3.3 验证

- `https://play.kacyraho.site/integrations/starfall?client_id=starfall&...` 未登录时应跳转 `/enter?next=...`。
- 登录后应显示授权页；非法 `redirect_uri` 或 PKCE 参数应显示“授权请求无效”。
- `POST /api/integrations/starfall/exchange` 用错误 secret 应返回 401。

## 4. 星渡侧

### 4.1 环境变量

`starfall-api` 容器增加：

```text
STARFALL_CLIENT_SECRET="<与游局一致>"
STARFALL_AUTH_SECRET="<至少 32 字符>"
STARFALL_CLOUD_SECRET="<至少 32 字符>"
STARFALL_PUBLIC_ORIGIN="https://starfall.kacyraho.site"
STARFALL_APP_ORIGIN="https://starfall.kacyraho.site"
STARFALL_REDIRECT_URI="https://starfall.kacyraho.site/api/auth/youju/callback"
YOUJU_BASE_URL="https://play.kacyraho.site"
STARFALL_ALLOWED_ORIGINS="https://starfall.kacyraho.site"
```

Cookie 在 HTTPS 下自动带 `Secure`；本地 HTTP 开发不会带。

若使用 `deploy/starfall/starfall.service` 模板，把上述变量写入 `/opt/starfall/starfall.env`（`chmod 600`），service 已配置 `EnvironmentFile=-/opt/starfall/starfall.env`。

### 4.2 数据目录

确认 `/opt/starfall/data` 可写且已纳入备份：

- `auth.json` / `auth.json.bak`：账号映射与 Session；已加入 `backup-leaderboard.sh`（30 天）。
- `cloud.secret` / `auth.secret`：自动生成的密钥（若未显式设置）；敏感，按密码管理流程单独备份，不放进普通 JSON 备份。
- `cloud-saves.json`：账号云存档与同步码云存档共用。

### 4.3 部署顺序

1. 先部署游局（迁移 + env + app 重启）。
2. 再更新星渡服务端代码并 `docker restart starfall-api`。
3. 最后替换 `/opt/starfall/dist` 内容（不要替换目录本身）。
4. 刷新前端，确认存档弹窗出现“游局账号 · 跨设备记忆”。

星渡服务端是 bind mount，不需要重建 youju 镜像；前端需要重新 `npm.cmd run build` 并同步 `dist`。

## 5. 发布后 smoke

按顺序检查，任一步失败先停：

1. 打开 `https://starfall.kacyraho.site`，未登录时游戏、排行榜、同步码云存档正常。
2. 存档弹窗点“用游局账号登录”，应跳到 `play.kacyraho.site` 授权页。
3. 同意后回到星渡，存档弹窗显示“已连接”和游局昵称。
4. 上传当前进度，显示账号云存档 v1；换一个浏览器/无痕窗口登录同一游局账号，下载后进度一致。
5. 带账号提交一次远征积分，排行榜“我的”使用账号身份；退出登录后匿名身份仍可玩。
6. 退出登录后 `/api/auth/me` 返回 `loggedIn:false`，账号云存档不再可读。
7. 原同步码云存档仍能注册、上传、下载，不受账号登录影响。
8. 检查 `auth.json` 权限、`.bak` 存在、日志没有 Session Token 或 client_secret。

## 6. 回滚

1. 前端恢复上一版 `dist`（账号入口消失，旧功能不受影响）。
2. 星渡服务端恢复上一版 `server.mjs` / `auth.mjs` 并重启；`auth.json`、`cloud-saves.json` 可保留。
3. 游局移除 `STARFALL_*` 环境变量并重启 app；授权页与接口返回不可用。
4. 数据库表可保留，不回滚迁移；确认无引用后再单独清理。
5. 若只关闭账号登录，保留数据、移除入口即可，不需要删除玩家存档。

## 7. 已知风险

- **密钥轮换**：更换 `STARFALL_AUTH_SECRET` 会让所有星渡 Session 失效；更换 `STARFALL_CLOUD_SECRET` 会让旧账号云存档无法通过账号访问（同步码云存档不受影响）。轮换前先导出/备份。
- **账号合并**：当前不会自动把匿名 `profileId` 与游局账号合并；登录后排行榜使用账号 `playerId`，本地存档保留原 `profileId`。如需合并历史成绩，另做迁移与审计。
- **游客账号**：游局游客也能授权；游客 Session 失效后需重新登录游局，但星渡账号映射仍保留。
- **多设备冲突**：账号云存档是手动上传/下载 + 乐观锁，不自动合并；冲突时两个版本都保留。
- **活动时间**：星织限定池结束时间仍由客户端判断，账号接入不改变这一点。
