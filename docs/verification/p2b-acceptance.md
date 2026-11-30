# P2-B 示例快速游戏验收报告

> 日期：2026-11-24
> 范围：`demo-quick` 暗牌竞速、对局 UI、房间开局入口、测试与独立 HTTP 验收
> 状态：**P2-B 通过审查（2026-11-24）**；进入 P3 设计阶段，未实现 P3 代码，未 push。

---

## 1. 结论

P2-B 用一个原创的 4～6 人快速游戏「暗牌竞速」验证了引擎和对局 UI：

- 至少 4 人；当前支持 4～6 人。
- 每名玩家有私有手牌；未揭晓暗牌只对出牌者可见。
- 公开信息包括轮次、当前出牌者、已出牌座位、胜局、已揭晓轮次和公开日志。
- 所有出牌由服务端校验；客户端不能决定胜负或修改状态。
- Action 幂等、revision 乐观并发、非法操作拒绝、SSE、刷新恢复均已验证。
- 正常结束后 Game 与 Room 进入 `FINISHED`，房主可关闭为 `CLOSED`。
- 未改变 P1 房间行为和 P2-A 引擎契约。

---

## 2. 游戏规则摘要

完整规则：`docs/rules/demo-quick.md`

- 游戏 ID：`demo-quick`
- 名称：暗牌竞速
- 人数：4～6 人
- 轮次：3 轮
- 每人初始 3 张私有暗牌，牌堆为 `1 .. 人数×3` 的唯一整数。
- 每轮按 `seat ASC` 依次出牌；所有玩家出完后统一揭晓。
- 每轮最高牌赢得 1 个胜局；牌值全局唯一，不会同值并列。
- 3 轮后胜局最多者获胜，允许并列。
- Action：`type="play"`，`payload={ card }`。
- 非法操作：错误回合、非法牌、未知行动、结束后行动全部拒绝。

---

## 3. 新增/修改内容

### 3.1 游戏模块

| 文件 | 作用 |
| --- | --- |
| `src/games/demo-quick/rules/state.ts` | 状态类型、洗牌发牌、出牌/揭晓/胜负、Zod 解析、运行状态 |
| `src/games/demo-quick/projection.ts` | 按 viewer 投影；隐藏他人手牌和未揭晓暗牌 |
| `src/games/demo-quick/definition.ts` | `defineGame` 注册定义、meta、配置 schema |
| `src/games/demo-quick/ui/DemoQuickBoard.tsx` | 对局页 UI：手牌、出牌状态、揭晓历史、胜局、规则、公开日志 |
| `src/games/registry.ts` | 注册 `demo-quick` |

### 3.2 平台 / UI

| 文件 | 作用 |
| --- | --- |
| `src/app/api/games/route.ts` | `GET /api/games` 可用快速游戏元数据列表 |
| `src/app/games/[gameId]/page.tsx` | 对局页 Server Component，只传 gameId |
| `src/platform/engine/types.ts` | 视图响应增加 `gameName`、`roomCode` |
| `src/platform/engine/game-view.ts` | 查询房间 code 并返回对局名称 |
| `src/components/rooms/RoomLobby.tsx` | 房主开始游戏、进入对局、查看结果入口 |

### 3.3 测试与脚本

- `tests/unit/demo-quick.test.ts`
- `tests/integration/demo-quick-engine.test.ts`
- `tests/integration/game-api.test.ts`（新增游戏列表断言）
- `scripts/p2b-acceptance.mjs`
- `scripts/p2b-ui-bot.mjs`（UI 验收时的三名机器人玩家）

---

## 4. 数据库迁移

**无新增迁移。**

P2-B 复用 P2-A 的迁移：

```text
20261123131755_p2a_engine
```

`Game`、`GamePlayer`、`GameAction`、`Room.gameId/gameType`、`RoomStatus` 均未修改。

---

## 5. 测试结果

### 5.1 Vitest

```text
Test Files  17 passed (17)
Tests       74 passed (74)
```

P2-B 新增覆盖：

- 4 人和 6 人发牌；每人 3 张；牌堆不重复。
- 相同 seed 的洗牌和完整重放一致（`6 个单元测试`）。
- 错误回合、未知行动、非法牌、结束后行动拒绝。
- 每轮最高牌获胜、胜局累加、3 轮结束、outcome。
- 投影不包含完整 state、`hands`、`pending`；他人手牌与未揭晓暗牌不可见。
- 平台集成：开局、Action 幂等、并发 revision、Game/Room FINISHED、结束后只读（`2 个 demo 集成测试`）；游戏列表 API 路由测试（1 个）。
- 游戏列表包含 `demo-quick`，不暴露 `internal` 测试桩。

### 5.2 独立 HTTP 验收

脚本：`scripts/p2b-acceptance.mjs`

环境：

```text
独立数据库 data/acceptance-p2b.db
APP_URL=http://localhost:3100
ENABLE_ENGINE_FIXTURE=false
next start -p 3100
4 名玩家：房主 + 2 名游客 + 管理员
```

结果：

```text
[p2b-acceptance] 73/73 checks passed
```

关键覆盖：

