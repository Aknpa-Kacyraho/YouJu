# P2-A 房间 → 游戏生命周期提案

> 状态：**待项目负责人确认**
> 日期：2026-11-23
> 关联：`ARCHITECTURE.md` §5、`PROJECT_PLAN.md` P2

## 背景

P1 房间状态严格为 `LOBBY → CLOSED`。P2-A 要求“从 Lobby 创建游戏实例”，因此必须决定房间在游戏开始后的状态。此变更涉及房间状态机，不能由实现方擅自决定。

## 选项

### 方案 A（推荐）：显式增加 `IN_GAME` / `FINISHED`

```
LOBBY ──start──► IN_GAME ──game finished──► FINISHED
   │                │                         │
   └────close──────► CLOSED ◄────close────────┘
```

- `Room.status`：`LOBBY | IN_GAME | FINISHED | CLOSED`。
- `Room.gameId`：可空、唯一；开局时写入。
- 开始条件：
  - 仅房主可开始；
  - 房间为 `LOBBY`；
  - 玩家数满足游戏 `meta.players.min/max`；
  - 创建 `Game` 与设置房间状态在同一个数据库事务内；
  - 事务提交后才广播 SSE。
- `IN_GAME` 期间：
  - 禁止加入/离开；
  - 禁止再次开始；
  - 房间聊天是否继续待确认（建议继续，作为 Lobby/赛后交流；游戏内聊天后续单独设计）；
  - 房主不能直接 `close`，避免中途丢弃对局；需要单独的“放弃对局”流程（P2-A 不做）。
- 游戏结束：
  - 引擎把 `Game.status` 设为 `FINISHED`；
  - 同一事务把房间设为 `FINISHED`；
  - 房间只读，成员可查看结果；
  - 房主可以 `close`。
- `CLOSED` 可从 `LOBBY` 或 `FINISHED` 进入；不删除成员/消息。
- 现有 P1 数据：所有房间都是 `LOBBY/CLOSED`，迁移可直接加新枚举值，无需回填。

### 方案 B：保留 `LOBBY/CLOSED`，只用 `Room.gameId` 阻止加入

- 状态语义不清晰：房间明明已经开局，仍显示“LOBBY”。
- 容易在权限/SQL 条件中漏判。
- **不推荐。**

### 方案 C：引入独立 `GameLobby` 表

- 房间与游戏前厅完全分离。
- 对当前规模过度设计，且会重复成员/聊天基础设施。
- **不推荐。**

## 推荐方案 A 的具体接口（待确认）

```text
POST /api/rooms/:code/start   (房主；LOBBY → IN_GAME)
GET  /api/games/:gameId/view  (对局玩家；投影视图)
POST /api/games/:gameId/actions (对局玩家；快速动作)
GET  /api/games/:gameId/stream  (对局玩家；版本通知)
```

- 开局请求不信任客户端传入的玩家列表/身份；从 `RoomMember` 读取并固定座位。
- 游戏配置由服务端校验 `configSchema`；客户端只提供房间配置。
- 初始随机种子由平台加密随机生成并持久化。
- 对局创建失败时房间保持 `LOBBY`，事务回滚。

## 需要负责人确认

1. 是否同意增加 `IN_GAME` / `FINISHED`（方案 A）？
2. `IN_GAME` 期间房间聊天保留还是冻结？（建议保留成员只读/可聊，需明确）
3. 对局结束后房间进入 `FINISHED` 只读，再由房主关闭；还是直接回 `LOBBY` 支持再来一局？（建议只读 + 关闭，重开新房间）
4. 是否需要 P2-A 就实现“放弃对局/管理员终止”？还是留到 P2-B/后续？

## 当前 P2-A 进展

- 已完成纯契约层（不涉及数据库/房间状态）：
  - `src/games/contract.ts`
  - `src/games/shared/rng.ts`
  - `src/games/registry.ts`
  - 契约/注册表/RNG 单测。
- 未修改 `Room.status`、数据库 schema 或房间 API。
- 等待本提案确认后再实现持久化引擎与房间开局。

## 测试基线

```text
Vitest 52/52（含新增契约/RNG 测试）
```
