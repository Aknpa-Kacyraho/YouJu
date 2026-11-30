# P3-2 实施计划：长期游戏服务层

> 状态：**P3-2 已完成并通过端到端安全验收，等待审查；P3-3 未开始**
> 日期：2026-11-24
> 设计：`docs/decisions/p3-2-service-design.md`
> 范围：创建、GameDay、Submission、当前视图/历史、权限、API、SSE
> 不包含：lock/preview/settle、rollback、SETTLING 恢复、调度器、具体长期规则、长期游戏 UI

---

## 1. 目标

P3-2 在 P3-1 已验收的 Schema/契约上实现长期游戏服务层与 HTTP 边界：

- 管理员创建长期游戏并固定参与者名单（Admin-assigned participants）。
- 当前 Day 查询、OPEN ↔ PAUSED 暂停/恢复；LOCKED 只读/拒绝提交。
- 首次提交与 revision 修改；requestId 幂等、expectedRevision 并发保护。
- 当前投影、自己的 Submission 历史、聚合进度；公开历史在 P3-2 为空。
- 管理员公开视图。
- SSE 信号；兼容快速游戏 SSE。
- 权限与错误语义。

**P3-2 不新增数据库迁移。** 如发现结构性缺陷，停止并报告，不擅自改 Schema。

---

## 2. 前置状态

- P3-1 已通过：`GameDay`、`Submission`、`SubmissionRevision`、`GameSnapshot`、部分唯一索引、复合外键、长期契约/注册表。
- 现有 82 项测试通过。
- P2-B 已通过审查；不修改 P2-B。
- 不 commit、不 push，直到负责人另行授权。

---

## 3. 代码拆分

```text
src/platform/persistent/
  create-game.ts
  day-service.ts
  submission-service.ts
  game-view.ts
  permissions.ts
  config.ts
  types.ts

src/app/api/admin/games/route.ts
src/app/api/admin/games/[gameId]/route.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/resume/route.ts

src/app/api/games/[gameId]/route.ts              # 扩展现有快速视图路由
src/app/api/games/[gameId]/submissions/route.ts
src/app/api/games/[gameId]/history/route.ts
src/app/api/games/[gameId]/stream/route.ts       # 扩展事件
```

规则：

- Route Handler 只做 Zod、鉴权、service、响应映射。
- 数据库访问只在 `platform/persistent/**`。
- 不把游戏规则写进服务层。
- 不读取/返回 `GameSnapshot`。
- `Submission.gameId` 必须显式写入，满足 P3-1 复合外键。

---

## 4. 阶段拆分

### P3-2-1 创建服务与管理员 API

**文件**

- `src/platform/persistent/create-game.ts`
- `src/platform/persistent/admin-games.ts`（创建 + 列表）
- `src/platform/persistent/config.ts`
- `src/app/api/admin/games/route.ts`（POST 创建，GET 列表）
- `src/platform/persistent/types.ts`

**功能**

- `requireAdmin`。
- `createPersistentGame({ adminId, gameType, participants, config, cycle?, now })`。
- 管理员分配参与者；校验持久游戏定义、人数、seat、注册/ACTIVE 用户、无匿名、无重复 userId/seat。
- 解析 `cycleDefaults` + 可选 `cycle` 覆盖；服务端校验 totalDays/duration/timezone/firstDayOpensAt。
- 计算 Day #1 `opensAt/closesAt`；不按 dayNumber 推算。
- 调用 `definition.create` 生成初始 state。
- 单事务创建 Game + GamePlayer + GameDay #1 + 审计（同一事务）。
- **创建接口不保证强幂等**；审计不能替代幂等；前端防重复，超时先通过列表查询。
- 返回公开创建结果。
- `GET /api/admin/games`：ADMIN；`createdAt DESC, id DESC` 复合 cursor 分页；返回 Game ID、类型、状态、创建时间、参与人数、当前 Day 摘要；不返回 Submission/Secret/Snapshot/state。
- 列表仅用于创建超时后核对，不宣称创建强幂等。

**测试**

- 非 ADMIN 403。
- 人数/seat/用户非法拒绝；重复 userId/seat 拒绝。
- 事务回滚；审计与创建同事务。
- Day #1 时间正确（不按 dayNumber）。
- 参与者固定。
- 列表分页、倒序、权限、无秘密。
- 创建超时后用列表核对同一 Game ID（测试流程）。

**完成标准**

- 创建/列表 API 可用；无 state/seed 泄漏。
- 事务失败无残留；审计与创建一致。

