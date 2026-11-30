# 可执行操作契约（availableActions）实现状态

> 日期：2026-11-26
> 状态：**Accepted（短期：文档澄清；长期：正式游戏接入前补齐）**
> 决策：用户选择方案 A；总设计师执行
> 相关：`ARCHITECTURE.md` 5.2、`AGENTS.md` §5、`docs/design/DESIGN-SYSTEM.md`

## 1. 背景

`ARCHITECTURE.md` 5.2 已定义 `BaseGameView.availableActions: Array<{ type: string; label: string }>`，并注明“仅提示，非授权；服务端仍独立校验”。

但当前实现没有该字段：全库 `grep availableActions` 在 `src/**` 无匹配。`DemoQuickBoard` 用 `view.turnSeat === selfSeat` 和 `yourPendingCard` 自行推导能否出牌。服务端仍会校验，不构成越权，但**文档契约与实现不一致**，UI 验收标准失真。

## 2. 决策

### 短期（现在）

1. 文档改为事实表述：`availableActions` 是已定义、**尚未实现**的契约；当前 `demo-quick` 的推导是已知临时实现。
2. 不现在修改投影、API 或游戏规则。
3. 验收不以 `availableActions` 为硬性字段；但仍要求“UI 不在客户端做规则判断”这一原则。
4. 新增长期任务：正式游戏接入前补齐字段与测试。

### 长期（正式游戏接入前）

- 结构按 `ARCHITECTURE.md` 5.2：至少 `{ type, label }`；需要参数时扩展为 `{ type, label, ...params }`，但不得把秘密状态放进该字段。
- 生成：`rules` 在投影时生成；`platform` 负责合并 `revision` / `connected` 等平台字段。
- 消费：`play` UI 只读该字段渲染操作，不再用 `turnSeat` / 手牌自行推导。
- 测试：每个 viewer 的投影泄漏测试；非法操作仍由服务端返回 `{ ok: false, error }`；UI 不因缺少字段而误判。
- 具体参数结构在实现前另开提案，不在本文件冻结。

## 3. 触发条件

满足任一条件即启动补齐：

- 正式游戏（cipher / archipelago 等）接入 play；
- 同一游戏出现两种以上操作类型，UI 需要按 `type` 渲染不同控件；
- 现有临时推导开始与规则实现分叉（例如新增抢牌、跳过、交换）。

## 4. 影响范围

- 文档：`ARCHITECTURE.md` 5.2、`AGENTS.md` §5、`DESIGN-SYSTEM.md` §3.2、各 CHARTER/MEMORY。
- 代码：`src/games/**/projection.ts`、`src/games/**/ui/**`、`src/platform` 投影合并层（如涉及）。
- 测试：投影泄漏、规则非法操作、UI 只读字段。

## 5. 不做什么

- 不在本次修改投影、API、游戏规则或 UI 代码。
- 不把 `availableActions` 当作当前任务的验收阻塞项。
- 不允许 UI 以“字段不存在”为由绕过服务端校验。
