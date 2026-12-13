# rules 长期记忆

> 只写长期有效的事实、决策、坑；过程流水写 `STATUS.md`。
> 最后更新：2026-11-28（T-072 2p《共谋》Web 领域层落地；初始化来源：`AGENTS.md`、`docs/decisions/p3-*`）；最后复核：2026-12-02（迁移，内容未重写）

## 契约

- 每个游戏实现 `GameDefinition`，经 `defineGame` 导出 `AnyGameDefinition`。
- `meta.modes` 必须与 `act` / `settle` 的实际能力一致。
- `act` / `settle` 是纯函数：无 IO、网络、DB、时间/随机副作用；非法操作返回 `{ ok: false, error }`，不抛异常。
- 状态与随机：`state` / `view` / `event` 必须 JSON 可序列化（string/number/boolean/null/array/plain object）；禁止 Date、Map、Set、BigInt、类实例、函数、undefined。
- 游戏内禁止 `Math.random()`、`Date.now()`、`new Date()`；用注入的 seed / now。
- 状态结构变更提升 `stateVersion`，提供 `migrateState` + 测试。
- 每个 viewer 只通过 `project(state, viewer)` 获取视图；完整 `Game.state` 永不进 API、SSE、RSC props、HTML、日志、错误详情。

## 现有代码

- `src/games/shared/rng.ts`、`src/games/shared/json.ts`：共享随机与 JSON 工具。
- `src/games/demo-quick/definition.ts`、`projection.ts`：快速示例游戏。
- `src/games/coop-station/**`：首个正式 2p 快速合作游戏（2026-11-28 接入）；只注册 2p。
- `src/games/fixture/definition.ts`、`src/games/persistent-fixture/definition.ts`：测试夹具（快速 / 长期）。
- `src/games/persistent-contract.ts`、`src/games/persistent-registry.ts`：长期游戏契约与注册表；`rulesVersion` 必填，规则行为变化必须提升，否则 PREVIEW/SETTLE 返回 `GAME_VERSION_UNSUPPORTED`。
- `persistent-registry` 的 fixture 受 `ENABLE_PERSISTENT_FIXTURE=true` 控制，默认不注册。
- 正式游戏已接入：`coop-station` 2p（2026-11-28）；新游戏仍只加目录 + 注册，不改引擎。

## 测试底线

- 规则分支覆盖 ≥ 90%。
- 每个 viewer 的投影泄漏测试（按“最坏情况”构造秘密状态，再断言投影不含秘密）。
- 固定 seed 完整局模拟：快速游戏 ≥ 100 局，长期游戏 ≥ 10 天。
- `stateVersion > 1` 的迁移测试。
- 测试数据用明显假数据；不复制真实玩家数据。

## 长期游戏与结算

- 状态机：`OPEN → LOCKED → SETTLING → SETTLED`；`OPEN/LOCKED` 可暂停并记录 `pausedFrom`。
- SETTLING 只能恢复/重试，不能暂停；SETTLED 不能暂停。
- 结算必须确定性、幂等、快照 + 审计；失败回 `LOCKED`。
- 管理员手动 `LOCK → PREVIEW → SETTLE`。
- 启动时把遗留 SETTLING 恢复为 `LOCKED`，不自动 apply。

## 房间

- `LOBBY → IN_GAME → FINISHED → CLOSED`，以及 `LOBBY → CLOSED`。
- IN_GAME 保留聊天；FINISHED 只读。
- 房主只读 `Room.hostId`；加入在事务内选最小空座位。
- 关闭后拒绝加入/聊天/写操作。

## 踩过的坑

- 投影泄漏测试不能只测正常 viewer，要构造“能看到别人秘密”的最坏情况。
- 状态里出现 `undefined` 会在 JSON 序列化时丢字段；用 `null`。
- 规则文档 `docs/rules/<game>.md` 必须与实现同步，否则验收不通过。

## 《共谋》coop-station MVP 结论（T-064，2026-11-27）

