# 星渡公会 v1.0.0 发布基线（本地，未部署）

> 状态：Release Candidate，本地提交完成，未推送、未部署生产
> 日期：2026-12-13
> 对应设计：`docs/design/starfall-authoritative-architecture.md` 等五份
> GPT Round 3 结论：有条件通过，暂缓生产变更；先完成可恢复性、隔离演练和版本冻结。

## 1. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` 前端 | 1.0.0 |
| `starfall-server` | 1.0.0 |
| `starfall-game-core` | 1.0.0 |
| 部署整体 | `starfall-release-v1.0.0` |
| SQLite schema | 1 |
| 存档结构 | v3 |
| 复用游局镜像 | `youju:0.9.19` |

## 2. 提交

- `2dbbaeb` feat(starfall): add shared game-core and save v3
- `75dd6b7` feat(starfall): add sqlite authoritative save api and migration
- `3159e40` feat(starfall): switch account mode to server-authoritative autosave
- 本文件所在提交：docs/deploy/tooling；tag `starfall-release-v1.0.0`

## 3. 构建产物

- `apps/starfall-server/game-core.mjs`
  SHA-256 `76cff458c4b49c89271047f5586eefffc6df906dd3ce1c89549d74eb07df775f`
- `apps/starfall-guild/dist/assets/index-ItXjds23.css`
  SHA-256 `24b8f7cdbc83c106097a5dac9350ee2af76f5727c7c0f589f15674ee078311db`
- `apps/starfall-guild/dist/assets/index-RmTd4hoS.js`
  SHA-256 `9a99feb502c9f4f24a9b4d4eddb5a672623899d1863a3fc8bbb8d5641bf0fbbd`

部署时必须使用同一批构建产物；前端与 `game-core.mjs` 不能分开升级。

## 4. 上线前置（按 GPT Round 3）

- [x] 本地 commit / 版本基线
- [x] SQLite → JSON 导出、回灌、再导出哈希一致
- [x] 隔离环境 SQLite kill 恢复测试（已提交、未提交事务）
- [x] 迁移脚本、cleanup dry-run、备份脚本测试
- [x] 合成 24 账号的隔离迁移演练（20 个有云档、4 个缺失、重复迁移幂等、导出回灌一致）
- [ ] 生产数据脱敏副本演练（需要生产备份）
- [ ] 生产配置预检（Node/SQLite 版本、8787、bind mount、Caddy）
- [ ] 维护窗口、外部冷备、生产迁移
- [ ] 真实 OAuth / 双设备验证
- [ ] 旧数据 cleanup（至少延后 30 天，且需 dry-run）

## 5. 生产交付状态

- GPT Round 4 结论：生产切换 **NO-GO**。当前执行环境没有 VPS SSH 凭证（`Permission denied (publickey)`），也没有生产备份/隔离演练。
- 已完成：自包含发布包、发布包校验器、生产只读 preflight、生产数据隔离演练脚本、RUNBOOK / ROLLBACK、本地测试报告。
- 发布包位置：`releases/starfall-v1.0.0/` 与 `releases/starfall-v1.0.0.tar.gz`（不提交 Git）。
- 下一步：由具备 VPS 权限的操作者执行 `RUNBOOK.md` 的窗口前演练；演练通过后再安排维护窗口。
- 本次不 push 部署结果；旧数据 cleanup 不执行。

## 6. 生产切换摘要

1. 维护窗口；停止旧写入。
2. 备份 `cloud-saves.json`、`auth.json`、`leaderboard.json`、`starfall.db`（如已存在），计算哈希并复制到 VPS 外。
3. 停 `starfall-api`，确认进程退出。
4. `migration-preflight.mjs` → `migrate-to-sqlite.mjs` → `integrity_check` / `foreign_key_check`。
5. 启动新版；检查 `/api/health`、`/api/auth/me`、`/api/game/v1/state`。
6. 部署 `dist`；smoke：登录、读档、点击、刷新、换设备。
7. 观察 7 天；旧数据冻结，30 天内不 cleanup。

## 7. 回滚

- 代码回滚只适用于旧代码能读当前数据库 schema 的窗口；SQLite 上线并产生新数据后不能直接切回旧 JSON。
- 数据回滚：停写 → 留档故障库 → 恢复部署前冷备 → `integrity_check` → 启动兼容版本。
- `verify-export.mjs` 已证明导出→空白库回灌→再导出一致；生产回滚仍以部署前冷备为主。
- 触发条件：`integrity_check` 失败、写入成功但读取丢失、登录普遍失败、存档哈希无法解释变化。
