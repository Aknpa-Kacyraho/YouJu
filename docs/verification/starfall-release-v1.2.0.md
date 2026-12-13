# 星渡公会 v1.2.0 发布基线（2026-12-13）

> 状态：已部署生产（2026-12-13），S1 收藏品 + 背包 + 星海委托结束时间
> 基于 v1.1.0
> 部署记录：`docs/verification/starfall-v1.2.0-production-deploy-2026-12-13.md`

## 1. 变更

- 两件 S1 限定收藏品补图：星桥残响 / 星海邮戳（512×512 WebP，`public/art/items/`）。
- 新增主导航「背包」：
  - 收藏品卡片：图片、名称、描述、S1 标签、已拥有/未获得。
  - 远征材料：星辉木料 / 远古齿轮 / 星砂。
  - 活动凭证：星海徽记、远征勋章。
  - 直接读取当前 state，不新增 inventory 表或第二套资产。
- 星海委托 S1 活动窗口：`2026-12-13T00:00:00Z` 至 `2027-01-18T23:59:59Z`。
  - 结束后禁止新开与兑换。
  - 已开始的委托仍可领取，不增加额外领取期限。
  - 进行中的委托按 `startedAt` 归属版本；兑换/1% 彩蛋只抽取当前版本，避免 S2 抽到 S1。
- 收藏品增加 `version` / `art` 内容字段；赠加 `paidCollectiblesForVersion` / `isPaidExpeditionOpen` / `paidExpeditionVersionAt` 纯函数。
- 不修改 `PaidExpeditionState` 持久化结构，不提升 stateVersion。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.2.0 |
| `starfall-server` | 1.2.0 |
| `starfall-game-core` | 1.2.0 |
| 部署整体 | `starfall-release-v1.2.0` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- game-core：34 tests / typecheck / build。
- guild：70 tests / typecheck / vite build。
- server：paid-expedition、game-api HTTP、全量套件通过。
- 本地浏览器：背包桌面/375px、收藏品图片、S1 标签、未获得灰显、材料与凭证数量。

## 4. 部署

- 备份 SQLite、server、dist。
- 替换 server/dist 内容，重启 `starfall-api` / `starfall-web`。
- smoke：背包图片与新 tab、星海委托结束时间显示、旧接口仍 410、健康检查。
- 回滚资产保留；无数据库迁移。
