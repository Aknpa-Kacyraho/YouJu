# 星渡 v1.3.0 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.3.0` / commit `2a83708`
> 发布包 SHA-256：`4d31140fdeefcf5b35b0d2a716327623c5f5474f7cc0db1bf5281e932c2dc190`
> 范围：前端 only；server 保持 v1.2.0 运行代码不变

## 1. 部署前

- 生产原前端 v1.2.0（`index-CR9FGMR5.js`），server v1.2.0。
- 发布包 120 个文件，容器内 `verify-release.mjs`：`ok: true`。

## 2. 备份

- 旧 dist 归档：`/opt/starfall/archive/v-pre-v1.3.0/dist`。
- `starfall-web` 容器 inspect：同目录 `container.json`。
- 未改数据库、未改 server、未迁移。

## 3. 部署

- 只停 `starfall-web`，保留 `starfall-api`。
- 清空并复制 `app/dist/.` 到 `/opt/starfall/dist/`（保留目录 inode）。
- 启动 `starfall-web`。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| health | 200 |
| 旧 `/api/leaderboard` | 410 |
| 静态入口 | `assets/index-DzT59fEP.js` |
| 背包图片 | 200 |
| 桌面布局 | 四个核心 tab；左侧角色卡下方功能坞 |
| 背包抽屉 | 正常打开，S1 收藏品/材料/凭证 |
| `starfall-api` / `starfall-web` | Up |
| release-state | `starfall-v1.3.0`，`deploy_scope=frontend`，`server_version=1.2.0` |

## 5. 未验证

- 生产移动端功能坞/Sheet（本地 375px 已验证）。
- 生产排行榜抽屉内领取/改名（本地已验）。
- 真实 iPhone/Safari、第二设备。

## 6. 回滚

- 恢复 `/opt/starfall/archive/v-pre-v1.3.0/dist` 内容，重启 `starfall-web`。
- 不影响 server/数据库/存档。
