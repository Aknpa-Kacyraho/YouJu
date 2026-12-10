# 《四子棋》与总排行榜验证

- 日期：2026-12-09
- 性质：新增快速游戏 + 全站总排行榜；未改数据库结构，无迁移
- 规则：`docs/rules/connect-four.md`
- 实现：`src/games/connect-four/**`、`src/platform/engine/leaderboard.ts`
- 页面：`/games/[gameId]`、`/leaderboard`、`/api/leaderboard`

## 本次改了什么

- 新增 2 人经典四子棋 `connect-four`：7×6 棋盘、顺序落子、横/竖/斜四连获胜、满盘平局。
- 注册到快速游戏注册表与 `src/games/ui.tsx`；房间选择器自动出现《四子棋》。
- 首手由创建 seed 决定，不固定房主先手。
- 新增全站总排行榜：从已结束对局实时聚合，不新增统计表。
  - 只统计注册玩家；游客对局不计入。
  - 排除机器人、练习局、取消局。
  - 积分：胜 3、平 1、负 0；同分按胜场、胜率、场次排序。
  - 计入带 `ranked` 标签的快速游戏：《四子棋》《落槌》《同步》。
- 房间入口与“我的对局”加入总排行榜链接；首页快速游戏文案加入《四子棋》。

## 验证

```text
npm.cmd run verify
lint      0 errors / 9 既有 warnings
typecheck passed
test      79 files / 447 tests passed
build     passed（5 个既有 media tracing warnings）
```

定向覆盖：

- 四子棋规则：初始化、轮流、非法列、满列、横/竖/斜胜、平局、投影、100 局固定 seed 模拟。
- 引擎接线：房间创建、加入、开局、落子、轮次切换。
- 排行榜：注册玩家计分、游客排除、匿名-only 局排除、练习局排除、取消局排除、平局计分、未排名游戏排除、旧 `outcome` 无 `result` 但带 winners 的兼容、排序。

真实浏览器烟测：

- 桌面 1912×944：房间创建、加入、选择《四子棋》、开局、红方落子、黄方 API 落子、红方四连获胜。
- 375×812：棋盘、列按钮、结果页、排行榜均无横向溢出（`scrollWidth=375`）。
- 截图：`.playwright-mcp/connect-four-game-mobile.png`、`connect-four-leaderboard-desktop.png`、`connect-four-leaderboard-mobile.png`。
- 排行榜空态与有数据态均检查；烟测用的注册用户/对局已从开发库清理。

## 未验证 / 阻塞

- **生产部署**：本次未构建/推送镜像、未部署；生产仍是 `youju:0.8.1`。
- **生产真实注册玩家 2 人对局**：未在生产创建真实对局。
- **真实 iPhone/Safari**：只在本机 Chromium 375px 检查。
- **排行榜规模**：当前为每次读取实时聚合；几十到几百局可用，几千局以上需要压测或物化统计。
- **机器人/练习局**：只识别 `bot-auction`；未来新增机器人需同步排行榜排除规则。

## 风险 / 注意

- 无 Prisma schema 变更、无迁移；回滚只需回退代码。
- 给 `auction`、`sync` 增加了 `ranked` 标签；它们的历史已结束对局会在部署后进入总榜。
- 排行榜只读已结束对局，不修改各游戏原有结束路径，避免影响冻结的 P4 生命周期逻辑。
