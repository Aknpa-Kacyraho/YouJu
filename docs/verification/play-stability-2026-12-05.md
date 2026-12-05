# play 开放后稳定性验证（2026-12-05）

- 状态：**PASS（隔离实例）**
- 目的：补齐 GPT 评审提出的两个 P0——服务重启恢复、多房间隔离
- 环境：本地隔离 standalone（`http://localhost:3100`）+ 独立 SQLite `.tmp/verify-restart/youju.db`；未使用生产库、未重启生产

## 1. 多房间隔离

同一对游客创建两个房间并分别开局：

| 房间 | 开局后 revision | 行动后 revision | round |
|---|---|---|---|
| room1 `GRR3GJ7R` | 0 | 2 | 2 |
| room2 `2TJSB177` | 0 | 0 | 1 |

- room1 连续两次行动（mark zone0、mark zone1）均 200
- room2 的 revision、round、mark 均保持初始值
- 结论：两个房间的状态、事件、权限互不影响

## 2. 服务重启恢复

让 room1 进行到第 2 回合后，直接终止 standalone 进程并重启：

| 检查项 | 重启前 | 重启后 |
|---|---|---|
| room1 status | ACTIVE | ACTIVE |
| room1 revision | 2 | 2 |
| room1 round | 2 | 2 |
| room1 marks | `[1,3,null]` | `[1,3,null]` |
| room2 revision | 0 | 0 |
| room2 round | 1 | 1 |
| room2 marks | `[null,null,null]` | `[null,null,null]` |

- 双方视图 GET 均 200
- 结论：进程重启后从 SQLite 恢复，房间/对局/标记完整；这与 SSE 断线重连是两件事，分别验证

## 3. 新玩家信息呈现检查

当前 UI 已有的信息：

- 对局页持续显示“压力 X/3”
- 规则区写明“偶数回合结束触发故障：压力 +1、泄漏、已安装模块旋转”与“压力到 3 或 8 回合结束未完成全部目标则失败”
- “维修”面板显示“维修压力 · 当前 X/3”

缺口：

- 没有明确显示“下一次故障发生在第几回合”
- 没有在压力接近阈值时提示“第 6 回合故障前需要维修”
- 新玩家可能不理解“第 6 回合是隐性生存检查点”

判断：这属于信息呈现风险，不是规则错误。是否修改 UI 等真实玩家反馈后再定，避免在没有新玩家数据时先改规则/难度。

## 4. 边界

- 生产未重启；生产重启恢复验证需维护窗口
- 临时实例与 `.tmp/verify-restart` 在验证后删除
