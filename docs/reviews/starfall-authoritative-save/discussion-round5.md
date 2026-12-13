# 星渡 v1.0.0 上线后：验证、观察与下一步（Round 5）

## 0. 你的角色

你是独立运维/架构评审者。v1.0.0 已部署生产，用户给出“全部授权”。请给出上线后 7 天内的验证顺序、回滚窗口、旧数据清理条件和 P2 优先级。

## 1. 实际部署结果

- 发布：`starfall-release-v1.0.0`，commit `b401f4c`，发布包 SHA-256 `e549ef...`。
- 生产：`starfall-api`（youju:0.9.19，bind `/opt/starfall/server`、`/opt/starfall/data`）+ `starfall-web`（Caddy）。
- 迁移：2 个账号、2 个玩家，0 失败，`integrity_check=ok`，导出回灌一致。
- 数据：`cloud-saves.json`/`auth.json` 保留；新 `starfall.db` 约 96 KB；旧 `leaderboard.json` 部署前就不存在。
- 备份：`/opt/starfall/backups/pre-v1.0.0`；旧版本归档 `/opt/starfall/archive/v-pre-v1.0.0`。
- smoke：health 200、首页 200、新 JS 200、未登录 game state 401、现有所有者 Session 可读 state（v3，`explorePoints=0`）。
- **未验证**：全新游局 OAuth 登录、第二台设备、真实点击/抽卡后的刷新恢复。
- 旧数据 cleanup 未执行。
- 代码/tag 已 push；部署记录 commit `04d8531` 因 GitHub 连接重置尚未 push。

## 2. 已知问题

- 在容器内直接 `node verify-export.mjs` 偶发 `MODULE_NOT_FOUND`；复制到 `/tmp` 或动态 import 正常。不影响线上服务，但影响运维命令可复制性。
- 所有者账号的探索积分按迁移规则清零，进入 S1 新赛季。
- 旧排行榜文件缺失是部署前现状。
- 生产 host 无 Node，所有脚本通过 `youju:0.9.19` 容器执行。
- 旧数据与新 SQLite 并存；旧前端写接口默认 410。

## 3. 请重点回答

1. 上线后 0–24 小时、1–7 天分别应验证什么？按优先级排序。
2. 全新 OAuth 和第二设备验证，具体最小步骤和验收标准；失败时如何区分前端、Session、Caddy、数据库问题。
3. 7 天回滚窗口内，什么情况应回滚？回滚是否要删除新 `starfall.db`？
4. 旧数据 cleanup 的最早时间、前置条件、dry-run 检查清单；是否保留长期归档。
5. `verify-export` 的容器路径问题是否值得现在修，还是只改 runbook？
6. 接下来 P2 优先级：历史快照、资源门禁、旧前端 426、监控/告警、其他。
7. 是否需要现在补监控/日志/每日健康检查？最小方案是什么。
8. 部署记录 commit 未 push 的处理建议。

## 4. 输出要求

1. 结论：现在最该做什么
2. 0–24 小时清单
3. 1–7 天清单
4. 回滚/清理决策
5. P2 优先级
6. 一句话判断