---

### P3-2-2 Day 服务与暂停/恢复 API

**文件**

- `src/platform/persistent/day-service.ts`
- `src/app/api/admin/games/[gameId]/route.ts`
- `src/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route.ts`
- `src/app/api/admin/games/[gameId]/days/[dayNumber]/resume/route.ts`

**功能**

- `getCurrentDay(gameId)`：`voidedAt null AND status != SETTLED`。
- `assertSubmissionWindow(day, now)`：
  - 未开始 `DAY_NOT_STARTED`；
  - 截止 `SUBMISSION_CLOSED`；
  - PAUSED `DAY_PAUSED`；
  - LOCKED/SETTLING/SETTLED `SUBMISSION_LOCKED`。
- `pauseDay`：仅 OPEN；`opensAt <= now < closesAt`；计算 `pausedRemainingMs`；审计。
- `resumeDay`：仅 PAUSED(OPEN) → OPEN；`closesAt=now+remaining`；审计。
- `now < opensAt` 暂停 → `DAY_NOT_STARTED`；`now >= closesAt` → `SUBMISSION_CLOSED`。
- LOCKED/SETTLING/SETTLED 暂停拒绝；P3-2 不实现 LOCKED 暂停/恢复。
- 管理员公开视图（不含秘密）。
- 不实现 lock、settle、自动调度。

**测试**

- 当前 Day 唯一；无当前 Day 报错。
- OPEN 暂停/恢复时间顺延；未开始/已截止暂停拒绝。
- LOCKED/SETTLING/SETTLED 暂停拒绝；不测试 LOCKED 暂停/恢复。
- 已暂停重复暂停拒绝。
- 非 ADMIN 403。
- 审计写入。

**完成标准**

- 暂停/恢复时间行为正确；无自动状态推进。
- 不返回 secret/state。

---

### P3-2-3 Submission 服务与 API

**文件**

- `src/platform/persistent/submission-service.ts`
- `src/app/api/games/[gameId]/submissions/route.ts`

**功能**

- `submit({ gameId, userId, dayNumber, requestId, expectedRevision, payload, now })`。
- 通过 GamePlayer 校验参与者/seat。
- 校验 game、current day、OPEN、opensAt/closesAt、pause/lock。
- `submissionSchema.parse` + JSON/大小校验。
- 首次：expectedRevision=0；创建 Submission + revision1。
- 修改：expectedRevision=当前 revision；条件 invalidated 旧 revision + revision+1。
- requestId 幂等：同 payload 返回原 revision；不同 payload 409。
- 事务内复查 Day 状态和截止时间。
- 提交后发 SSE 聚合进度。
- `GET /api/games/:gameId/submissions` 仅自己的历史，分页。

**测试**

- 首次/修改/revision。
- requestId 幂等/payload 冲突。
- expectedRevision 冲突。
- 两个并发修改只有一个成功。
- 截止/暂停/LOCKED/非当前 Day。
- 非参与者 404；非注册 403。
- 自己的历史隔离、分页。
- 复合 gameId 正确。

**完成标准**

- 幂等与并发符合设计。
- 不泄漏他人提交。

---

### P3-2-4 视图、历史、聚合与 SSE

**文件**

- `src/platform/persistent/game-view.ts`
- `src/app/api/games/[gameId]/route.ts`（扩展）
- `src/app/api/games/[gameId]/history/route.ts`
- `src/app/api/games/[gameId]/stream/route.ts`（扩展）
- `src/platform/realtime/game-hub.ts`（扩展事件类型，如需）

**功能**

- 当前视图：day、aggregate、ownSubmission、projection。
- 公开历史：SETTLED report，分页；P3-2 为空。
- 聚合：`submittedCount / participantCount`，不返回身份/Submission ID/Revision ID/修改次数。
- SSE：`ready` / `game.updated` / `day.updated` / `submission.progress`；仅信号，不含 payload/state/snapshot/report 正文/身份。
- 快速游戏路由兼容：
  - `GET /api/games/:gameId` 按 Game.mode 分发；
  - `GET /api/games/:gameId/stream` 按 Game.mode 分发；
  - QUICK 响应/权限/事件保持不变；
  - PERSISTENT 非参与者 404；快速非玩家保持 403。
- 管理员公开视图已在 P3-2-2 完成。

**测试**

