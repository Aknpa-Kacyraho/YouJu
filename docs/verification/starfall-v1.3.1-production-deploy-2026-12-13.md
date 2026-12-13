# 星渡 v1.3.1 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.1` / commit `f537773`
> 发布包 SHA-256：`cd12d9073d05773e74b9f984bcaa07b8bcf2e0749eaba08c3436df25e3d15c90`
> 范围：前端 only；server 保持 v1.2.0

## 1. 修复

- 跨 Tab 设施任务：远征/招募打开每日委托，点击「强化一次设施」会切回公会并聚焦设施区域。
- `main` 在面板打开时 `inert` + `aria-hidden`；关闭恢复。
- 功能坞按钮补 dialog ARIA；面板固定 ID。
- 未知收藏品 ID 显示「旧版本收藏品」占位，不删除。
- 去掉重复小标题；面板切换重置滚动。
- 整理委托领取后从当前时刻重新计时，不能把历史冷却连续点完；前端增加请求锁。

## 2. 部署

- 只停 `starfall-web`，`starfall-api` 保持运行。
- 旧 dist 归档：`/opt/starfall/archive/v-pre-v1.3.1/dist`。
- 清空并复制新 dist 内容，保留目录 inode；启动 `starfall-web`。

## 3. Smoke

| 检查 | 结果 |
|---|---|
| health | 200 |
| 旧 leaderboard | 410 |
| 静态入口 | `assets/index-BuqSSo3n.js` |
| 容器 | `starfall-web` Up, `starfall-api` Up |
| release-state | v1.3.1 / frontend-only / server 1.2.0 |

## 4. 未验证

- 生产真实跨 Tab 设施跳转（本地已验证）。
- 生产整理委托连续点击（本地/单测已验证；实际冷却需 30s 观察）。
- 真实 iPhone/Safari、第二设备。

## 5. 回滚

- 恢复 `/opt/starfall/archive/v-pre-v1.3.1/dist` 内容，重启 `starfall-web`。
- 不影响 server/数据库/存档。
