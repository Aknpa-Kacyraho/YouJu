# T-072 / T-073 验收：2p《共谋》Web 垂直切片

> 日期：2026-11-28
> 结论：**2p《共谋》已接入正式游局 Web 应用，可完成真实双人房间开局、私有线索、公开线索、棋盘行动、故障/压力失败、结算复盘与 rematch。**
> 边界：只实现 2p；3p/4p 未实现。未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404。

## 1. 范围

| 任务 | 状态 | 结果 |
|---|---|---|
| T-072 GameDefinition + 生成器 + 投影 | `DONE` | 8 回合 / 3 目标 / 3 模块 / 2 人；seed 确定性；线索并集唯一且单人不能独解 |
| T-073 正式 Web UI + 房间/开局/rematch | `DONE` | 真实 URL；私有线索；375/桌面；SSE；结算复盘；2 人房默认选中《共谋》 |
| T-074 多人核心安全 | `DONE` | 权限隔离、伪造身份、重复/并发、Session 撤销、结束态；`t-074-coop-multiplayer-security.md` |

全量 `npm.cmd run verify`（T-072/073 完成时）：**56 文件 / 308 项通过，退出码 0**；加入反馈入口后最终 **57 文件 / 311 项**。

## 2. 实现

### 2.1 纯领域层

- `src/games/coop-station/rules/types.ts`：状态、视图、常量、坐标与回合工具。
- `src/games/coop-station/rules/clues.ts`：11 类线索的真值、文本、候选 mask、唯一集选择、固定回退。
- `src/games/coop-station/rules/generator.ts`：6×6 棋盘、3 个不重叠 2×2 区、永久障碍、真实解、模块朝向、2/1 安装授权、候选解枚举、线索生成与分配。相同 seed + 座位顺序必得同一状态。
- `src/games/coop-station/rules/actions.ts`：`reveal` / `mark` / `place` / `rotate` / `swap` / `repair` / `pass`；行动合法性、故障、压力失败、8 回合结算、完成度与行动统计。
- `src/games/coop-station/rules/state.ts`：Zod 状态校验、创建、runtime status。
- `src/games/coop-station/projection.ts`：按 viewer 投影；对局中不含 `solution`、他人未公开线索；结算后才公开真实解与全部线索。
- `src/games/coop-station/definition.ts` + `src/games/registry.ts`：注册 `coop-station`，`meta.players = { min: 2, max: 2 }`。

### 2.2 Web UI 与接入

- `src/games/coop-station/ui/CoopStationBoard.tsx`：真实 API/SSE、加载/错误/离线/结束四态、行动提交、结果复盘。
- `src/games/coop-station/ui/CoopBoard.tsx`：6×6 棋盘、目标区、障碍/临时泄漏、标记、模块与朝向；文本 + 颜色双重编码。
- `src/games/coop-station/ui/CoopActionPanel.tsx`：标记/安装/旋转/交换/维修/跳过；安装授权与货舱限制在 UI 提示，服务端仍权威。
- `src/games/coop-station/ui/CoopCluePanel.tsx`：私有线索、每回合免费公开 1 条、公共线索、各座位线索数量。
- `src/games/coop-station/ui/CoopOutcome.tsx`：胜负、完成度、三区逐项复盘、真实解、全部线索、行动统计。
- `src/games/ui.tsx` + `src/app/games/[gameId]/page.tsx`：按 `gameType` 选择游戏 UI；未知类型显示明确“暂无界面”。
- `src/components/rooms/RoomLobby.tsx`：2 人房自动选中人数适配的《共谋》，不再默认停在 4 人示例游戏。
- `src/games/shared/game-sse-sync.ts`：通用对局 SSE 同步；旧 demo-quick 路径保留 re-export，避免破坏既有测试。

### 2.3 规则落地差异

- 2p only；`meta.players` 暂为 2–2。
- 公开线索不单独做“通讯阶段画面”：当前玩家可在自己的回合先免费公开 1 条，再执行棋盘行动；`reveal` 不推进回合、不消耗行动，每回合每人最多 1 条。
- `mark` 允许在空区调整已有标记；有模块的区会移动模块到新格。
- 从货舱安装必须授权；已安装模块迁移不要求授权。
- 生成器优先选信息效率高的线索；分配失败时回退到“3 条模块-区 + 3 条区-格精确”，保证并集唯一且任一玩家不独解。

## 3. 自动化验证

### 3.1 规则单测

`tests/unit/coop-station.test.ts`：**9/9 通过**。

