# 星渡公会 · 活动中心实现记录

> 日期：2026-12-13
> 依据：`proposal-round1.md`、`round-1-response.md`、`round-1-summary.md`；用户确认：按方案实施、星桥彻底迁入活动中心、每日委托不收录。
> 状态：实现完成，本地验证通过；未部署。

## 决策

| 项 | 决定 |
|---|---|
| 入口 | `CommandDock` 第 4 个按钮「活动」，复用 `FeaturePanelHost` 抽屉/Sheet |
| 分区 | 「限时活动 / 常驻内容」，默认限时；从"领取新手奖励"进入时直接落在常驻 |
| 就地操作 | 星桥修复（迁移 `BuildPanel`）、新人手册（迁移原 UI 到 `OnboardingPanel`） |
| 目录跳转 | 星海邂逅 → 招募并选中 `limited-ur`；星海委托 → 远征；图鉴 → 角色并筛魔兽；好感度 → 角色 |
| 公会页 | 移除星桥、新人手册和限定横幅，回归设施经营 |
| 每日委托 / 排行榜 | 保留独立快捷入口，不重复收录 |
| 红点 | 仅「有真实可领取奖励」时显示；不计新活动/进行中/即将结束 |
| 往期 | 已结束且无可领取奖励的活动折叠进「往期活动」，当前无内容不渲染 |
| 数据 | 前端静态定义 `game/events.ts` + 从 `save` / `buildState` / `BANNERS` 派生；不改 API、不加字段、不改 `stateVersion` |
| 构建产物 | 只改 `apps/starfall-guild`，不涉及 game-core / server |

## 文件

- 新增 `apps/starfall-guild/src/game/events.ts`：活动定义、状态派生、红点汇总、往期过滤。
- 新增 `apps/starfall-guild/src/game/__tests__/events.test.ts`：9 个状态派生用例。
- 新增 `apps/starfall-guild/src/components/EventCenterPanel.tsx`：分区、卡片、内嵌操作、往期折叠。
- 新增 `apps/starfall-guild/src/components/OnboardingPanel.tsx`：从 `App.tsx` 迁出的新人手册 UI。
- 修改 `CommandDock.tsx`：第 4 个按钮、礼物图标、红点、`aria-label`、4 列布局。
- 修改 `FeaturePanelHost.tsx`：注册「活动中心」标题。
- 修改 `App.tsx`：活动状态派生、入口与跳转、红点、移除公会页星桥/新人手册/限定横幅。
- 修改 `apps/starfall-guild/README.md`：当前功能与目录说明。

## 验证

| 项 | 结果 |
|---|---|
| guild 单测 | 4 文件 / 79 tests 通过（新增 9 个活动用例） |
| `tsc --noEmit` | 通过 |
| `vite build` | 通过（`dist` 已更新） |
| 活动入口 | 快捷坞 4 个按钮正常，红点随可领取状态出现/消失 |
| 活动面板 | 限时活动：星桥（内嵌进度/贡献/领取）、星海邂逅、星海委托；常驻：新人手册、图鉴、好感度 |
| 跳转 | 图鉴卡 → 关闭抽屉 → 角色 tab → 魔兽筛选 → 图鉴区块可见 |
| 新人手册 | 5/5 时「可领取」；领取后契约 +20、金币 +500，卡片变「已完成」，红点消失 |
| 舞台入口 | 「领取新手奖励 →」打开活动中心并落在「常驻内容」 |
| 375px | 同源 iframe 375×700 下活动面板全屏、无横向溢出、主按钮可点 |
| 1000px | 快捷坞 4 列、抽屉布局正常 |

## 未验证

- 真实 1440 桌面窗口（本机浏览器窗口 1000px，未达到 `lg` 断点）与真实手机设备。
- 登录账号下星桥贡献/领取的端到端流程与红点刷新（本地游客只读已验证）。
- 星海委托进行中/归来时的卡片状态与跳转（单测覆盖状态派生，未跑真实计时）。
- 生产发布。

## 部署提示

- 只涉及 `apps/starfall-guild`：重新构建后替换 `/opt/starfall/dist` 内容并重启/重载 `starfall-web`；不改 `starfall-api`、不需要重建 server 镜像。
- 版本号与 tag 按发布流程另行确定；本记录不代表已上线。
