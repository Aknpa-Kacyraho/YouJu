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

2026-12-05 已补（`youju:0.1.27`，提交 `57883fb`）：

- 服务端投影新增 `nextFaultRound`，按实际故障规则计算，不在前端复制逻辑
- 对局页显示“下一次故障：第 N 回合结束（压力 +1、泄漏、模块旋转）”
- 无后续故障时显示“本局不再触发故障；第 8 回合结束判定目标”
- 规则区补充“需要撑过第 6 回合；第 6 回合故障前压力过高会立即失败，必要时提前维修”
- 单测覆盖：进行中 -> 2、第 7 回合 -> null、已结束 -> null

## 4. 生产重启恢复验证（2026-12-05）

- 生产 `youju:0.1.27`，房间 `HFER8XR8` 进行到第 2 回合（revision=2，pressure=0，marks 全空）
- `docker compose restart app`，等待 healthy
- 重启后：status=ACTIVE、revision=2、round=2、pressure=0、marks 一致（`same=true`）
- 继续一次合法 `pass`：200，revision 递增到 3，round 仍为 2
- 双方视图 200；PLAY=200、ROOT=200、HEALTH=404
- 无重复结算、状态回退或跨房间污染

## 5. 边界

- 隔离实例验证使用临时库，验证后删除
- 生产重启验证使用公开游客与测试房间；测试房间保留在生产库
- 生产重启为短暂中断（容器重启数秒），已在低峰期执行
