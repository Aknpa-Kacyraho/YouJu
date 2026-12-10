# 快速游戏体验收尾记录（2026-12-10）

## 范围

用户反馈四款快速游戏“都不好玩、纯文字无趣、逆页玩法一般”。本轮不扩新游戏、不改核心规则、不做长期游戏，只补“玩家为什么看不懂、为什么没有参与感、一局结束后没有获得感”。

- 逆页酒馆：第二章整体重写 + 少数派回声；第三至第六章做局部连贯性补丁（未整体重写）。
- 同步：增加上一轮结构化可读的结算摘要；不修改规则或 stateVersion。
- 落槌：增加每轮竞价复盘卡；用现有 `lastResult + log`，不修改 stateVersion。
- 暗牌竞速：先明确标注“Demo · 规则实验”；随后按用户决定直接归档，不再从 `/api/games` 暴露。

## 具体改动

### 同步

文件：`src/games/sync/ui/SyncBoard.tsx`

- 增加“第 N 轮结算”卡片：从现有 `view.log` 提取上一轮事件，按碰撞 / 干扰 / 收集 / 其他着色。
- 地图说明补上结算顺序：移动 → 碰撞 → 护盾 → 干扰 → 收集。
- 不新增结构化 `lastRound`、不改状态、不改投影；日志仍是唯一权威结算结果。

限制：目前只能展示日志中已有的事件，不能回放每名玩家的完整行动序列；要做完整回放需要后续状态级改动。

### 落槌

文件：`src/games/auction/ui/AuctionBoard.tsx`

- 新增“上一轮竞价复盘”卡：
  - 你的出价（从现有日志中提取）
  - 成交价 / 流拍
  - 实际价值
  - 本轮盈亏（仅得标时计算）
  - 一句话解释：得标、未得标或流拍
  - 完整出价记录
- 使用现有 `lastResult + log`，不新增字段、不改 stateVersion、不泄露他人私有情报。
- 去掉了原来只有一行的“上一轮：实际价值/得标”摘要，避免信息重复。

限制：自己的出价依赖日志文本格式；如果未来修改日志格式，需要同步改 UI 提取逻辑。更稳的方案是后续加入结构化 `lastBid` 字段，但本轮不做迁移。

### 暗牌竞速

文件：`src/components/rooms/RoomLobby.tsx`、`src/games/demo-quick/ui/DemoQuickBoard.tsx`

- 房间游戏选择显示“（Demo）”。
- 选中时明确说明“这是引擎验证 Demo，不是完整策略游戏”。
- 游戏页标题改为“DEMO · 规则实验 · QUICK GAME”；随后给定义加 `archived` 标签，`/api/games` 不再返回，房间创建页不可再选。

不做牌型、技能、特殊规则扩展；它的定位是引擎验证和流程样例，已归档保留。

## 验证

```text
npm.cmd run verify
lint      0 errors / 9 个既有 warnings
typecheck passed
test      89 files / 516 tests passed
build     passed（5 个既有 media tracing warnings）
```

额外检查：

- `tests/unit/sync.test.ts`、`tests/unit/auction.test.ts`：规则结算未变。
- `tests/integration/reverse-tavern.test.ts`、`tests/unit/reverse-tavern.test.ts`：章节/选项 ID 兼容。
- UI 改动均为展示层，没有改数据库 schema、API 合同或排行榜路径。

## 未做

- 没有把第四至第六章整体重写到第二章标准；本轮只做局部语气/场景补丁，避免半成品混入。完整六章重写应作为下一个内容版本。
- 没有为同步增加完整行动回放；完整回放需要结构化 lastRound，成本高于本轮收益。
- 没有为落槌增加历史统计或多轮趋势；当前玩家规模不足。
- 没有部署生产，生产仍是 `youju:0.8.1`。
- 没有真实玩家试玩验收；上线前应至少让一名非开发者独立完成每款游戏，并说清自己做了什么、结果如何。
