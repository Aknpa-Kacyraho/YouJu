# A+B 游戏体验提案验收（T-058～T-061）

> 日期：2026-11-27
> 结论：**快速开局已实施并验收；再来一局方案完成、平台部分待批准；B 三个新游戏概念完成、待选型。**
> 边界：未改 platform/API/schema/规则/site/root error/globals；未部署、未连 VPS、未执行 production migration、未 commit/push；play 仍 404。

## 1. 状态

| 任务 | 状态 | 结果 |
|---|---|---|
| T-058 再来一局/房间复用方案 | `DONE（方案完成；平台待批准）` | `docs/decisions/a-rematch-and-quick-start.md` |
| T-059 大厅快速开局 | `DONE` | 一键创建 6 人房；成功/失败浏览器验收 |
| T-060 新游戏概念 | `DONE` | `docs/decisions/new-game-concepts.md` |
| T-061 依赖/工作量/风险 | `DONE` | 见本文件第 4 节 |

## 2. 快速开局（T-059）

实现：`src/components/rooms/RoomForms.tsx`，仅调用现有 `POST /api/rooms`，body `{ name: "快速开局", maxPlayers: 6 }`；不自动开局、不自动复制邀请码。

浏览器验收：

- `/rooms` 快速开局按钮 44px；点击后进入 `/rooms/8TFNEVEH`，标题“快速开局”，1/6 人，邀请码/复制按钮正常。
- 失败注入：POST `/api/rooms` 500 → 单条 `role=alert`“快速开局失败测试”，停留在 `/rooms`，无重复创建。
- 375/1440 无横向溢出；焦点使用共享品牌金。
- 截图：`t-059-quick-start-375.png`、`t-059-quick-start-1440.png`、`t-059-quick-start-failed-375.png`。

## 3. 再来一局（T-058）

### 现状
- 房间生命周期 `LOBBY → IN_GAME → FINISHED → CLOSED`；FINISHED 只读，禁止 join/leave/start。
- 最后一局结束时 Room 被置 FINISHED；`start-game.ts` 明确拒绝 FINISHED。
- 因此真正的同房间连续对局不能只靠 UI。

### 推荐方案 A
- 新增 `POST /api/rooms/[code]/rematch`。
- 校验：房主 + FINISHED + 上一局已结束 + 当前成员数满足开局范围。
- 事务内创建新 Game（复用当前成员/座位、新 seed），Room 条件更新 `FINISHED → IN_GAME`、指向新 gameId、version+1。
- 旧 Game 保留为 FINISHED；基础方案**不需要 schema 迁移**。
- 并发/双击用条件更新 + 409；失败回滚；SSE 发 `room.updated`。
- 工作量：平台 0.5–1 日 + UI 0.25 日 + 测试/验收。
- 风险：修改已冻结的 P2 生命周期（需先改 ADR）、旧局链接、并发/响应丢失、P4-2 权限矩阵、P4-3 日志。

### 未实施
- 未新增 rematch API/service/状态机/schema；等用户批准平台改动后另派。

## 4. 新游戏概念（T-060）

详见 `docs/decisions/new-game-concepts.md`。

| 概念 | 类型 | 人数 | 时长 | 复杂度 | 引擎新增 |
|---|---|---|---|---|---|
| **《暗流》** | 隐藏身份/社交推理 | 5–8 | 12–18 分钟 | 高 | 顺序回合可；计时讨论需平台能力 |
| **《共谋》** | 合作解谜/非对称信息 | 2–4 | 15–20 分钟 | 中 | 不需要 |
| **《落槌》** | 竞拍/博弈/经济 | 3–6 | 10–15 分钟 | 中 | 顺序暗标可；同时暗标需扩展 |

推荐路线：**《共谋》首发 → 《暗流》社交旗舰 → 《落槌》补充**。若只选一个，优先《共谋》：与现有游戏差异最大、依赖最少、无社交审核风险；《暗流》上限最高但实现/治理成本最高。

## 5. 依赖与风险汇总

### A（rematch）
- 平台：`rooms/service` 或新的 rematch service、`POST /api/rooms/[code]/rematch`、事务/条件更新、SSE、测试。
- 文档：需修订 `docs/decisions/p2-room-game-lifecycle.md`，允许 FINISHED 通过 rematch 回到 IN_GAME。
- 权限/日志：复用 requireUser/房主/同源/限流；新 handler 接入 withApiLogging；不记录 state/payload。
- 不涉及 schema；不涉及 rules/engine 核心，只要新 Game 初始化走现有 start 逻辑。

### B（新游戏）
- 《共谋》无新引擎；需要谜题生成器、私有投影、网格 UI、合作胜负。
- 《暗流》需要角色/阶段/投票/私有信息；若限时讨论，当前快速游戏没有 `onDeadline` 调度，需要平台能力；房间聊天可先作为讨论渠道。
- 《落槌》顺序暗标可复用现有 `act`；同时暗标/倒计时需要引擎扩展。
- 三者都需要规则文档、投影泄漏测试、固定 seed 模拟、375/1440 UI、真实 4 人局验收。

## 6. 验证

- `npm run verify`：**51 文件 / 273 项**，退出码 0。
- 临时库、端口 3122、临时脚本均已清理。
- 快速开局浏览器成功/失败均通过；rematch 未实施，仅方案。

## 7. 待决策

1. **是否批准 A 平台 rematch**（推荐方案 A：新端点、无 schema、先改 P2 ADR）。
2. **B 先做哪个概念**：共谋 / 暗流 / 落槌。
3. 若做《暗流》：是否接受首版不计时、用房间聊天讨论。
4. 若做《共谋》：目标人数 2 人还是 4 人优先。
5. 是否将 P4-1 作为开放朋友测试前的独立 gate（不阻塞本机开发，但阻塞开放）。

## 8. 结论

A 的安全 UI 部分（快速开局）已落地；真正的“再来一局”需要平台生命周期变更，方案和风险已备好。B 已给出三个不同类型的概念和推荐顺序。下一步应由用户选择：批准 rematch 平台改动，并选定第一个新游戏概念。
