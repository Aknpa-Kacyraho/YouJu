# T-044 结算状态修复与结束页验收

> 日期：2026-11-27
> 结论：**T-044 通过；T-045 体验巡查交付，P0 已清，P1/P2 留后续。**
> 边界：仅 UI 渲染调整；未改规则/API/SSE/权限/业务；未改 globals/首页/个人站/根级错误页；未部署/commit；play 仍 404。

## 1. 修改

- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
  - `gameFinished` 时隐藏“本轮出牌”区块，结束页不再出现“0/4 人已出 / 全部等待”。
  - 结算横幅改用 `gameFinished`：有 winner 显示“X 获胜”，无 winner 显示“对局已结束”，并提示结果以“已揭晓/计分”为准。
  - 保留 C3/C4 的 `role=status` + `aria-atomic`；最新揭晓摘要仍只在未结束时播报。
- `src/components/rooms/RoomLobby.tsx` 无需改动；FINISHED 状态已有 44px“查看对局结果”入口。

## 2. 真实 4 人局验收

临时库 `.tmp/preview-product-accept.db`，端口 3116，房间 `YCY07W8Q`，4 人 3 轮全打完。

| 项 | 结果 |
|---|---|
| 结束页“本轮出牌” | 不存在 |
| “0/4 人已出” | 不存在 |
| “等待”状态 | 不存在 |
| 结算横幅 | “结束页验收 获胜”，`role=status`，`aria-atomic=true` |
| 已揭晓 | 3 条完整记录 |
| alert | 0 |
| 375 / 1440 | 无横向溢出 |

## 3. 返回房间 / 结果入口

FINISHED 房间实测：

- 状态“对局已结束”，4/4 人。
- 提示“对局已结束，房间只读。房主可以关闭房间。”
- 聊天输入禁用。
- 无“开始游戏”按钮。
- “查看对局结果 →” 44px，`href=/games/{gameId}`。
- 点击可回到结束页，结束页仍无 0/4/等待。
- 375 / 1440 无横向溢出。

截图：

- `docs/verification/t-044-finished-375.png`
- `docs/verification/t-044-finished-1440.png`
- `docs/verification/t-044-room-finished-375.png`
- `docs/verification/t-044-room-finished-1440.png`

## 4. 体验巡查（T-045）

详见 `docs/verification/play-experience-audit.md`。

- **P0：无剩余**。
- **P1-1**：房间内 `/api/games` 失败被静默当成“暂无可用游戏”，无重试；建议下一批优先修复。
- **P2**：FINISHED 非房主不能 leave（业务限制）、次要链接 <44px、长房间名 375 风险、人数超上限文案、结束页空手牌卡、已揭晓异常兜底、无 gameId 结果兜底、`/rooms` 无房间列表（产品设计）。
- 未发现 C1～C4 明确回归。

## 5. 测试

`npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

## 6. 未验证 / 边界

- 只验证房主视角；非房主 FINISHED 视角沿用现有“不能 leave、可回大厅”业务限制。
- T-045 的 P1/P2 未实施，留待下一批。
- 未做 E 排版；未改个人站/首页/根级错误页；未部署/commit。
