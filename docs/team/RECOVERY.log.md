# 恢复日志

> 只记录有审计价值的异常，不记录每次正常恢复。
> 事件：`SESSION-LOST` / `SESSION-REPLACED` / `STATE-CONFLICT` / `MANUAL-FIX` / `RECOVER-FAILED` / `LONG-OP-RISK`。
> 格式：`YYYY-MM-DD HH:mm | role | event | old | new | reason`

- 2026-12-02 16:00 | team | MANUAL-FIX | 旧 BOARD 110 个任务/58 个重复 ID | 迁移时活跃 13 + 归档 97 | 迁移到 BOARD + archive
  - 旧 ID 110；保留 110；缺失 0；重复定义 0；原始记录 167 条
  - 人工映射: STUDIO-MEDIA-02 DEPLOYED/PENDING ACCEPTANCE → REVIEW；T-105 ACCEPTED → DONE；T-012 BLOCKED → DONE
  - T-012 判定依据: `team-orchestrator` skill 已落地并有 `/team` 命令；2026-11-29 完成一次真实恢复；满足原前置（≥2 个完整周期 + 恢复一次）
  - 原始快照: `docs/team/migration/2026-12-02/`；对账: `docs/reviews/team-skill/migration-output/reconciliation.csv`
  - 迁移后新增 T-112（本次 v2 工作），归档 98；原始 110 个 ID 仍全部保留

