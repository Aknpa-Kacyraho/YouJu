# P3-3-3 验收报告：RECOVERY、ROLLBACK、LOCKED 暂停与 Snapshot 身份

> 日期：2026-11-24
> 状态：**P3-3-3 已通过验收；P3-3-4 已通过最终验收；P3 正式完成；未 commit/push**
> 范围：SETTLING 启动恢复、ROLLBACK、LOCKED pause/resume、Snapshot 唯一身份调整、回滚后重新结算
> 不包含：P3-3-4 端到端验收、长期游戏 UI、完整密令/群岛玩法

---

## 1. Snapshot 身份调整

P3-3-2 的 `(gameId, dayNumber, label)` 唯一约束会阻止同一 Day 在 rollback 后重新结算。

本轮 migration：

```text
20261124120000_p3_3_snapshot_attempt_identity
- DROP INDEX GameSnapshot_gameId_dayNumber_label_key
- CREATE INDEX GameSnapshot_gameId_dayNumber_idx (non-unique)
```

调整后：

- `(gameId, settleAttemptId)` 仍是唯一身份。
- `label` 仅描述，不承担唯一性。
- 同一 Day 可保留多份 Snapshot。
- ROLLBACK 通过 Day 当前 `settleAttemptId` 精确引用 Snapshot。
- 历史 Snapshot 不覆盖、不删除。

迁移只删除唯一索引并新增普通索引，不删除数据。

### 1.1 审计归属修正

- `ROLLBACK_APPLIED` 的 actor 直接使用当前请求认证管理员的 Session 身份。
- 不再使用 `lockedById` 或游戏创建者作为回滚 actor。
- 回滚事务内先 `requireActiveAdmin`；actor 缺失/非管理员时整个事务失败。
- `SETTLE_INTERRUPTED` 是系统操作，使用固定 SYSTEM actor：
  - `id="system"`、`name="SYSTEM"`、`status=SUSPENDED`，不可登录。
  - 审计 detail 标记 `actorType: "SYSTEM"`。
  - 不再借用 `lockedById` 或游戏创建者。

### 1.2 Game / Room 生命周期对称

- `applySettle` 游戏结束时：关联 Room `IN_GAME → FINISHED`。
- `rollbackDay`：
  - 关联 Room 为 `FINISHED`：同事务 `FINISHED → IN_GAME`，version+1。
  - 关联 Room 为 `CLOSED`：拒绝回滚，Game/Day/Room 均不改变。
  - 无关联 Room：保持现有行为。
  - Game、Room、Day、空下一 Day、审计在同一事务。
  - 提交后才发 `day.updated`、`game.updated`、`room.updated`。
  - 回滚被拒绝时不发 SSE。

---

## 2. RECOVERY

新增 `recoverSettlingDays()`，由 `src/instrumentation.ts` 在 Node 服务启动、对外服务前执行：

1. `ensureDatabaseConfigured()`
2. 扫描 `GameDay.status = SETTLING`
3. 条件更新 `SETTLING → LOCKED`：
   - 清空 `settleAttemptId`、`settleStartedAt`、`settledAt/By/Revision`
   - 写 `interruptedAt`
   - `settleError="interrupted"`
   - 保留 `settlementSeed`、`previewHash`、`previewedAt`
4. 写 `SETTLE_INTERRUPTED` 审计：
   - actor 固定为 SYSTEM 账号（不可登录）
   - detail 包含 gameId/dayNumber/attemptId/interruptedAt/actorType=SYSTEM
5. 条件更新 count=0 时不做任何覆盖；已提交的 SETTLED 不会被改写
6. 恢复失败阻塞启动，不自动 apply、不自动创建下一 Day

`register()` 仅在 `NEXT_RUNTIME === "nodejs"` 时执行。

---

## 3. ROLLBACK

`POST /api/admin/games/:gameId/days/:dayNumber/rollback`

请求：

```json
{ "reason": "必填，<=500 字" }
```

### 3.1 前置校验

- ADMIN + 同源 + 限流。
- Day 存在、`SETTLED`、非 voided。
- 是最高已结算 Day。
- Snapshot 按 `(gameId, settleAttemptId)` 存在，dayNumber 匹配。
- `snapshot.gameRevision === day.settledRevision - 1`。
- `game.revision === day.settledRevision`。
- Snapshot 状态为 `ACTIVE`。

### 3.2 下一 Day 条件

- 最多一个活跃后续 Day。
- 必须是 `OPEN`。
- 无 `lockedAt`、`settleAttemptId`、`settledAt`。
- 无有效 Submission。
- 任一条件不满足 → `ROLLBACK_NOT_ALLOWED`。

### 3.3 事务顺序

1. 恢复 Game：
   - state/schemaVersion/status/outcome/deadlineAt/phase 来自 Snapshot
   - `Game.revision = 当前 revision + 1`，绝不回退
   - `finishedAt=null`
2. **先** void 空的下一 Day（避免活跃 Day 唯一索引冲突）
3. 再更新当前 Day：
   - `SETTLED → LOCKED`
   - 清空 settledAt/By/Revision/report/attempt
   - 写 `rolledBackAt`
   - 保留 `settlementSeed`、`previewHash`、`previewedAt`、`lockedAt`
4. 关联 Room：
   - `CLOSED` 已在事务前拒绝
   - `FINISHED → IN_GAME`，version+1
   - 无关联 Room 不变
5. 写 `ROLLBACK_APPLIED` 审计：
   - actor 必须是当前认证管理员
   - snapshotId、attemptId、旧/新 revision、voidedDayNumber、roomRestored、reason
