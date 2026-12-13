# 星渡 v1.0.1 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.0.1` / commit `26f7fb6`
> 发布包 SHA-256：`4fdca118720667de1647770c9c8307ff5c51e4aacaf755cb75a1490916e84e11`
> 基于 v1.0.0，无存档迁移；`action_receipts` 启动时自动建表并从 `operations` 回填。

## 1. 部署前

- 发布包 124 个文件，VPS 上 `verify-release.mjs` 通过。
- 备份：`/opt/starfall/backups/pre-v1.0.1`（SQLite + JSON + SHA256SUMS）。
- 旧版本归档：`/opt/starfall/archive/v-pre-v1.0.1`。
- 停 `starfall-api` / `starfall-web`，替换 server/dist，重启。

## 2. 部署后验证

| 检查 | 结果 |
|---|---|
| health | 200 |
| 新 JS | `assets/index-pRiV6Mmh.js`，200 |
| 旧云存档写接口 | 410 |
| `X-Starfall-Client: web/0.9.0` | 426 `CLIENT_UPGRADE_REQUIRED` |
| 无版本头 | 正常 401/业务校验，不误判 |
| `action_receipts` | 225 条，与 operations 回填一致 |
| `operations` | 约 226 条 |
| SQLite integrity | ok |
| `cleanup-operations` dry-run | `before=226, oldRows=0, excess=0`，未删除 |
| 旧数据 | `cloud-saves.json` / `auth.json` 保留；未 cleanup |

## 3. 四项需求

### 426

- 新版前端所有 `/api/game/v1/*` 带 `X-Starfall-Client: web/1.0.0`。
- 服务端只对 `web/0.x` 返回 426；缺失/未知版本不拦截；旧 `/api/cloud` 继续 410。
- 前端收到 426 弹确认后刷新，不清 localStorage。

### operations 自动清理

- 新增 `action_receipts` 独立幂等表；`operations` 只作审计。
- `cleanup-operations.mjs` 默认 dry-run；`--apply` 保留 90 天/10,000 条，最近 7 天不删。
- 生产 cron：`40 3 * * * /opt/starfall/cleanup-operations.sh`；日志 `/opt/starfall/logs/operations.log`。
- 当前无候选删除。

### viewedStories

- 新增 `character_story.view` action；服务端校验角色剧情存在、已拥有、好感阈值，集合式写入 `viewedStories`。
- 前端 account 模式打开角色剧情时 dispatch；游客模式保持原有本地行为。
- 单测覆盖：首次写入、重复不重复、未拥有拒绝。
- 生产所有者账号当前莉西亚好感 3，未达到剧情阈值，未做真实剧情打开验证。

### cleanup 14 天闸门

- `cleanup-legacy.mjs --apply` 现在额外要求 `--confirm-delete-legacy-data`，且不早于 2026-12-27。
- 基线：`/opt/starfall/legacy-cleanup-baseline.json`（cloud-saves/auth 哈希、大小、mtime、holdUntil）。
- 本次未删除任何旧数据。

### 自检补充（Round 7）

- `cleanup-legacy` 现在在 apply 前强制比对基线的 `cloud-saves.json` 与 `auth.json` SHA-256；缺失/变化/格式错误都拒绝删除。生产验证：不带确认参数的 apply 返回 `CONFIRM_REQUIRED`。
- `cleanup-operations` 输出增加 `receiptsBefore/After`，每天可观察 receipts 增长。
- 备份恢复确认：把 `pre-v1.0.1` 的 SQLite 复制到临时路径，`integrity_check=ok`、`foreign_key_check=0`、`players=2`。
- 无 P0；两个验收缺口是 viewedStories 真实 UI 和全新 OAuth/第二设备。
- GitHub 连接仍失败；v1.0.1 commit/tag 和本轮文档尚未 push。

## 4. 待完成

- 全新游局 OAuth 登录、第二台设备验证（用户操作）。
- 14 天后（2026-12-27）评审旧数据 cleanup；本次不删。
- 生产角色剧情实际打开验证（需好感达到阈值）。
