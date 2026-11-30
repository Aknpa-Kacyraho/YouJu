# Rematch +《共谋》最终验收（T-062～T-066）

> 日期：2026-11-27
> 结论：**Rematch 平台/UI/真实 4 人连续开局通过；《共谋》规则与模拟通过技术性验证，正式实现待 2p 真人 playtest。**
> 边界：无 schema migration；未注册正式游戏；未改个人站/共享 UI/API 规则以外的认证语义；未部署、未连 VPS、未 commit/push；play 仍 404。

## 1. 状态

| 任务 | 状态 | 结果 |
|---|---|---|
| T-062 Rematch API/事务/并发/权限 | `DONE` | 9/9 定向 + 回归 18/18 + 2/2；真实连续开局 |
| T-063 Rematch UI | `DONE` | 房主按钮、非房主等待、409/网络错误、结算页入口 |
| T-064 《共谋》规则/模拟/原型 | `DONE` | `docs/rules/coop.md` + 1000 seeds 模拟；正式实现未开始 |
| T-065 P2 ADR | `DONE` | 第 9 节 rematch 契约 |
| T-066 集成验收 | `DONE` | 4 人完整局 → rematch → 新局 → 旧局可查 |

## 2. Rematch 验收

### 平台
- 新增 `src/platform/engine/room-game.ts` 共用开局事务、`rematch.ts`、`POST /api/rooms/[code]/rematch`。
- 房主 only；FINISHED + 旧局 FINISHED + 人数满足；复用 gameType/config、当前成员/座位；新 seed；Room 条件更新回 IN_GAME。
- 旧 Game 保留；无 schema；并发/双击 409；失败回滚；SSE `room.updated` 带新 gameId。
- 测试：9/9 定向；`engine`/`game-api`/P4-2 权限矩阵/P4-3 rooms 回归 18/18；demo-quick 2/2。

### 真实 4 人连续开局
房间 `CHN3K2KF`，4 人完整 3 轮：

- 旧局：`cmwyzx4n900059wsdl0yc24wh`（FINISHED）
- 房主 rematch → 新局：`cmwyzyok7000m9wsd9jr9ysdt`（ACTIVE）
- 新局第 1/3 轮、原 4 名玩家/座位、3 张手牌；Room IN_GAME；375/1440 无溢出。
- 成员 API：Room IN_GAME、gameId 新局、4 人；新局 selfSeat=1；旧局仍可 GET，FINISHED、selfSeat=1。
- 旧局页仍可查看，顶部“← 返回大厅”（`roomCode=null`），不再误导为“返回房间”。
- 截图：`t-062-rematch-room-375.png`、`t-062-rematch-new-game-375.png`、`t-062-rematch-new-game-1440.png`、`t-062-rematch-old-game-375.png`。

### 已知边界
- 旧局失去 Room 反向关系，`roomCode=null`；旧局 URL 可访问，但不保留房间内历史入口；基础方案无 schema。
- P4-2 有限例外：新路由沿用 requireUser/房主/同源/限流，9 项测试覆盖 401/403/跨源；未重跑完整 P4-2 矩阵。
- 旧局页“返回大厅”是明确取舍，不是死链。

## 3. 《共谋》规则/模拟

- 规则：`docs/rules/coop.md`（MVP 候选，未注册）。
- 模拟：`scripts/coop-sim.mjs`，1000 seeds，2p/3p/4p，四种 bot。
- 报告：`docs/verification/coop-simulation.md`。

### 关键数据
| 模式 | coop-reveal 胜率 | conservative | 单人独解 | 唯一布局 |
|---|---:|---:|---:|---:|
| 2p | 70.1% | 19.5% | 0% | 1000/1000 |
| 3p | 100% | 51.1% | 0% | 1000/1000 |
| 4p | 100% | 49.5% | 0% | 1000/1000 |

- 合作价值配对差约 **+50pp**；2p 有 550 局“只有合作赢、保守输”，仅 48 局反过来。
- **免费结构化公开** ≈ 全公开（70.1% vs 69.7%）；共享线索耗 1 行动，2p 掉到 30.7% → **MVP 不应收行动税**。
- 压力失败 0%：故障是维修税，不是主要失败条件；无故障 2p free 100% → 故障才是主要难度。
- 4p 3 模块/4 人时有人平均 0 次安装（支持位）；3–4p 对完美协作 100%，天花板明显；若要紧张感，需 4–5 目标/额外行动税，未验证。
- 重玩：1000/1000 唯一公开布局/完整谜题/线索组合；最常见解 0.7–0.8%。

### 结论
- 非对称信息成立：单人独解 0%，信息重叠低；合作价值约 50pp；重玩内容不重复。
- 但这是**启发式 bot 模拟，不是真人 playtest**；3–4p 偏容易，4p 有支持位问题。
- 建议：**2p 先做 3–5 场真人 playtest**；MVP 采用免费结构化公开；4p 暂定位为社交/协作模式，或另做 4–5 目标/额外行动税设计。真人验证通过后再进入正式 `GameDefinition`/UI/registry。

## 4. 验证

- 全量 `npm run verify`：**52 文件 / 282 项**，退出码 0（含 build/standalone）。
- `node scripts/coop-sim.mjs --self-test` 通过；`--seeds=1000 --modes=2,3,4` 复跑通过。
- 临时库、端口 3124、临时脚本均已清理；无探针/临时游戏注册。

## 5. 文档同步

- `docs/decisions/p2-room-game-lifecycle.md` 第 9 节。
- `ARCHITECTURE.md` 5.9/5.10：rematch 生命周期与 API。
- `AGENTS.md` 房间红线：FINISHED 默认只读，房主可 rematch。
- `docs/decisions/a-rematch-and-quick-start.md`、`docs/decisions/new-game-concepts.md`。

## 6. 待决策

1. 是否进入《共谋》2p 本地可玩原型/真人 playtest（推荐先做，不直接正式实现）。
2. 4p 定位：接受“支持位/社交协作”，还是改 4 模块/4–5 目标（需重新模拟）。
3. P4-2 是否因 rematch 新路由做一次完整矩阵重新验收（当前仅 9 项定向 + 既有矩阵回归）。
4. P4-1 仍是开放朋友测试硬前置，未启动。

## 7. 结论

Rematch 已真正可用：4 人完整局后房主一键开新局，成员/座位复用，旧局仍可查看。  
《共谋》用 1000 seeds 证明了非对称信息、合作价值和重玩内容；但真人 playtest 未执行，正式实现应等 2p 验证后再开工。