6. 事务提交后发 SSE：
   - `day.updated(LOCKED)`
   - `game.updated(revision, ACTIVE)`
   - 若 Room 恢复：`room.updated(IN_GAME, version)`

### 3.4 回滚后重新结算

- 重新 PREVIEW 会生成基于新 Game.revision 的新 hash。
- 重新 SETTLE 时如果 `dayNumber + 1` 已存在且是空的 voided OPEN Day：
  - 复用该行
  - 清空 `voidedAt`
  - 写入新的 `opensAt/closesAt`
  - 不创建重复 dayNumber
- 不删除下一 Day 的 Submission/Revision 历史。
- 旧 Snapshot 保留；已有 Snapshot 的 attempt 不能再次使用。

---

## 4. LOCKED pause/resume

- `OPEN` / `LOCKED` 可暂停。
- `LOCKED` 暂停：
  - `pausedFrom=LOCKED`
  - `pausedRemainingMs=null`
  - 不改变 `closesAt`
- `PAUSED` 期间拒绝 PREVIEW、BEGIN SETTLE、ROLLBACK。
- `LOCKED` 恢复回 `LOCKED`，不改变 `closesAt`。
- `SETTLING` / `SETTLED` 不可普通暂停。
- 既有 `pauseOpenDay` / `resumeOpenDay` 仍只接受 OPEN，保持旧测试语义。
- 路由 `/pause`、`/resume` 使用支持 OPEN/LOCKED 的通用服务。

---

## 5. 关键文件

```text
src/platform/persistent/settlement/recovery.ts
src/platform/persistent/settlement/rollback.ts
src/platform/audit/system-actor.ts
src/instrumentation.ts
src/platform/persistent/day-service.ts（OPEN/LOCKED 暂停恢复）
src/app/api/admin/games/[gameId]/days/[dayNumber]/rollback/route.ts
src/platform/persistent/schemas.ts
src/lib/errors.ts
prisma/schema.prisma
prisma/migrations/20261124120000_p3_3_snapshot_attempt_identity/migration.sql
tests/integration/persistent-recovery-rollback.test.ts
```

为支持回滚后重新结算，`applySettle` 也增加了复用 voided 空下一 Day 的逻辑。

---

## 6. 验收覆盖

| 项目 | 结果 |
| --- | --- |
| Snapshot 迁移可应用，旧数据不删除 | 通过 |
| 同一 Day 多 attempt 多 Snapshot | 通过 |
| 恢复 SETTLING → LOCKED，保留 seed/preview | 通过 |
| 恢复审计 actor 为 SYSTEM，不使用 lockedBy/游戏创建者 | 通过 |
| 恢复不覆盖已 SETTLED | 通过 |
| 恢复重复执行不重复审计 | 通过 |
| apply 与 recovery 并发不混合状态 | 通过 |
| rollback 恢复 Snapshot 业务状态 | 通过 |
| rollback 审计 actor 等于当前管理员 | 通过 |
| rollback actor 缺失时拒绝且无部分写入 | 通过 |
| rollback 后 Game.revision 递增 | 通过 |
| rollback void 空下一 Day | 通过 |
| 关联 Room FINISHED → IN_GAME，version+1 | 通过 |
| 关联 Room CLOSED 拒绝，无部分写入/无 SSE | 通过 |
| rollback 成功提交后 room.updated | 通过 |
| 下一 Day 有有效 Submission 拒绝回滚 | 通过 |
| rollback 与新提交并发保持一致 | 通过 |
| 非最近 Settled Day 拒绝 | 通过 |
| PAUSED / revision 不匹配拒绝 | 通过 |
| 回滚后重新 preview/settle 成功 | 通过 |
| 重新结算复用 voided 下一 Day，不重复 dayNumber | 通过 |
| 旧 Snapshot 保留，旧 attempt 不能复用 | 通过 |
| 已完成游戏回滚恢复 ACTIVE | 通过 |
| LOCKED pause/resume，closesAt 不变 | 通过 |
| PAUSED 拒绝 PREVIEW/SETTLE/ROLLBACK | 通过 |
| rollback 提交后 SSE（Day LOCKED + Game ACTIVE） | 通过 |
| rollback 路由权限/同源/reason 校验 | 通过 |
| 既有 P1/P2/P3-1/P3-2/P3-3-1/P3-3-2 回归 | 通过 |

---

## 7. 验证结果

```text
Test Files  29 passed (29)
Tests       140 passed (140)
npm run verify 通过（lint + typecheck + test + build）
```

- 新增 1 个 migration（仅索引调整）。
- 未修改 P2-B 快速游戏规则或 `act` 管线。
- P3-3-4 已另行完成最终端到端验收；本报告不包含长期游戏 UI。
- 未 commit、未 push。

---

## 8. 残余风险

1. **启动钩子验证边界**：`recoverSettlingDays` 已直接测试，`instrumentation.ts` 已被生产构建编译；真实服务器重启 E2E 已在 P3-3-4 完成。
2. **Room 关联边界**：长期游戏创建不自动关联 Room；若存在关联 Room，apply/rollback 已对称处理。无 Room 时保持独立。
3. **Snapshot 保留**：同日多份 Snapshot 会持续增长；P3 MVP 不自动清理，后续需保留策略。
4. **复用的 voided 下一 Day**：其 Submission/Revision 历史保留但无效；管理员重新结算后不会复活这些提交。
5. **SYSTEM actor**：系统恢复使用不可登录的 `system` 用户行；需确保运维不删除该账号。
6. **SQLite 单实例**：recovery/rollback/apply 依赖 SQLite 条件更新和事务串行化；横向扩容前需重新设计。
7. **rollback SSE 边界**：只广播当前 Day LOCKED 与 game.updated；被 void 的下一 Day 不单独广播事件。
