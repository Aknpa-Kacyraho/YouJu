# 星渡公会 v1.3.4 发布基线（2026-12-13）

> 状态：server-only 安全与鲁棒性补丁
> 基于 v1.3.3（前端）与 server 1.3.1
> 部署记录：`docs/verification/starfall-v1.3.4-production-deploy-2026-12-13.md`

## 1. 修复

- **非法 Host 可打崩进程**：`server.mjs` 不再用 `Host` 头拼 URL 基址，改用固定基址；请求分发增加顶层 try/catch，未预期错误返回 500 而不是 unhandled rejection。
- **旧云存档 restore 未退役**：`POST /api/cloud/v1/restore` 现在与其它旧写接口一致受 `STARFALL_LEGACY_CLOUD_WRITE` 门禁，默认 410。
- **原型键与类型注入**：`shop.exchange` 只接受自有键；`story.complete`/`story.claim` 只接受已知剧情；`expedition.start` 要求 `monsterIds` 是数组；`expedition.exchange` 只接受 contract/starlight。
- **存档校验**：设施等级上限 1000（避免 `1.25^level` 溢出为 Infinity）；`eventStoriesViewed`/`characterStories` 做数组/对象校验；岗位角色必须已拥有才会提供加成。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.3（不变） |
| `starfall-server` | 1.3.1（文件版本不变，server patch） |
| `starfall-game-core` | 1.3.1（`RULES_VERSION` 3.0.0 不变） |
| 部署整体 | `starfall-release-v1.3.4` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- `starfall-game-core`：35 tests 通过；build 生成 `game-core.mjs`。
- `starfall-server`：全部 mjs 套件通过（auth、cloud-save、game-store、game-api、leaderboard、claim、migration、cleanup、backup、export、kill-recovery）。
- `starfall-guild`：70 tests 通过；build 成功（v1.3.3）。
- 未执行：真实浏览器端到端、生产 Host 头攻击预演。

## 4. 部署

- 替换 `/opt/starfall/server/{server.mjs,cloud-save.mjs,game-core.mjs}`，重启 `starfall-api`。
- 前端 `dist` 不变；无数据库迁移。
- 回滚：恢复 `/opt/starfall/archive/v-pre-v1.3.4-server/` 后重启 `starfall-api`，恢复 `release-state.json.bak-20261213-v1.3.4`。
