# 胜利路径验证（2026-12-05）

- 状态：**PASS（API 终局）**
- 目的：补齐 play 开放后唯一未验证的核心终局——修复 3 个目标并获胜
- 环境：本地隔离实例 `youju:0.1.26` standalone（`http://localhost:3100`）+ 独立 SQLite `.tmp/verify-win/youju.db`；**未使用生产库**
- 方式：真实 HTTP API（`/api/auth/guest`、`/api/rooms`、`/api/rooms/:code/start`、`/api/games/:id/actions`），双游客；测试脚本从隔离库读取解，仅用于验证规则与终态

## 结果

第 1 局即胜：

```text
status=FINISHED
reason=全部目标完成
completion=3
steps=16
```

动作序列（16 步打满 8 回合）：

```text
1  mark
2  mark
3  mark
4  place O2
5  pass
6  place PWR
7  place ESC
8  pass
9  rotate PWR
10 rotate PWR
11 repair pressure
12 rotate PWR
13 repair pressure
14 rotate ESC
15 rotate ESC
16 rotate ESC
```

## 关键机制确认

- 胜利不是完成 3 区立即触发，而是第 8 回合结束时由 `finishGame` 判定 `completion === zones.length && pressure < 3`
- 第 2/4/6 回合结束故障固定 `压力 +1`，并附加泄漏与已安装模块旋转
- 必须在第 6 回合结束前用 `repair pressure` 把压力压到 1，否则第 6 回合故障后压力 3 立即失败
- 模块朝向会被故障旋转，静态动作计划不可靠；需要每步读取状态动态补旋转

## 边界

- 解来自隔离测试库，属于测试手段；不代表玩家解谜体验
- UI 终局渲染已在失败局验证（“对局结束 / 任务失败”）；胜利局的 UI 未单独截图
- 生产库未写入任何测试数据
- 临时实例与 `.tmp/verify-win` 在验证后删除
