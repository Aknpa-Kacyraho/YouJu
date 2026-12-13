# 星渡 v1.3.6 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.6` / commit `5ff3df1423bd9707ed11ff120a6b25949b1d1128`
> 发布包 SHA-256：`35bbe02bbdbfad60de66aa12094bafe120d2f7895bedf4cf0d5f09e55e4528da`
> 范围：frontend-only（前端 1.3.5；server 1.3.2、game-core 3.0.0 不变）
> 基线文档：`docs/verification/starfall-release-v1.3.6.md`

## 1. 部署前

- 生产 `release-state.json`：`starfall-v1.3.5` / full / frontend 1.3.4 / server 1.3.2 / 2 名玩家。
- 容器：`starfall-api`、`starfall-web` 均 Up；API 镜像 `youju:0.9.19`。
- 线上静态入口：`assets/index-BnhjbNbQ.js`。

## 2. 备份与回滚资产

- 旧 dist 归档：`/opt/starfall/archive/v-pre-v1.3.6/dist`。
- release-state 原文件备份：`/opt/starfall/release-state.json.bak-20261213-v1.3.6`。
- 数据、server、数据库、Caddy 未改动，未做数据备份（frontend-only）。

## 3. 部署

1. 上传发布包到 `/tmp/starfall-v1.3.6.tar.gz`，SHA-256 与本地一致。
2. 解压到 `/opt/starfall/releases/starfall-v1.3.6`，容器内 `verify-release.mjs .` 返回 `ok: true`。
3. 归档当前 `dist` 与 `release-state.json`。
4. 停止 `starfall-web`（`starfall-api` 保持运行）。
5. 清空 `/opt/starfall/dist` 内容后复制 `app/dist/.`，保留 bind mount 目录 inode。
6. 启动 `starfall-web`（脚本 trap 保证失败时也会重新启动）。
7. 更新 `/opt/starfall/release-state.json`。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| `starfall-web` | Up |
| 公网静态入口 | `assets/index-CIWd2EwR.js` / `index-CzHWa8cO.css` |
| 公网 JS / CSS | 200 / 200 |
| 公网 `/api/health` | 200；`auth.degraded=false` |
| `starfall-web` 日志 | 启动正常，无未预期错误 |
| 真实浏览器页面 | 首页加载成功；新 JS `index-CIWd2EwR.js`；console 无错误 |
| 活动入口 | 左侧「活动」按钮存在；活动中心打开正常 |
| 活动面板 | 限时活动：星桥修复、星海邂逅、星海委托；游客只读提示正常 |
| `release-state` | `starfall-v1.3.6` / frontend / frontend 1.3.5 / server 1.3.2 |

## 5. 未验证

- 生产登录账号下星桥贡献/领取、新人手册领取的端到端流程（本地游客流程已验证）。
- 真实 1440 桌面窗口与真实手机设备（本地 375×700 iframe 已验证）。
- 星海委托进行中/归来的真实计时状态。
- 生产游客真实领取奖励（未在生产档上执行写操作）。

## 6. 回滚

1. 停止 `starfall-web`（`starfall-api` 不变）。
2. 清空 `/opt/starfall/dist` 内容，复制 `/opt/starfall/archive/v-pre-v1.3.6/dist/.` 回去。
3. 启动 `starfall-web`，验证静态入口回到 `assets/index-BnhjbNbQ.js`。
4. 恢复 `release-state.json` 为备份文件或写回 `starfall-v1.3.5`。
