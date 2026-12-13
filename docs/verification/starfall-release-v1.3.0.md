# 星渡公会 v1.3.0 发布基线（2026-12-13）

> 状态：已部署生产（2026-12-13，frontend-only），左侧快捷功能坞
> 基于 v1.2.0
> 部署记录：`docs/verification/starfall-v1.3.0-production-deploy-2026-12-13.md`

## 1. 变更

- 顶部导航收敛为四个核心 tab：公会 / 招募 / 角色 / 远征。
- 角色卡下方新增快捷功能坞：背包 / 每日委托 / 排行榜。
  - 桌面端右侧抽屉。
  - 移动端全屏 Sheet；非公会 tab 在顶部 tab 下显示紧凑横排入口。
  - 背景遮罩、Esc、焦点陷阱、关闭后焦点返回、背景滚动锁定。
- 背包从顶部 tab 移除；每日委托从公会页移除；排行榜从远征页移除，统一从功能坞打开。
- 每日委托「去完成」先关闭面板再切换/滚动；新手手册「每日委托」改为打开面板。
- 不新增 URL、API、存档字段；复用现有 `InventoryPanel` / `DailyTasksPanel` / `LeaderboardPanel`。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.0 |
| `starfall-server` | 1.3.0 |
| `starfall-game-core` | 1.3.0 |
| 部署整体 | `starfall-release-v1.3.0` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- guild：70 tests / tsc / vite build。
- 本地浏览器：桌面功能坞、三个抽屉、375px 公会/非公会入口、全屏 Sheet、Esc。
- server 无运行时改动。

## 4. 部署

- 只替换前端 `dist`；server 可不重启。
- 重启/重载 `starfall-web`，验证入口与旧接口 410、health。