- 游戏列表、4～6 人范围。
- 非房主开局拒绝；房主开局；重复开局幂等。
- 4 名玩家各自获得 3 张私有手牌；牌堆不重复。
- 投影不含完整 state / `hands` / `pending`。
- **两名不同玩家的隐藏信息隔离**：
  - 房主打出暗牌后，只有房主视图包含 `yourPendingCard`；
  - 另一玩家视图只看到 `playedSeats=[0]`，看不到牌值；
  - 未揭晓阶段其他玩家视图中没有牌值字段。
- 错误回合、非法牌拒绝。
- Action 幂等；同一 actionId 被其他玩家复用返回 409。
- 同一玩家并发两个 Action：一个成功、一个 422；revision 只增加一次。
- SSE `ready` 与 `game.updated`。
- 对局中房间聊天仍可用。
- 12 次合法出牌后 Game/Room 进入 FINISHED。
- 结束后 Action 409、聊天 409、非房主关闭 403。
- 刷新后 revision/结果一致；结束后 Game 视图仍可读。
- 房主关闭 FINISHED 房间后 Room 进入 CLOSED。

### 5.3 显式规则验证

- 非法操作全部由服务端返回 `INVALID_ACTION`（HTTP 422），`details.ruleCode` 保留规则错误码。
- 客户端不提交可信 seat/userId；`actorId` 由 Session 与 `GamePlayer` 推导。
- 并发 Action 由 revision 条件更新保护；失败请求不会写入 `GameAction`。
- 重复 actionId 返回同一 revision，不重复推进状态。

---

## 6. UI 验收

浏览器实测：

- 桌面视口：`1280 × 900`
- 窄屏视口：`375 × 812`（mobile/touch 模拟）

验收流程：

1. 管理员登录。
2. 创建 4 人房；三名游客加入。
3. 房主在房间侧栏看到「开始《暗牌竞速》」，人数未满足时按钮禁用。
4. 点击开始后进入 `/games/:gameId`。
5. 页面显示自己的 3 张私有手牌，其他玩家只显示「等待/出牌中」与胜局。
6. 出牌后 SSE 自动更新；其他三名玩家依次出牌并揭晓第一轮。
7. 刷新页面恢复到第 2 轮，手牌只剩 2 张，已揭晓轮次仍存在。
8. 第 2、3 轮继续出牌；结束后显示胜者、三局揭晓与比分。
9. 返回房间显示「对局已结束」，聊天禁用，房主可关闭房间。
10. 关闭后显示「已关闭」，只读历史。

布局检查：

```text
desktop: innerWidth=1280, document.scrollWidth=1265, overflowX=false
narrow:  innerWidth=375,  document.scrollWidth=375,  overflowX=false
```

窄屏为单列布局；手牌按钮、刷新、返回房间等触控目标均 ≥ 44px。截图检查未发现横向溢出或遮挡。

> 自动化浏览器存在扩展浮层（左下角粉色图标），不影响页面布局；真实设备建议负责人复核 375px 手机视口。

---

## 7. `npm run verify`

```text
npm run lint      通过
npm run typecheck 通过
npm run test      74/74 通过
npm run build     通过
```

构建新增路由：

```text
GET  /api/games
GET  /api/games/:gameId
POST /api/games/:gameId/actions
GET  /api/games/:gameId/stream
GET  /games/:gameId
POST /api/rooms/:code/start
```

---

## 8. 已知问题与技术债

1. `demo-quick` 固定 3 轮、无配置项；它只是引擎验证游戏，不是正式产品玩法。
2. 对局 UI 只覆盖当前游戏；没有通用游戏 UI 框架，也没有观战、匹配、排行榜。
3. `GameAction.events` 仍未持久化；SSE 只发 revision 信号。
4. `onDeadline` 契约存在，但未实现定时调度器；快速游戏无截止时间。
5. 未实现放弃对局、管理员强制终止、异常结束、同房间重开。
6. 未实现游戏内聊天；房间聊天与游戏聊天保持独立。
7. SSE、限流器、Hub 仍为进程内单实例状态。
8. 游戏列表接口没有分页/搜索；当前只有少量游戏。
9. 自动化 UI 验收依赖本机浏览器与三名 HTTP 机器人玩家；未加入 CI E2E。
10. 未实现观战者投影；非玩家访问对局页返回 403。
11. 房间人数上限仍由 P1 建房表单决定（默认 8）；如果房间超过 `demo-quick` 的 6 人上限，房主无法开始，需要新建房间。
12. 桌面截图宽度为 1265（滚动条占用），不是 1280 的完整 CSS 内容宽度；无横向溢出。
13. 未提交/未 push；等待负责人审查后再决定里程碑 commit。

---

## 9. Git

未新增 commit，未 push。当前历史：

```text
52c9760 feat: complete P1 platform milestone
5b504ca feat(p2a): add game contract and registry
```

P2-B 改动仍在工作区。

---

## 10. 审查结论

2026-11-24 审查通过：

- 「暗牌竞速」规则、私有/公开信息划分通过；规则文档补充平局说明。
- 对局 UI、房间开局入口通过。
- 引擎验证目标达成。
- 自动化 UI E2E 作为 P3 工程任务，不阻塞 P3 设计。
- 批准进入 P3 设计阶段；暂不直接开始长期游戏引擎实现。
- P2-B commit 待负责人决定；不 push。
