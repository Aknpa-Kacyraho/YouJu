# 原型行为 ↔ `docs/rules/coop.md` 映射（T-069）

> 日期：2026-11-27
> 对象：`tools/coop-prototype/` 2 人本地原型
> 规则基线：`docs/rules/coop.md`（MVP 候选，2p 参数）
> 结论：**核心流程按 2p 规则实现；线索生成、客户端权威和同屏 handoff 是有意简化，不能当正式实现验收。**

## 1. 已对齐的规则

| 规则文档 | 原型行为 | 证据 |
|---|---|---|
| 6×6 棋盘、行 1–6、列 A–F | 6×6；格内显示 A1–F6；`aria-label` 含坐标 | `rules.mjs` `cellName`、`app.js` `renderBoard` |
| 3 个互不重叠的 2×2 目标区 α/β/γ | 随机放 3 个不重叠 2×2；生成时校验 | `buildZones`；自测第 3 项 |
| 每区公开朝向要求 0–3 | `zone.requirement`，UI 显示箭头 | `renderZones`、棋盘区角标 |
| 每区隐藏模块与接口格 | `solution.zoneModule/zoneCell` 只在完整 state；投影不返回 | `viewFor`；自测第 5 项 |
| 永久障碍 3–7 个；区域外 3–4，每区 0–1；真实接口在自由格 | 区域外 3–4；每区 55% 加 1 个；真实格取自自由格 | `generateState`；自测第 3 项 |
| 模块 O2/PWR/ESC；朝向公开；初始在货舱 | 完全一致；货舱/位置/朝向公开 | `state.modules`、`state.cargo` |
| 8 回合；起始座位轮转（第 1 回合座位 0，第 2 回合座位 1…） | 完全一致；第 1 回合 0，之后 `(round-1) % 2` | `advanceAction`；自测第 8 项 |
| 每回合先通讯、后行动；每人 1 个棋盘行动 | `phase="comm"` → `phase="action"`；`turnIndex` 每人一次 | `applyComm`、`advanceComm`、`advanceAction` |
| 通讯免费；每人每回合最多公开 1 条自己的未公开线索 | 每回合按起始座位顺序，每人一次 `reveal` 或 `skipComm`；不消耗行动 | `applyComm`；自测第 6、8 项 |
| 公开线索进入公共面板，所有人可见 | `publicClues`；UI 公共线索面板 | `viewFor`、`renderPublicClues` |
| 行动：mark / place / rotate / swap / repair / pass | 六种全部实现，服务端替身校验后推进 | `applyActionPhase` |
| `mark` 可标记/调整区内接口格；已有模块时移动模块 | 更新 `zone.mark`；模块位置由 mark 表示；日志区分“标记/移动” | `case "mark"`；自测第 9 项 |
| `place` 目标区必须有标记且无模块；模块可来自货舱或另一个区；源区变空 | 完全一致；目标格必须自由 | `case "place"`；自测第 10 项 |
| `rotate` 朝向 +1（mod 4）；货舱/已安装均可 | 完全一致 | `case "rotate"` |
| `swap` 交换两个模块；至少一个已安装；两个都在货舱非法 | 完全一致；货舱+已安装按授权校验；两个已安装不需授权 | `case "swap"`；自测第 11 项 |
| `repair` 压力 -1 或移除一个临时泄漏 | 完全一致；一次一个目标 | `case "repair"`；自测第 12 项 |
| `pass` 跳过，不获得额外行动 | 完全一致 | `case "pass"` |
| 授权 2/1 拆分；授权只限制“从货舱装入目标区” | 随机 2/1；迁移已安装模块、旋转、交换不受授权限制 | `authorities`；自测第 10 项 |
| 第 2/4/6 回合末故障：压力 +1、空闲格临时泄漏、随机已安装模块旋转 +1；压力 3 立即失败 | 完全一致；泄漏 50% 偏向目标区；不覆盖已标记/已安装格；压力 3 `forcedLoss` | `applyFault`；自测第 13、14 项 |
| 临时泄漏可用 repair 移除；阻挡标记/放置 | 泄漏持续到 repair；`isCellFree` 阻挡 | `hasLeak`、`isCellFree` |
| 3 个目标模块+格+朝向全对才胜；否则败 | 完全一致；`completion` 0–3 | `targetResults`、`finish`；自测第 15 项 |
| 失败原因：压力失效 / 回合耗尽 | 文案一致；压力失败优先 | `finish` |
| 结算公开真实解、全部线索、每个目标对错、统计 | 结算页全部显示 | `renderSettlement` |
| 投影不返回 solution；未公开线索只本人可见；日志不含线索正文；结算才返回 outcome | `viewFor` 按座位过滤；`seed` 也已从投影移除；日志 reveal 只写“公开了一条线索” | `viewFor`、`statsFromLog`；自测第 5、6 项 |
| 状态 JSON 可序列化；不读时间/随机 | state 只含普通对象/数组/字符串/数字/null；seed PRNG；故障由 seed+faults 派生 | `createRng`；自测第 17 项 |
| 同 seed + 人数 + 规则版本 → 同局面 | 自测断言同 seed 深相等 | 自测第 1 项 |

