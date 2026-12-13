# 恢复日志

> 只记录有审计价值的异常，不记录每次正常恢复。
> 事件：`SESSION-LOST` / `SESSION-REPLACED` / `STATE-CONFLICT` / `MANUAL-FIX` / `RECOVER-FAILED` / `LONG-OP-RISK`。
> 格式：`YYYY-MM-DD HH:mm | role | event | old | new | reason`

- 2026-01-01 00:00 | example | SESSION-REPLACED | ses_old | ses_new | 二次确认后仍无响应