- 投影只含自己。
- 聚合无身份/ID/修改次数。
- 历史仅公开报告（P3-2 为空）。
- 管理员视图无 submission/state/snapshot；管理员作为参与者使用玩家投影。
- 非参与者/不存在游戏统一 404（玩家侧）。
- 快速游戏视图/SSE 兼容回归：响应结构、权限、事件不变。
- SSE 事件无秘密；长期事件不发给快速订阅者。
- 事务提交后发送。

**完成标准**

- 所有响应通过泄漏断言。
- SSE 只发信号。

---

### P3-2-5 HTTP 验收与完整验证

**文件**

- `scripts/p3-2-acceptance.mjs`
- `docs/verification/p3-2-acceptance.md`

**验收**

- 管理员创建 4 人长期游戏。
- 玩家侧非参与者/不存在游戏统一 404；快速游戏非玩家仍 403。
- 玩家首次提交、修改、requestId 幂等、expectedRevision 冲突。
- 并发提交/修改。
- 截止/暂停/恢复/锁定拒绝。
- 自己历史隔离；聚合只含计数。
- 管理员公开视图；管理员作为参与者不能看他人提交。
- 快速游戏视图/SSE 回归。
- SSE 信号。
- `npm run verify`。
- 不实现 lock/settle/rollback/调度器。

**用户准备**

- 管理员 + 注册用户；邀请码注册流程复用 P1。
- 测试数据库独立；不复制真实数据。

---

## 5. 服务函数草案

```ts
createPersistentGame(input: {
  adminId: string;
  gameType: string;
  participants: Array<{ userId: string; seat?: number }>;
  config?: unknown;
  now?: number;
}): Promise<{
  gameId: string;
  dayNumber: number;
  opensAt: number;
  closesAt: number;
  participantCount: number;
}>;
```

```ts
getCurrentDay(gameId: string): Promise<GameDay>;
pauseDay(input: { gameId; dayNumber; adminId; now }): Promise<DayView>;
resumeDay(input: { gameId; dayNumber; adminId; now }): Promise<DayView>;
```

```ts
submit(input: {
  gameId: string;
  userId: string;
  dayNumber: number;
  requestId: string;
  expectedRevision: number;
  payload: unknown;
  now?: number;
}): Promise<{
  submissionId: string;
  revisionId: string;
  revision: number;
  submittedAt: number;
}>;
```

```ts
getGameView(gameId: string, viewerId: string): Promise<PersistentGameView>;
getOwnSubmissionHistory(...): Promise<...>;
getPublicHistory(...): Promise<...>;
```

具体返回类型在实现时定义 DTO；不得返回 Prisma 原始对象。

---

## 6. 事务边界

| 操作 | 事务 |
| --- | --- |
| 创建 Game/参与者/Day #1/审计 | 单事务 |
| 首次/修改 Submission | 单事务 |
| 暂停/恢复 Day/审计 | 单事务 |
| 读取视图/历史 | 只读，无事务 |
| SSE 发布 | 事务提交后 |

禁止：

- 事务内发 SSE。
- 事务内调用限流器（事务前）。
- 事务内读 Snapshot/结算。
- 事务内做长时间游戏计算。

---

## 7. 权限与错误

- `requireAdmin`：创建、暂停/恢复、管理员公开视图。
- `requireRegistered`：长期游戏玩家。
- `requireGamePlayer`：当前视图、提交、自己的历史。
- 玩家侧长期游戏私有接口：游戏不存在或非参与者统一 404，避免枚举。
- 快速游戏既有接口保持 P2-A 的非玩家 403 行为。
- 管理员作为玩家：普通投影；不能通过管理 API 看他人提交。
- 不实现秘密审计。
- 错误码见设计文档 §10.5。

---

## 8. 限流建议

| 操作 | 建议 |
| --- | --- |
| 管理员创建 | 5/小时/管理员 |
| 管理员游戏列表 | 60/分钟/管理员 |
| 暂停/恢复 | 20/分钟/管理员 |
| 提交 | 10/10 秒/用户/game |
| 自己的历史 | 60/分钟/用户 |
| 当前视图 | 120/分钟/用户 |
| 公开历史 | 60/分钟/用户 |
| SSE | 复用现有每用户 2/每 game 上限 |

具体阈值实现时复查；不引入新依赖。

---

## 9. 测试计划

### 单元/集成

- 创建服务：校验、事务、回滚、Day 时间。
- Day 服务：当前 Day、暂停/恢复、截止、状态拒绝。
- Submission：首次/修订/幂等/并发/截止/暂停/锁定/非当前。
- 视图/历史：投影隔离、聚合、管理员公开视图。
- SSE：只发信号。

### 回归

