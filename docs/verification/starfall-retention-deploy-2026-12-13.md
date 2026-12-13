# 星渡「版本建造 + 付费远征」生产部署（2026-12-13）

> 状态：**已部署，smoke 通过；main 已合并到 `feat/starfall-integration`（8c63dcc）；v1.1.0 tag 指向 8c5461c，当前部署记录提交未单独打 tag。**
> 目标：`https://starfall.kacyraho.site`
> 关联设计：`docs/design/starfall-retention-proposal.md`

## 1. 部署内容

服务端（`/opt/starfall/server`）：

- `game-store.mjs`：建造三张表、捐献事务、纪念领取、项目惰性结算。
- `game-api.mjs`：建造公开读取/捐献/领取接口，建造错误码映射。
- `cloud-save.mjs`：`paidExpedition` 存档校验。
- `game-core.mjs`：付费远征动作、1% 提前收藏彩蛋、星海徽记/收藏品。

前端（`/opt/starfall/dist`）：

- `index-WXWyZGYY.js` / `index-DzNuV__3.css`（v1.1.0 官方 release 包）
- 公会页「星桥修复」面板、远征页「星海委托」区块、S1 探索排行榜 UI。

未变：`server.mjs` 哈希与生产一致；游局 `youju:0.9.20` 未动；Caddy 未动。

## 2. 备份与回滚资产

- 数据备份：`/opt/starfall/backups/pre-retention-20261213T090257Z`
  - `starfall-2026-12-13T09-04-54-185Z.db`（396K，integrity `ok`，players 2）
  - `starfall.db` 一致性副本（`backup-db.mjs` 已执行 WAL checkpoint + `VACUUM INTO`）
  - `auth.json.*`、`cloud-saves.json.*`、`SHA256SUMS`
- 原 server/dist：`/opt/starfall/archive/v-pre-retention-20261213T090257Z`
- 旧前端：`/opt/starfall/archive/v-pre-v1.1.0-dist-20261213T0925Z`
- 本次替换前的前端：`/opt/starfall/archive/v-pre-v1.1.0-dist-restore-20261213T0945Z`
- 原 container 安全字段：`container.txt`（未保存 env 值）

回滚：

1. `sudo cp -a /opt/starfall/archive/v-pre-retention-20261213T090257Z/server/. /opt/starfall/server/`
2. `sudo rsync -a --delete /opt/starfall/archive/v-pre-retention-20261213T090257Z/dist/ /opt/starfall/dist/`
3. `docker restart starfall-api`
4. 只有确认必须回滚数据时，才停止 API、用 `backups/pre-retention-.../starfall.db` 覆盖；这会丢弃备份后的建造/付费记录，需先冻结写入并核对。

## 3. Smoke 结果

- `starfall-api`：Up；`starfall-web`：Up；`youju-app-1`：healthy（未动）。
- `GET /api/health` → 200。
- `GET /api/game/v1/build` → 200，返回 `star-bridge`，0/120。
- `GET /api/game/v1/leaderboard` → 200；旧 `/api/leaderboard` 返回 410（v1.1.0 有意下线）。
- `GET /api/auth/me` → 200，`configured:true`。
- 新表已自动创建：`build_contributions`、`build_projects`、`build_rewards`。
- `PRAGMA integrity_check` → `ok`；players 2，旧档保留。
- 前端 `index-WXWyZGYY.js`、CSS 200；真实浏览器加载无 console error；建造面板/星海委托/S1 排行榜可见。

## 3.1 并发部署与合并说明（重要）

部署窗口内另一个会话也更新了生产服务端（排行榜索引、名次查询、匿名榜单等）。随后本工作区已执行：

- `main` 快进到 `feat/starfall-integration`（`8c63dcc`）；该分支已合并 `feat/starfall-explore-board`，包含剧情、建造、付费远征、S1 探索排行榜。
- 星渡代码路径与 integration 同步；非星渡的未提交改动保留在工作区，未进入本次发布。
- 本地 `game-store.mjs` / `game-api.mjs` / `cloud-save.mjs` / `game-core.mjs` 哈希与生产完全一致：

| 文件 | 生产 = 本地 SHA-256 |
|---|---|
| `game-store.mjs` | `9b4121219aee2c468369f9054710e23975eb4408ca840cc22e3e3eeac65260e6` |
| `game-api.mjs` | `ebaf6e2d947a4dc3c88435a2e57ea86fdc40106ba227b479c3d30086b986e1af` |
| `cloud-save.mjs` | `1f8f0964d9214a587e901072353f6d24e6ad09755b64d0c547af81d05f6738d2` |
| `game-core.mjs` | `d550d299e92071e46663ca885d24d92d5c765d784050ef00afffbcdb288383c3` |

- 已核对：`contributeToBuild`、`personalRemaining`、`allComplete`、`star-bridge-echo`、`star-sea-stamp`、`paidExpedition` 均存在；`GET /api/game/v1/build` 正常。
- 回滚 server 到 `v-pre-retention` 会同时移除排行榜/剧情改动；执行前必须确认。


## 4. 未验证 / 风险

- **发布边界**：`dist` 使用 v1.1.0 官方 release 包（`index-WXWyZGYY.js`），包含剧情、排行榜、建造、付费远征；非星渡的未提交改动没有进入 dist。
- **合并后并发改动**：完成 integration 合并后，工作区又出现了剧情文本改动（`starfall-game-core/src/content.ts`、`starfall-affection-stories.md`），本地重新构建的 `game-core.mjs` 与生产不再一致；生产仍是 8c63dcc 的合并版本，未部署这批剧情文本。
- **真实账号写入未执行**：生产真实账号当前金币不足 10,000/20,000，未做真实捐献或付费委托；这两条由本地 E2E 和 server HTTP 测试覆盖。
- 375px 全页与键盘验收未完整复跑。
- 付费远征 1% 彩蛋只做了规则单测；生产随机未实测。
- 建造完成后的真实新区域/设施/剧情入口仍未实现；当前只有进度和纪念。
- `release-state.json` 追加了 `retention_deploy`，但 `release` 字段仍是 `starfall-v1.0.1`；`starfall-release-v1.1.0` tag 指向 8c5461c，当前 main 的部署记录提交 8c63dcc 尚未单独打 tag。

## 5. 结论

功能框架已上线并通过基础 smoke；数据备份完整、旧档保留。由于前端包含混合工作区改动，若发现非本功能的 UI 异常，应优先回滚 `dist`，而不是回滚数据库。
