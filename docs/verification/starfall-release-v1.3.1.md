# 星渡公会 v1.3.1 发布基线（2026-12-13）

> 状态：已部署生产（2026-12-13，frontend-only），功能坞 + 整理委托 bugfix
> 基于 v1.3.0
> 部署记录：`docs/verification/starfall-v1.3.1-production-deploy-2026-12-13.md`

## 1. 修复

- **跨 Tab 设施跳转**：每日委托在招募/远征 tab 打开时，点击「强化一次设施」现在会先切回公会 tab，渲染后再滚动并聚焦设施区域；不再依赖固定 120ms。
- **背景隔离**：`FeaturePanelHost` 打开时给 `main` 加 `inert` + `aria-hidden`；面板关闭恢复。键盘和辅助技术无法进入背景。
- **ARIA**：功能坞按钮补 `aria-haspopup="dialog"`、`aria-expanded`、`aria-controls`；面板有稳定 ID。
- **旧收藏品兼容**：背包对 `paidExpedition.collectibles` 中未知/已下架 ID 显示「旧版本收藏品」占位，不删除数据。
- **标题重复**：移除背包重复小标题；每日委托改为「今日进度」；排行榜改为「赛季信息」。
- **滚动位置**：面板内容容器按 feature 重置挂载，切换面板不继承上一面板 scrollTop。
- **设施焦点**：设施面板 `tabIndex=-1`，跳转后焦点落在设施区域，而非被卸载的触发按钮。
- **整理委托防刷**：领取一次后 `lastClickAt` 从当前时刻重新计时，不能把历史冷却一次性连续点完；前端增加请求锁，避免并发点击重复提交。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.1 |
| `starfall-server` | 1.3.1 |
| `starfall-game-core` | 1.3.1 |
| 部署整体 | `starfall-release-v1.3.1` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 验证

- guild 70 tests / tsc / vite build。
- 本地浏览器：远征 tab 打开每日委托 → 强化设施 → 切回公会并滚到设施；`main.inert=true`；背包未知 ID 显示占位；桌面/375px 入口正常。
- server 全量通过（运行时无改动）。

## 4. 部署

- 只替换前端 `dist`；server 不重启。
- 重载 `starfall-web` 后验证入口、设施跳转、背包、旧接口 410。