## 2. 有意偏差（必须在正式实现前修掉或重新决策）

| # | 偏差 | 原型做法 | 影响 / 正式要求 |
|---|---|---|---|
| D1 | 只实现 2p | `createGame(seed, playerCount)` 非 2 抛错 | 3p/4p 的授权、线索数、支持位均未验证；正式实现按文档第 3 节补 |
| D2 | 线索类型简化 | 固定 6 条精确线索：3 条 `module-in-zone` + 3 条 `zone-cell-exact`，交叉分配（A=module α/β + cell γ；B=module γ + cell α/β） | 并集唯一、单人不足（自测 6 个 seed）；但没有 11 类线索池、主题分散、生成器重试、+1 补线索。正式实现按文档第 6 节；原型结论不能替代平衡验证 |
| D3 | 客户端执行规则 | 浏览器直接调用 `applyAction` 作为服务端替身 | 原型没有 HTTP/DB/事务/`actionId` 幂等/`revision` 并发/SSE；完整 state 在浏览器内存。正式实现必须服务端权威、只下发 `project(state, viewer)` |
| D4 | 同屏 handoff | “请把设备交给玩家 X”遮罩；确认后才渲染该玩家私有线索与行动面板；公共棋盘/线索/日志始终可见 | 不是多设备安全边界；同屏玩家仍可能从屏幕/内存窥探。正式实现用多端私有投影，不能把本 UI 直接复用为安全方案 |
| D5 | seed 暴露 | seed 显示在顶栏/URL，便于复现；`viewFor` 不返回 seed | 正式对局不应让客户端拿到可推导解的 seed；原型只用于本地复现 |
| D6 | `repair` 泄漏 payload | `{ target: "leak", row, col }` | 规则文档写 `{ target: "leak", cell }`；原型内部一致，映射到正式协议时需改 |
| D7 | `mark` 的 cell 表示 | 区内 0–3 索引（左上/右上/左下/右下）；UI 显示坐标和方位 | 正式协议可用区内索引或坐标，但必须固定并测试 |
| D8 | `availableActions` | UI 根据投影临时推导可选项（禁用明显未授权/非法项），但最终由 `applyAction` 校验 | `availableActions` 正式字段仍未实现；临时推导见 `docs/decisions/p4-available-actions.md`；不要把 UI 禁用当作权威 |
| D9 | 结算日志/线索 | 结算页显示完整 `actionLog` 与全部线索（含原未公开） | 符合规则 2.5；但正式平台要确认“结算后”才下发，不能提前 |
| D10 | 进度持久化 | 不持久化；刷新用 URL seed 重开 | 原型可接受；正式由平台生命周期/DB 负责 |
| D11 | 房间/重开 | 无房间、无 rematch API；本地“同 seed 重开/换新 seed” | 正式 rematch 走平台（T-062/T-063），不新增游戏 schema |
| D12 | 难度/平衡 | 未根据真人数据调参；固定 8 回合/3 目标/3 故障 | 只用于流程与沟通观察；不能用原型胜率替代 `coop-simulation.md` 或真人结论 |

## 3. 投影字段对照

`viewFor(state, seat)` 返回：

- `playerCount`、`phase`、`round`、`roundsTotal`、`commSeat`、`turnSeat`、`pressure`、`faults`
- `board`（区、障碍、泄漏、标记、已安装模块）、`modules`（位置/朝向）、`cargo`、`authorities`
- `publicClues`、`privateClues`（仅自己的线索，含 `shared` 标记）、`clueCounts`
- `installedCount`、`orientationMatches`
- `actionLog`（公开行动；不含未公开线索正文）
- `outcome`（仅 `phase === "finished"`，含 solution/全部线索/统计）

不返回：`seed`、`solution`（对局中）、其他玩家未公开线索、完整 `Game.state`。

## 4. 验证对应

- 自测：`node tools/coop-prototype/self-test.mjs` → 17 passed。
- 静态检查：`npx.cmd eslint tools/coop-prototype --no-warn-ignored` → 无输出（通过）。
- 浏览器 smoke：handoff → 公开线索 → mark → place → 第 2 回合末故障（压力 1、泄漏、PWR 旋转）→ 第 6 回合压力 3 结算失败。
- 375×812：棋盘 313px、格子 49×49、页面 `scrollWidth=375`，无横向溢出；按钮/select 44px。
- 键盘：handoff 与“公开这条”可用 Enter 激活；所有操作使用原生控件。
- 错误/离线/reduced motion：规则错误显示 `role="alert"` 并聚焦；离线横幅可见；`prefers-reduced-motion` 下 transition 约 0.01ms。
- 对比度：正文 16.19:1、muted 7.21:1、品牌金 7.50:1、danger 5.97:1、success 8.79:1（详见验证报告）。

## 5. 结论

原型足以支持 3–5 次真人流程/沟通观察，但不足以证明：

- 线索生成与难度平衡；
- 3p/4p；
- 正式服务端权威、投影安全、并发/幂等；
- 多设备网络体验。

这些留给 T-070/T-071 及正式实现，不在 T-069 范围。