- 状态：MVP 候选规则 + 启发式模拟完成；未注册/未实现。规则 `docs/rules/coop.md`，模拟 `scripts/coop-sim.mjs`，报告 `docs/verification/coop-simulation.md`。
- 默认参数：2–4 人、6×6、3 目标、8 回合、第 2/4/6 回合末故障、压力 3；线索 2p 3 条/人、3p 2 条、4p 目标 1 条（必要时 +1）。
- 授权：2p 2/1；3p 1/1/1；4p 一个共享模块 + 两个单人；无人能独自安装全部模块。
- 沟通：每回合开始每人免费公开 1 条线索，不消耗棋盘行动。纯合作 + 自由聊天下，“说太多会泄露”不成立；行动税也无法阻止口头共享。2p 行动税会把约 70% 胜率砍到约 31%，6 回合只剩 3.4%。
- 数据（各 1000 seeds，8 回合）：2p free 69.7% / reveal 70.1% / cost 30.7% / conservative 19.5%；3p 100% / 100% / 98.5% / 51.1%；4p（1 条/人）100% / 100% / 100% / 49.5%。单人独解 0%；留一唯一 0% / 3.1% / 2.1%；4p 双人唯一 0.03%。
- 4p 用 3 个模块无法让 4 人都独占安装：模拟中一个座位平均 0 次安装，形成支持位。要么接受支持位，要么 4 模块/目标，要么优先 3p。
- 压力失败 0%；故障（旋转/泄漏/维修税）是 2p 主要难度；无故障 2p free 100%。压力是维修税，不是主要失败条件。
- 重玩：1000/1000 唯一公开布局/完整谜题/线索组合；最常见解 0.7–0.8%。
- 以上是启发式 bot 结果，不是真人胜率；真人 playtest 未执行。

## 《共谋》4p 重新设计（T-068，2026-11-27）

- 旧 4p 3 模块 + 4 人共享授权：模拟安装分布 [0,1,1,1]，100% 局有零安装位，用户拒绝纯支持位。
- 新推荐 A：4 模块 O2/PWR/ESC/COM、4 个 2×2 区、4 个目标；每人独占 1 个模块/目标，每人 2 条线索（至少 1 条关于自己模块）；4 个目标、6 回合首发（8 回合宽松）。
- 500 seeds：free/reveal 100%，conservative 40.6%（8）/34.4%（6）；安装分布 [1,1,1,1]，零安装位局 0%（free）；单人独解 0%、留一唯一 4.6%、双人唯一 0.23%、own-module 100%。4p 仍偏容易，不能宣称 2p 级张力。
- B 角色化（placement/alignment/relation/cell 偏好）：role coverage 84.2%，胜率与 A 相同，生成尝试 6.35 vs 4.85；严格 100% 角色覆盖会冗余/脆弱。**不推荐**，A 更简单可预测。
- 2p/3p 保持旧规则和旧 seed 流：2p 69.7/70.1/30.7/19.5、3p 100/100/98.5/51.1 与 T-064 完全一致。
- 未改 2p/3p 默认；未注册/未实现；4p 真人 playtest 未执行。规则 `docs/rules/coop-4p.md`，报告 `docs/verification/coop-4p-simulation.md`。

## 《共谋》2p Web 实现（T-072，2026-11-28）

- 已注册 `coop-station`，`meta.players = { min: 2, max: 2 }`；接入正式房间/开局/rematch、服务端权威、投影、SSE。
- 实现文件：`src/games/coop-station/rules/{types,clues,generator,actions,state}.ts`、`projection.ts`、`definition.ts`、`ui/**`。
- 生成器：候选解枚举 + 11 类真线索池 + 贪心唯一集 + 分配非独解检查；失败回退“3 条模块-区 + 3 条区-格精确”，保证并集唯一且任一玩家不独解。
- 行动：`reveal`（当前回合免费 1 条，不推进）、`mark`、`place`（货舱授权，迁移不要求）、`rotate`、`swap`、`repair`、`pass`。
- 故障：第 2/4/6 回合结束压力 +1、临时泄漏、随机已安装模块旋转；压力 3 立即失败。
- 测试：9 规则单测 + 2 平台集成 + 4 安全专项；120 seeds；全量 verify 56/308；真实双人浏览器流程通过。
- 未做：3p/4p、真实玩家反馈迭代；T-074 已完成（权限/并发/重复/撤销/结束态）；play 仍 404。

## 变更记录

- 2026-11-26 初始化。
- 2026-11-27 T-064《共谋》规则/模拟/报告完成；新增 `docs/rules/coop.md`、`scripts/coop-sim.mjs`、`docs/verification/coop-simulation.md`。
- 2026-11-27 T-068《共谋》4p 重新设计完成；新增 `docs/rules/coop-4p.md`、`docs/verification/coop-4p-simulation.md`；`scripts/coop-sim.mjs` 支持 4mod/roles/3mod 变体，2p/3p 结果可复现。
- 2026-11-28 T-072 2p《共谋》Web 领域层完成并注册；新增 `src/games/coop-station/**`、9 单测 + 2 集成；T-074 安全专项 4/4；全量 verify 56/308；证据 `docs/verification/t-072-073-coop-web-acceptance.md`、`t-074-coop-multiplayer-security.md`。
