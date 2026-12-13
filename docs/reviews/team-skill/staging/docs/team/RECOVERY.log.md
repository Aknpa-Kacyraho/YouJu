# 恢复日志

> 只记录有审计价值的异常，不记录每次正常恢复。
> 事件：`SESSION-LOST` / `SESSION-REPLACED` / `STATE-CONFLICT` / `MANUAL-FIX` / `RECOVER-FAILED` / `LONG-OP-RISK`。
> 格式：`YYYY-MM-DD HH:mm | role | event | old | new | reason`

- 2026-12-02 16:00 | team | MANUAL-FIX | 旧 BOARD 110 个任务/58 个重复 ID | 活跃 13 + 归档 97 | 迁移到 BOARD + archive，原始快照见 migration/2026-12-02/
