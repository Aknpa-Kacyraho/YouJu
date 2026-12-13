# 游局 v0.9.21 生产部署记录（2026-12-13）

> 发布：`youju-0.9.21`，tag `youju-0.9.21`
> 范围：引擎正确性修复（同时行动重放/提交恢复、迁移版本兜底、outcome 归一化）
> 数据库：无 schema 变更、无迁移

## 1. 改动

- 同时行动跨轮 actionId 重放按幂等处理，P2002 恢复当前轮状态，避免永久卡局。
- 结算失败时清空本轮提交并通知客户端，未实现 `validateAction` 的游戏也可重新提交。
- auction/reverse-tavern/cat-mouse 增加提交前单行动校验。
- 幂等响应返回当前 revision；`pending` 只按真人座位统计。
- `parseGameState` 在状态缺少内部 version 时回退 `Game.schemaVersion`，行动写回同步 `schemaVersion`。
- 平台写入自然结束时补齐 `endReason=NORMAL`/`result=COMPLETED`。
- 回归测试：96 个测试文件、575 个测试。

## 2. 部署前

- 生产原镜像 `youju:0.9.20`（app），回滚镜像保留。
- 本批无 Prisma migration。
- 部署包：`youju-0.9.21.tar`（513 MB，linux/amd64）。

## 3. 部署

1. `docker load -i /tmp/youju-0.9.21.tar`
2. 备份 `/opt/youju/.env`，更新 `YOUJU_IMAGE=youju:0.9.21`
3. `docker compose stop app && docker compose up -d app`
4. 等待健康检查，验证 `/api/health`、首页、登录页。

## 4. 验证

- `youju-app-1` Up healthy，镜像 `youju:0.9.21`，启动日志 `Ready` + `game_lifecycle_started`。
- 公网 `https://play.kacyraho.site/` 200；`/api/games` 未登录 401（符合权限）。
- 个人站 `https://kacyraho.site/` 200；`/games` 200。
- 公网 `/api/health` 404 是既有设计（星渡 `/api/health` 200 正常）。
- 未执行：真实登录后的开局/行动 smoke（避免干扰生产对局）。

## 5. 回滚

- 恢复 `.env` 中的 `YOUJU_IMAGE=youju:0.9.20`，`docker compose up -d app`。
- 本次无迁移，不需要恢复数据库。