- 现有 82 项测试全部通过。
- P1/P2/P3-1 行为不变。
- `npm run verify` 通过。

### 独立验收

- 真实 HTTP + 独立数据库。
- 管理员 + 注册玩家。
- 并发/幂等/权限/截止/暂停恢复。
- 不测试 lock/settle（P3-3）。

---

## 10. 验收标准

- [ ] 创建 API/服务完成；参与者固定；事务回滚；创建接口不宣称强幂等。
- [ ] 当前 Day 查询唯一。
- [ ] OPEN ↔ PAUSED 暂停/恢复时间正确；LOCKED 只读/拒绝提交。
- [ ] Submission 首次/修订；requestId 幂等；expectedRevision 并发保护。
- [ ] 截止/暂停/锁定拒绝。
- [ ] 玩家投影与自己的历史隔离。
- [ ] 聚合仅计数；管理员公开视图无秘密；管理员参与者使用玩家投影。
- [ ] 玩家侧非参与者 404；快速游戏非玩家 403 不变。
- [ ] 快速游戏视图/SSE 兼容回归通过。
- [ ] SSE 只发信号，无身份/ID/秘密。
- [ ] 无 GameSnapshot 读取/返回。
- [ ] 无 lock/preview/settle/rollback/调度器。
- [ ] 82+ 测试通过；`npm run verify` 通过。
- [ ] 不修改 P2-B；不 commit/push。

---

## 11. 风险与待确认

已确认且不再作为开放项：

- 管理员分配参与者，无邀请接受流程。
- 创建接口不强幂等；前端防重复、超时先查询；审计不替代幂等。
- OPEN 只在 `opensAt <= now < closesAt` 暂停；LOCKED 暂停/恢复留 P3-3。
- P3-2 公开历史为空；SSE 新增 `day.updated`/`submission.progress`，只发信号。
- 管理员公开视图正式保留；玩家侧非参与者统一 404。
- 周期配置由定义默认值 + 服务端校验；最终固化到 Game/Day。
- 管理员作为参与者使用玩家投影；公开聚合不含身份/ID。

剩余风险：

1. **快速游戏兼容性**：`GET /api/games/:gameId` 与 `/stream` 必须按 mode 分支；QUICK 响应/权限/SSE 不变，P0 回归测试。
2. **创建幂等**：无持久化 request ID；前端不得把禁用按钮当强幂等。
3. **周期时间**：`firstDayOpensAt` 必须显式时区偏移；后续 Day 由结算事务写入，不按 dayNumber 推算。
4. **DST/时区**：不假设每天 24 小时；最终 Day 存 UTC 绝对时间。
5. **管理员参与者**：自动化测试证明管理员不能通过管理 API 查看他人 Submission。
6. **SSE 事件**：禁止身份/Submission ID/Revision ID/修改次数；只发信号。
7. **限流**：创建、提交、查询、暂停/恢复分别配置，数值实现时校准。
8. **无 Schema 变更**：若实现发现必须新增字段，停止并报告迁移方案。
9. **LOCKED 读路径**：P3-2 不实现 LOCKED 暂停/恢复；测试不构造生产状态。
10. **公开历史为空**：P3-2 无 settle；P3-3 接报告。

---

## 12. 明确不做

- lock / preview / settle。
- rollback。
- SETTLING 启动恢复。
- 自动 lock / 自动 settle / onDeadline 持久任务。
- 邀请接受/自助加入。
- 长期游戏具体规则。
- 长期游戏 UI。
- 秘密审计。
- 修改 P2-B。
- commit / push。

---

## 13. 已确认决策

1. 管理员分配参与者，不实现邀请接受流程。
2. P3-2 只实现 OPEN ↔ PAUSED；LOCKED 只读/拒绝提交，暂停恢复留 P3-3。
3. `GET /api/admin/games/:id` 为正式管理公开视图；玩家侧历史仅公开报告。
4. 创建接口不保证强幂等；前端防重复，超时先查询。
5. OPEN 只在 `opensAt <= now < closesAt` 暂停；未开始/已截止拒绝。
6. 玩家侧非参与者统一 404；快速游戏保持 403。
7. 快速游戏视图/SSE 按 Game.mode 分发，响应/权限/事件不得改变。
8. 周期配置由定义默认值 + 服务端校验；最终固化到 Game/Day。
9. 公开聚合仅 `submittedCount/participantCount`；管理员参与者使用玩家投影。
10. 不新增 Schema migration；不实现 lock/settle/rollback/调度器/UI。
