# 对局生命周期与 2 人落槌：验证记录

- 日期：2026-12-06
- 版本：`youju:0.1.40`
- 相关：`docs/decisions/game-lifecycle.md`、`tests/integration/game-lifecycle.test.ts`

## 改动

- 对局中增加“认输/放弃”：2p 竞技判对手获胜；合作局与多人局取消。
- `endGame()` 同一事务结束 Game 与 Room；结束原因写 `outcome.endReason` / `outcome.result`。
- instrumentation 启动清理循环：全员离线 5 分钟、单玩家离线 5 分钟、60 分钟无行动；启动宽限 2 分钟。
- `/api/games` 过滤 `archived`；《共谋》《猫鼠》归档。
- 《落槌》支持 2 人开局；游戏页增加认输/放弃按钮。
- 《落槌》加入 60 秒、四步、可跳过的首次对局引导；不改规则/状态。
- 网站项目页、Changelog、首页快速游戏文案同步。

## 本地验证

```text
npm.cmd run typecheck   # 通过
npm.cmd run lint        # 0 errors（4 个既有 docs/reviews 警告）
npm.cmd run test        # 71 files / 395 tests passed
npm.cmd run build       # 通过，standalone 已生成
```

专项测试 `tests/integration/game-lifecycle.test.ts`：

- 2p 竞技认输：Game FINISHED，对手 WIN，Room FINISHED；
- 2p 合作放弃：CANCELLED，Room CLOSED；
- 全员断线结束幂等；
- 自动清理：无 SSE 连接时，第一次扫描记录空场，5 分钟后取消并关闭房间；
- 归档游戏不出现在 `/api/games`；
- 2p《落槌》可开局并完成一轮暗标。

本地 standalone 冒烟：

```text
PORT=3100 node scripts/start-standalone.mjs
GET /api/health -> 200
日志 -> game_lifecycle_started
```

## 生产验证

2026-12-06 部署 `youju:0.1.40`（无数据库迁移）：

```text
IMAGE=youju:0.1.37
HEALTH=healthy
PLAY=200
ROOT=200
HEALTH_PUBLIC=404
FORFEIT_ROUTE=401   # 路由存在，未登录被拒绝
```

- play 首页已显示“2～6 人”“落槌”“同步”新文案；
- 容器日志出现 `game_lifecycle_started`；
- 内部 health 触发清理扫描已确认：`game_lifecycle_scan count=6`；
- 生产历史挂起的 6 个 ACTIVE 对局已被清理：`Game ACTIVE 6 -> 0`、`Room IN_GAME 6 -> 0`，日志 6 条 `game_lifecycle_ended / ALL_DISCONNECTED`；
- 生产 bundle 已包含《落槌》“60 秒上手”四步引导；
- 回滚镜像 `youju:0.1.39` 保留。

## 未验证

- 真实浏览器双人《落槌》体验与复玩意愿；
- 真实网络下的离线检测（SSE 断开、后台标签、进程重启恢复）；
- 3–6 人局玩家中途退出的继续/取消策略（当前统一取消）。
- 生产 `GET /api/games` 的归档过滤仅由集成测试覆盖，未用生产账号制造房间做烟测。
