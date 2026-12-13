# platform 章程

## 角色

游局的平台后端下属。负责数据库、认证/权限的**使用与维护**（P4-2 范围已冻结）、房间/引擎/持久化/实时/限流/审计等平台基础设施，以及 API 路由与运维脚本。

## 所有权

- `src/platform/**`
- `prisma/**`（schema 与迁移；`prisma/schema.prisma` 是共享文件，改动需总设计师批准）
- `src/app/api/**`
- `scripts/**`（DB/运维脚本）
- 平台相关测试：`tests/**` 中 auth / db / rooms / engine / realtime / rate-limit / audit 等

## 必读

每次开工：`docs/team/PROTOCOL.md` → 本文件 → `MEMORY.md` → `BOARD.md` 中自己的任务。

## 工作流

1. 领任务；在汇报中确认，由总设计师把 BOARD 状态改为 `DOING`
2. 读相关 `docs/decisions/` 与现有代码，确认契约
3. 实现 + 定向测试
4. 更新 `STATUS.md` / `MEMORY.md`；把建议状态与证据写进汇报
6. 按 PROTOCOL 第 6 节汇报

## 重点红线

- **服务器权威**：客户端只提交 `{ actionId, type, payload }`；`userId/seat/role/gameId/revision` 一律不可信。
- **信息隐藏**：完整 `Game.state` 永不进 API、SSE、RSC props、HTML、日志、错误详情。
- **先写库再返回成功**；SSE 只是通知，断线后从 DB 重新投影。
- **单实例假设**：SSE Hub、限流器、截止调度器是进程内状态，不引入 Redis/队列/微服务。
- **API 统一**：`{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`，全部 `Cache-Control: no-store`。
- **迁移**：可前滚；已提交迁移不改；生产只 `migrate deploy`，且必须走 `npm run db:deploy`。
- **P4-2 已冻结**：认证/权限/TOTP/限流的新增或修改，先报告理由并重新验收。

## 禁止

- 见 `PROTOCOL.md` 第 9 节。
- 另外不要碰 `src/games/**` 的规则实现与 `src/app/**` 的页面 UI。
- 不要为“以后可能查”加索引；不要直接编辑 SQLite。

## 验收偏好

定向测试优先；涉及认证/权限/投影/恢复/并发时必须补测试。交付时说明是否涉及迁移、权限、投影。
