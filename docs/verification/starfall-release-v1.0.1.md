# 星渡公会 v1.0.1 发布基线

> 状态：Release Candidate，生产 hotfix；基于 v1.0.0
> 日期：2026-12-13

## 1. 变更

- 旧客户端 426：新版 `/api/game/*` 识别 `X-Starfall-Client: web/0.x` 并返回 426；旧 `/api/cloud` 写接口保持 410。
- operations 清理：新增 `action_receipts` 独立幂等收据；operations 仅作审计，默认保留 90 天/10,000 条，独立 dry-run/apply 脚本与 cron。
- viewedStories：新增 `character_story.view` 动作，服务端白名单/拥有/好感校验，集合式持久化。
- cleanup 闸门：`cleanup-legacy.mjs --apply` 需要 `--confirm-delete-legacy-data` 且不早于 2026-12-27；本次不删除。
- 备份/健康检查继续使用容器执行。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.0.1 |
| `starfall-server` | 1.0.1 |
| `starfall-game-core` | 1.0.1 |
| 部署整体 | `starfall-release-v1.0.1` |
| SQLite schema | 1（新增 `action_receipts`，自动建表/回填） |
| 存档结构 | v3 |

## 3. 数据兼容

- `action_receipts` 在启动时自动创建，并从现有 `operations` 回填；不需要手工 migration。
- 旧存档缺 `viewedStories` 时按空数组处理。
- 426 只影响明确标记为 `web/0.x` 的请求；缺失/未知版本不拦截。
- cleanup 不删除任何旧数据。

## 4. 验证

- game-core：typecheck / 10 tests / build。
- guild：build；58 tests。
- server：auth/cloud/game-store/game-api/HTTP/migration/rehearsal/cleanup/backup/export/kill/operations 全通过。
- 生产 preflight / rehearsal / backup 在 v1.0.0 已验证；本次为无迁移 hotfix。

## 5. 部署

- 备份到 `/opt/starfall/backups/pre-v1.0.1`，归档旧 server/dist 到 `/opt/starfall/archive/v-pre-v1.0.1`。
- 替换 `/opt/starfall/server`、`/opt/starfall/dist`，重启 `starfall-api` / `starfall-web`。
- 启动后检查 `action_receipts` 回填、health、426、旧 410、真实写入。
- 不执行 cleanup。