- 120 seeds 确定性、JSON 往返、区域/模块/授权结构。
- 线索并集唯一（候选交集 = 1）；任一玩家子集候选数 > 1（不能独解）。
- 全部线索对真实解为真；真实接口格不在永久障碍上。
- 线索池至少含可区分线索。
- 回合顺序、`reveal` 限次、`mark`、`place`、`rotate`、`swap`、`repair pressure`、`repair leak`。
- 阻挡格、缺标记、未授权货舱安装的错误码。
- 纯 `pass` 局在第 6 回合末压力到 3 失败（12 个行动）。
- 第 8 回合全目标正确时全队胜利。
- 投影：对局中无 `solution`/`zoneModule`/`zoneCell`，只看自己的未公开线索；公开后双方可见；结束后才公开真实解与全部线索。

### 3.2 平台集成

`tests/integration/coop-station-engine.test.ts`：**2/2 通过**。

- 创建真实 2 人房间 → 加入 → 用 `coop-station` 开局。
- 两位玩家的 `getGameView`：`gameName=共谋`、`roomCode`、各自座位、各自私有线索、无 solution。
- 非当前座位提交被平台拒绝（`INVALID_ACTION` / `NOT_YOUR_TURN`）。
- 公开线索后另一玩家可见。
- 纯 pass 至压力失败：对局 `FINISHED`、房间 `FINISHED`、outcome 失败原因正确。
- `rematchRoomGame` 新局新 seed；旧局仍可读、`roomCode=null`；房间回到 `IN_GAME`。

## 4. 真实浏览器验收

使用本地完整 Next 应用 + 两个独立 Playwright browser context（游客甲/乙），未使用本地 HTML 原型。

### 4.1 流程

1. 游客甲、乙分别通过 `/api/auth/guest` 进入。
2. 甲创建 2 人房；乙加入。
3. 甲在房间 UI 选择《共谋》并点击“开始《共谋》”。
4. 双方进入 `/games/:gameId`，看到同一棋盘。
5. 甲公开 1 条私有线索；乙页面通过 SSE 立即看到该公共线索。
6. 甲在 UI 标记一个目标格；乙在 UI 跳过本回合。
7. 剩余回合通过 API 连续 pass；第 6 回合末压力到 3，结算失败。
8. 双方刷新后看到“任务失败 / 完成度 0/3 / 压力过高”。

### 4.2 结果

- 私有线索隔离：甲 3 条、乙 3 条；甲线索不出现在乙页面，乙线索不出现在甲页面（0/0 泄漏）。
- 公开线索 SSE：通过。
- 甲 UI 标记：通过；乙 UI 跳过：通过。
- 结算：`任务失败`、`压力过高，空间站失效`、完成度 0/3。
- 2 人房默认游戏：`coop-station`；开始按钮可用。
- 375×812：`scrollWidth=375`、`innerWidth=375`，无横向溢出；可见按钮无 <44px。
- 棋盘格：46.8×46.8px；坐标字号 10px；6 列完整可读。
- 桌面 1280：双列布局，棋盘/行动/线索/复盘可读。

### 4.3 截图

- `docs/verification/t-072-room-375.png`：2 人房默认选中《共谋》，开始按钮可用。
- `docs/verification/t-072-coop-desktop.png`：桌面棋盘、私有线索、行动面板。
- `docs/verification/t-072-coop-375.png`：375 棋盘与私有线索。
- `docs/verification/t-072-coop-375-polished.png`：单字标记、10px 坐标后的 375 版本。
- `docs/verification/t-072-coop-finished-desktop.png`：桌面结算复盘。
- `docs/verification/t-072-coop-finished-375.png`：375 结算复盘。

## 5. 未验证 / 风险

1. **T-074 多人核心安全已完成**：`tests/integration/coop-station-security.test.ts` 4/4；覆盖旁观者 403、伪造 actor 被忽略、错回合/他人线索拒绝、重复 actionId 幂等与冲突、并发只落一条、Session 撤销后 view/action/stream 401、结束后 409。证据 `t-074-coop-multiplayer-security.md`。平台 P4-2 的“连接后撤销断流”仍按既有冻结验收，不重开整个 P4-2。
2. 仅 2p；3p/4p 未实现。4p 四模块设计仍只是规则/模拟，未进入 Web。
3. 未做真实异地网络、真实移动设备、Firefox/Safari；仅 Chromium + 375 viewport。
4. 未做计时/托管/掉线跳过；掉线会停在其回合。
5. 线索池/参数仍可能按真实玩家反馈调整；不以模拟胜率证明好玩。
6. P4-1 生产备份/独立恢复、生产 migration 兼容、反馈入口仍未完成；play 仍 404。

## 6. 下一步

1. T-074 已完成：`t-074-coop-multiplayer-security.md`；平台 P4-2 的既有 SSE 断流矩阵继续作为基线，不重开整个 P4-2。
2. T-076：P4-1 真实备份/独立恢复、生产 migration 兼容、正式上线；逐项授权。
3. 用真实玩家在正式网址异地试玩 2p；观察沟通、决策、时长、复盘、再来一局。
4. 根据反馈决定 3p/4p 是否值得做，以及回合/线索/故障参数；不因本切片自动部署。
