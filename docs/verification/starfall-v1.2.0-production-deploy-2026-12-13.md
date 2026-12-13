# 星渡 v1.2.0 生产部署记录（2026-12-13）

> 发布：`starfall-release-v1.2.0` / commit `fb7f97d`
> 发布包 SHA-256：`1bb12a603ff1ff61e7e3aed115f662e549ea5285981e99928a4195210d42e2c9`
> 内容：S1 收藏品图片 + 背包 + 星海委托结束时间

## 1. 部署前

- 生产原为 v1.1.0 / `8c5461c`。
- 发布包 120 个文件，容器内 `verify-release.mjs`：`ok: true`，无失败/警告。
- 两张收藏品图包含在 `app/dist/art/items/`。

## 2. 备份与回滚

- 停 `starfall-api` / `starfall-web`。
- SQLite 一致性备份：
  - `/opt/starfall/backups/pre-v1.2.0/starfall-2026-12-13T09-44-37-131Z.db`
  - `bytes=643072`，`players=2`，`integrity=ok`
- 旧 server/dist 归档：`/opt/starfall/archive/v-pre-v1.2.0/`。
- 安全回滚 server：`/opt/starfall/archive/v-pre-v1.2.0/safe-server`（旧榜保持 410）。
- JSON 与 `.bak` 一并备份，生成 `SHA256SUMS`。

## 3. 部署

- 保留 `/opt/starfall/server`、`/opt/starfall/dist` 目录 inode。
- 复制 `app/server/.` 与 `app/dist/.`。
- 重启 `starfall-api` / `starfall-web`。
- 无数据库迁移、无 schema 变更。

## 4. 生产 smoke

| 检查 | 结果 |
|---|---|
| server version | 1.2.0 |
| 公网 health | 200 |
| 旧 `GET /api/leaderboard` | 410 `LEADERBOARD_RETIRED` |
| 匿名新榜 | 200，S1 / target 1200 / me=null |
| 公网 build | 200，星桥修复 |
| `/art/items/star-bridge-echo.webp` | 200，28,660 bytes |
| `/art/items/star-sea-stamp.webp` | 200，31,974 bytes |
| 静态入口 | `assets/index-CR9FGMR5.js` |
| 浏览器背包 | 新「背包」tab；两张 S1 收藏品卡片；生产账号未拥有，灰显；材料/凭证为 0 |
| 容器状态 | `starfall-api` / `starfall-web` Up |
| 旧数据 | 未 cleanup |

## 5. 素材

- 使用本机 ComfyUI + `Illustrious-XL-v2.0.safetensors`，512×512，28 steps，CFG 5，DPM++ 2M Karras，`--cpu-vae`。
- 两件各生成 2 张候选，人工选用：
  - 星桥残响：玻璃瓶 + 蓝白星光。
  - 星海邮戳：旧纸张 + 星海帆船图案。
- 转为 512×512 WebP（quality 86），人工检查无文字/人物/明显崩坏。

## 6. 未验证

- 生产真实星海委托结束后的关闭状态（当前日期未到 2027-01-18；规则单测已覆盖）。
- 生产账号真实获得收藏品后的彩色背包展示（本地 QA 已覆盖）。
- 生产 375px 背包（本地 375px 已覆盖）。
- 生产真实 `paidExpedition.start/claim/exchange` 完整链路。
- 第二设备/真实 iPhone/Safari。

## 7. 回滚

- 前端：恢复 `/opt/starfall/archive/v-pre-v1.2.0/dist` 内容；保留新 server。
- 服务端：恢复 `safe-server`；旧榜保持 410。
- 不覆盖部署后新增的 SQLite 数据。
- 发布包和 tag 保留。
