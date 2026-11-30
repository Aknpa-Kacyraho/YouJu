# T-083 我的对局（玩家历史）

- 日期：2026-11-28
- 类型：平台查询 + 本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。新增 `/me` 玩家历史页与 `listUserGames` 查询；只展示本人参与的对局与公开结果，分页稳定，不读取完整状态/seed。
- 关联：PROJECT_PLAN“注册玩家：历史对局”；T-072/T-073 2P《共谋》

## 1. 查询层

`src/platform/engine/user-games.ts`：

- `listUserGames(userId, { cursor, limit })`：按 `GamePlayer.userId` 限定本人参与的对局。
- 排序 `createdAt DESC, id DESC`；复合 cursor 保证相同时间分页不重复/遗漏。
- 仅 select：`id/gameType/mode/status/createdAt/finishedAt/outcome/room.code/本人 seat+displayName/玩家数`。
- `outcome` 只提取 `winnerSeats` 与 `reason`，换算为 `WIN/LOSS/null`；不返回完整 state、seed、config、动作、聊天或他人私有信息。
- 游戏名从注册表读取（当前 `coop-station` → “共谋”）。

## 2. 页面

`/me`：

- 未登录跳 `/enter`。
- 标题“我的对局”；说明只显示公开结果。
- 卡片：游戏名、快速/长期、人数、座位、时间、胜利/失败/进行中/已结束、结算原因。
- “查看对局”直达 `/games/{id}`；有房间码时提供房间入口。
- “更早的对局”使用 cursor 分页；非法 cursor 重定向回 `/me`。
- 空态引导去 `/rooms`。
- `/rooms` 顶部新增“我的对局”入口。

文件：

- `src/platform/engine/user-games.ts`
- `src/app/me/page.tsx`
- `src/app/rooms/page.tsx`（入口）

## 3. 自动化测试

新增 `tests/integration/user-games.test.ts`（2 项）：

1. 三个本人对局（进行中/胜利/失败）+ 一个他人对局：
   - limit=2 第一页返回进行中与胜利，nextCursor 存在；第二页返回失败；
   - 胜负与结算原因正确；游戏名为“共谋”；人数正确；
   - 序列化结果不含 seed、`state`；
   - 他人列表只包含其参与的对局（含与本人共同参与的三局）。
2. 非法 cursor 返回 `VALIDATION_FAILED` 400。

## 4. 浏览器验收（375×812）

| 检查 | 结果 |
|---|---|
| `/rooms` → “我的对局” | 进入 `/me` |
| 卡片数量 | 3（进行中 / 胜利 / 失败） |
| 状态文案 | 进行中、胜利、失败全部出现 |
| 私有数据泄漏 | 页面文本不含测试 state 标记、不含 seed |
| 375px | `scrollWidth 360 / innerWidth 375`；无 <44px 按钮 |

截图：`docs/verification/t-083-my-games-375.png`

## 5. 验证与边界

- 聚焦测试：`user-games.test.ts` **2/2**。
- 全量：`npm.cmd run verify` **退出码 0，59 文件 / 325 项**。
- 独立 `data/e2e-history.db`；结束后删除数据库、seed 脚本与 dev 进程。
- 无新迁移、无生产变更、无 commit/push；`play` 仍 404。

## 6. 残留

- 历史页没有筛选（游戏类型/胜负/时间范围）与总数统计；当前数据量小，先保持简单。
- 游客也能看到自己的历史（只要还在同一 Session）；注册玩家的跨设备历史仍受 Session 限制。
- 已结束对局仍可打开 `/games/{id}` 查看结算；若旧局数据被清理，链接会返回不可用页。
