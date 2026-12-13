# 星渡公会 v1.3.6 发布基线（2026-12-13）

> 状态：活动中心前端发布（frontend-only），部署待执行
> 基于 v1.3.5（frontend 1.3.4 / server 1.3.2）
> 部署记录：`docs/verification/starfall-v1.3.6-production-deploy-2026-12-13.md`

## 1. 变更

### 1.1 活动中心

- 左侧快捷坞新增「活动」按钮，复用 `FeaturePanelHost` 抽屉/全屏 Sheet。
- 活动面板分「限时活动 / 常驻内容」：
  - 限时：星桥修复（就地贡献/领取）、星海邂逅（跳转招募限定池）、星海委托（跳转远征）。
  - 常驻：新人手册（就地完成/领取）、魔兽图鉴奖励、好感度奖励（跳转角色）。
- 新人手册与星桥修复从公会 tab 迁入活动中心；公会页回归设施经营，移除限定横幅。
- 有真实可领取奖励时活动入口显示红点；已结束且无可领取的活动进入「往期活动」折叠区。
- 活动定义与状态派生在前端（`game/events.ts`），不新增 API、持久化字段或 `stateVersion`。

### 1.2 验证

- `starfall-guild`：4 文件 / 79 tests 通过（新增 9 个活动状态用例）。
- `tsc --noEmit`、`vite build` 通过。
- 本地浏览器：活动入口/红点、面板分区、新人手册领取、图鉴跳转、375×700 iframe 布局、console 无错误。

## 2. 版本

| 组件 | 版本 |
|---|---|
| `starfall-guild` | 1.3.5 |
| `starfall-server` | 1.3.2（不变） |
| `starfall-game-core` | 1.3.2（不变，`RULES_VERSION` 3.0.0） |
| 部署整体 | `starfall-release-v1.3.6` |
| SQLite schema | 1（无迁移） |
| 存档结构 | v3（字段不变） |

## 3. 部署

- 仅替换 `/opt/starfall/dist` 内容，重启 `starfall-web`；不重建/重启 `starfall-api`，不改 server、数据库、存档、Caddy。
- 部署前归档当前 `dist` 与 `release-state.json`。
- 发布包解压后先在容器内执行 `verify-release.mjs`，要求 `ok: true`。
- 回滚：恢复 `/opt/starfall/archive/v-pre-v1.3.6/dist` 内容，重启 `starfall-web`，恢复 `release-state.json`。

## 4. 未验证

- 真实 1440 桌面窗口与真实手机设备。
- 登录账号下星桥贡献/领取的生产端到端流程。
- 星海委托进行中/归来的真实计时状态。
