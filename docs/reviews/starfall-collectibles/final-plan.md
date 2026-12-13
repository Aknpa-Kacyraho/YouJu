# 星渡 v1.2.0 收藏品与背包 · 最终方案

> 来源：`docs/reviews/starfall-collectibles/discussion-round1*`
> 状态：实现完成，待发布

## 决策

| 项目 | 决定 |
|---|---|
| 活动结束 | S1 星海委托 `2026-12-13T00:00:00Z` 至 `2027-01-18T23:59:59Z` |
| 结束后 | `start` / `exchange` 关闭；`claim` 仍允许，已付金币不损失 |
| 版本隔离 | 进行中的委托按 `startedAt` 查版本窗口；兑换与 1% 彩蛋只抽当前版本 |
| 存档 | 不新增持久化字段，不提升 stateVersion |
| 收藏品 | `version` + `art`；512×512 WebP，`public/art/items/` |
| 背包 | 主导航一级入口；收藏品、材料、凭证；只读现有 state |
| 收藏品展示 | 当前版本全部显示，未获得灰显；历史已拥有也显示 |
| 图片失败 | 回退 `/art/items/backpack.webp` |
| 版本 | v1.2.0 |
| 不做 | 独立图鉴页、交易/赠送、获取时间、独立 inventory 表 |

## 实现

- `content.ts`：版本窗口、收藏品图/版本、`isPaidExpeditionOpen`、`paidExpeditionVersionAt`、`paidCollectiblesForVersion`。
- `economy.ts`：开始/兑换结束检查；领取按开始时间版本抽取。
- `actions.ts`：兑换传入服务端 `now`。
- `InventoryPanel.tsx`：三块内容 + 图片兜底。
- `App.tsx`：新增「背包」tab。
- `ExpeditionPanel.tsx`：S1 截止日、结束状态、按钮禁用、活动后仍可领取。
- 图片：`star-bridge-echo.webp`、`star-sea-stamp.webp`。

## 测试

- game-core 34 tests；guild 70 tests；server 全量（含 paid-expedition 结束后 start/exchange/claim）。
- 本地浏览器：背包桌面/375px、图片、S1 标签、未获得灰显、材料/凭证。

## 部署

备份 → 替换 server/dist → 重启 → 验证背包、星海委托截止显示、旧榜 410、health；无数据库迁移。
