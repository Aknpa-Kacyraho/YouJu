# 星渡 v1.0.1 四项改动与生产自检（Round 7）

## 0. 你的角色

你是独立审计者。生产已部署 v1.0.1。请只做自检，不扩范围：找出四项改动和生产状态中的 P0/P1 问题、遗漏和矛盾，给出最小修复；不要建议新功能。

## 1. 四项实现

### A. 旧客户端 426

- 新前端 `/api/game/v1/*` 带 `X-Starfall-Client: web/1.0.0`。
- 服务端在认证前只对 `web/0.x` 返回 426 `CLIENT_UPGRADE_REQUIRED`；缺失/未知不拦截。
- 旧 `/api/cloud/*` 写接口仍 410。
- 生产验证：`web/0.9.0` → 426；无头 → 401/业务校验；旧 PUT → 410。

### B. operations 自动清理

- 新表 `action_receipts(user_id, operation_id, request_hash, result_json, created_at, PK(user_id,operation_id))`。
- 启动时 `INSERT OR IGNORE` 从 operations 回填 receipts。
- `applyGameAction` 幂等检查改查 receipts；成功后同事务写 receipts + operations。
- `cleanup-operations.mjs`：默认 dry-run；`--apply` 保留 90 天/10,000 条，最近 7 天不删；删除 operations，不删 receipts。
- 生产 cron：`40 3 * * * /opt/starfall/cleanup-operations.sh`。
- 生产当前 operations=248、receipts=248、integrity=ok；dry-run 无候选。

### C. viewedStories

- 新增 action `character_story.view`，payload `{characterId}`。
- 服务端校验：`CHARACTER_STORIES[characterId]` 存在、角色已拥有、affection ≥ story.threshold；集合并入 `viewedStories`。
- 前端 account 模式打开剧情时 dispatch；游客模式保持本地。
- 单测：首次写入、重复不重复、未拥有拒绝。
- 生产账号当前好感 3，未达到剧情阈值，未做真实 UI 打开。

### D. cleanup 14 天闸门

- `cleanup-legacy.mjs --apply` 需 `--confirm-delete-legacy-data`，且早于 2026-12-27 拒绝。
- 基线 `/opt/starfall/legacy-cleanup-baseline.json` 记录 cloud-saves/auth 哈希、大小、mtime。
- 本次未删除旧数据。

## 2. 生产状态

- release v1.0.1，commit `26f7fb6`，tag `starfall-release-v1.0.1`。
- 发布包 SHA-256 `4fdca...`；`starfall-api`/`starfall-web` Up；health 200；新 JS 200。
- SQLite schema 1，save v3，players 2，operations/receipts 248，integrity ok。
- 备份 `/opt/starfall/backups/pre-v1.0.1`；归档 `/opt/starfall/archive/v-pre-v1.0.1`。
- 旧 `cloud-saves.json`/`auth.json` 保留。

## 3. 已知残留

- GitHub 连接重置：v1.0.1 commit/tag 和部署文档 commit 仅本地，未 push。
- 全新 OAuth、第二设备验证未完成（用户操作）。
- `action_receipts` 目前不清理；会随点击持续增长。
- `cleanup-legacy` 的基线哈希只记录，没有在 apply 时自动比对。
- 界面上 viewedStories 的真实 UI 未验证。
- 监控只有 5 分钟 health 日志和 operations 日志，没有外部告警。
- `verify-export.mjs` 直接执行路径问题已用 `verify-export-cli.mjs` 包装。

## 4. 请输出

1. 四项是否都有 P0/P1 缺口
2. 生产状态是否有必须立即修的风险
3. 残留项排序（必须现在修 / 观察 / 14 天后）
4. 最小修复清单
5. 是否可以暂停观察
