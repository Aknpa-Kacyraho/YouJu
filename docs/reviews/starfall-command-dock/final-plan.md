# 星渡左侧功能坞 · 最终方案

> 来源：`docs/reviews/starfall-command-dock/discussion-round1*`
> 状态：实现完成，待发布

## 决策

| 项目 | 决定 |
|---|---|
| 顶部 tab | 只保留公会 / 招募 / 角色 / 远征 |
| 功能坞 | 角色卡下方「背包 / 每日委托 / 排行榜」三个入口 |
| 桌面 | 右侧抽屉，遮罩覆盖全应用，背景不可交互 |
| 移动端 | 全屏 Sheet；非公会 tab 在顶部 tab 下显示紧凑横排入口 |
| 好友 | 实现后再加入，不做死按钮 |
| 图标 | 内联 SVG 线性图标，不生成图片 |
| 状态 | 单个 `activeFeature`，不新增 URL/存档/API |
| 跳转 | 每日委托「去完成」先关闭面板，再切换/滚动 |
| 徽标 | 首版不做红点；后续只接真实业务状态 |
| 版本 | v1.3.0 |

## 实现

- `CommandDock.tsx`：三个 SVG 按钮，full/compact 两种布局。
- `FeaturePanelHost.tsx`：桌面右侧抽屉、移动端全屏 Sheet、遮罩、Esc、焦点陷阱、关闭后焦点返回、背景滚动锁定。
- `App.tsx`：移除背包 tab、公会页每日委托、远征页排行榜；接入 `activeFeature` 和 host。
- `DailyTasksPanel` 仍复用；`onAction` 先关闭面板再跳转。
- 新手手册「每日委托」改为打开功能面板。

## 测试

- guild：70 tests / tsc / vite build。
- 本地浏览器：
  - 桌面：左侧功能坞不遮挡角色卡；三个抽屉正常；排行榜领取/改名仍在。
  - 375px：公会页功能坞、非公会页紧凑入口、全屏 Sheet、Esc 关闭。
  - 弹窗遮罩、滚动、焦点返回。

## 部署

备份 → 替换 dist（server 无变化，无需改 .mjs）→ 重启/重载 `starfall-web` → smoke 背包/每日/排行榜入口。
