# P3-3 实施计划：结算、回滚与恢复

> 状态：**P3-3 已正式验收（2026-11-24）；P4 进入规划阶段，尚未实施**
> 日期：2026-11-24
> 设计：`docs/decisions/p3-3-settlement-design.md`
> 依赖：P3-1 Schema/契约、P3-2 创建/Day/Submission/视图/SSE
> 范围：LOCK、PREVIEW、SETTLE、ROLLBACK、RECOVERY、公开报告
> 不包含：群岛具体规则、长期 UI、自动调度器、P3-3 之外功能

---

## 1. 目标

P3-3 在现有长期游戏服务层上增加：

- 管理员手动 LOCK、PREVIEW、SETTLE。
- attemptId 幂等、previewHash 校验、固定 settlementSeed。
- 结算前 Snapshot、结算后公开报告、下一天/游戏结束。
- 失败/进程中断恢复到 LOCKED。
- 最近已结算 Day 的受限回滚。
- LOCKED 的暂停/恢复。
- 完整审计与 SSE 提交后通知。

**不新增 Schema migration**；P3-1 已有 `GameDay`/`GameSnapshot` 字段。若实施中发现必须新增字段，停止并报告迁移方案。

### 1.1 强制实现约束（最终审查追加）

1. **`rulesVersion` 必须随 Game 实例固定**
   - 创建长期游戏时，把当时游戏定义的 `rulesVersion` 写入 `Game.config.rulesVersion`。
   - PREVIEW、SETTLE、以及 rollback 后的重新结算，只读取这个固化值。
   - 不得在结算时直接读取游戏注册表中当前最新的 `rulesVersion`。
   - 固定值缺失、注册表已无该游戏定义、或固化值与当前定义的 `rulesVersion`/`stateVersion` 不匹配时，返回 `GAME_VERSION_UNSUPPORTED`，拒绝结算，不得静默使用新规则。
   - `rulesVersion` 是持久游戏定义的必填正整数；规则行为变化必须提升。

2. **ROLLBACK 不得让 `Game.revision` 倒退**
   - 回滚前置条件：`game.revision === day.settledRevision`。
   - 恢复 Snapshot 中的 `Game.state`、`status`、`outcome`、`deadlineAt`、`phase`、`schemaVersion` 等业务字段。
   - `Game.revision` 使用当前值递增，不恢复为 Snapshot 保存的旧 revision。
   - Game 恢复、Day 状态更新、空下一天作废和审计记录必须在同一事务完成。
   - revision 保持单调递增，避免旧请求或旧状态被乐观并发检查误判为有效。

### 1.2 Snapshot 身份调整（P3-3-3 migration）

- 现有唯一索引 `(gameId, dayNumber, label)` 会阻止同一 Day 在 rollback 后重新结算。
- 调整为目标结构：
  - 保留 `(gameId, settleAttemptId)` 唯一。
  - 删除 `(gameId, dayNumber, label)` 唯一。
  - 增加非唯一索引 `(gameId, dayNumber)` 供历史查询。
- `label` 仅描述；同一 Day 不同 attempt 可有多份 Snapshot。
- ROLLBACK 按 Day 当前 `settleAttemptId` 精确引用 Snapshot。
- 迁移只删除一个唯一索引并新增普通索引，不删除 Snapshot 数据，可前滚。
- 迁移文件：`prisma/migrations/<timestamp>_p3_3_snapshot_attempt_identity/migration.sql`。
- Prisma schema 同步移除 `@@unique([gameId, dayNumber, label])`，增加 `@@index([gameId, dayNumber])`。
- 如果实施时发现 SQLite 不支持该迁移或存在数据冲突，先停止并报告。

### 1.3 ROLLBACK 后重新结算

- ROLLBACK 将空的下一 Day 设置 `voidedAt`，不删除。
- 重新结算同一 Day 时，如果 `dayNumber + 1` 已存在且是空的 voided OPEN Day：
  - 复用该 Day；
  - 清空 `voidedAt`；
  - 写入新的 `opensAt/closesAt`；
  - 不创建重复 dayNumber。
- 如果该 Day 有有效 Submission、已 lock/settle 或存在其他不可逆痕迹，拒绝。
- 旧 attempt 的 Snapshot 保留；同一 attempt 不能在 rollback 后再次使用。

---

## 2. 阶段拆分

| 阶段 | 实施内容 | 核心验收 |
| --- | --- | --- |
| P3-3-1 | LOCK + PREVIEW | 提交集合冻结、seed 固定、previewHash 确定性 |
| P3-3-2 | SETTLE begin/compute/apply | attempt 幂等、Snapshot 原子性、下一 Day 创建 |
| P3-3-3 | RECOVERY + ROLLBACK + LOCKED 暂停恢复 | 中断恢复、最近 Day 限制、历史完整性 |
| P3-3-4 | 端到端验收 | 权限、秘密隔离、公开报告、SSE、QUICK 回归 |

### P3-3-1：LOCK + PREVIEW

**目标**

- `POST .../lock`：OPEN→LOCKED，生成并保存 settlementSeed，冻结有效 Submission 集合。
- `POST .../preview`：LOCKED 计算，生成 previewHash；游戏业务状态只读。
- 管理员权限/审计。
- 预览响应只含公开摘要。
- LOCKED 处于 PAUSED 时拒绝 PREVIEW。

**文件**

```text
src/platform/persistent/settlement/lock.ts
src/platform/persistent/settlement/preview.ts
src/platform/persistent/settlement/preview-hash.ts
src/platform/persistent/settlement/rules-version.ts
src/games/persistent-contract.ts（增加必填 rulesVersion，无 DB migration）
src/games/persistent-fixture/definition.ts（rulesVersion = 1）
src/app/api/admin/games/[gameId]/days/[dayNumber]/lock/route.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/preview/route.ts
```

**关键逻辑**

- lock 事务：条件 `OPEN→LOCKED`；生成 seed；写 lockedAt/By；审计。
- lock 幂等：已 LOCKED 返回当前 Day；并发条件更新失败返回 409，不重复写 seed/审计。
- preview：读取 Game + 有效 Submission；使用 `Game.config.rulesVersion` 固化值；调用 `definition.settle`；计算 hash；保存 `previewHash`/`previewedAt`；写 `DAY_PREVIEWED` 审计。
- preview 传给 `settle` 的 `now` 使用 `Day.lockedAt`，保证同一锁定的预览与后续正式结算输入一致。
- PREVIEW 允许写 `previewHash`、`previewedAt`、审计；**不得修改** `Game.state`、`Game.revision`、`Game.schemaVersion`、Submission/Revision、GameDay 结算状态，不创建 Snapshot。
- previewHash 绑定 `gameId`、`dayNumber`、`Game.revision`、`schemaVersion`、`rulesVersion`、`settlementSeed`、`settlementNow`（`Day.lockedAt`）、稳定排序的有效 Submission Revision 集合、玩家座位。
- P3-3-1 在持久游戏定义增加必填 `rulesVersion`（正整数），`definePersistentGame` 校验；创建时写入 `Game.config.rulesVersion`；规则行为变化必须提升；无 DB migration。
- 注册表当前定义与固化值不匹配、或 `stateVersion` 与 `Game.schemaVersion` 不匹配 → `GAME_VERSION_UNSUPPORTED`。
- 相同输入必须产生相同 hash；Submission 按 `seat ASC, userId ASC` 排序。
- 不自动 lock。

**测试**

- lock 幂等/并发；提交集合在 LOCKED 后冻结。
- seed 固定；重复 lock 不改变 seed；并发 lock 只产生一条 `DAY_LOCKED` 审计。
- `Game.config.rulesVersion` 在创建时固化；preview 不读取注册表最新版本。
- rulesVersion 缺失/不匹配 → `GAME_VERSION_UNSUPPORTED`。
- preview 不改 Game.revision/state/schemaVersion、Submission、Day 结算状态，不创建 Snapshot。
- preview 只额外写 `previewHash`/`previewedAt`/审计。
- 同输入 hash 稳定；revision、schemaVersion、rulesVersion、seed、lockedAt、Submission Revision 集合任一变化 → hash 变化。
- `definePersistentGame` 拒绝缺失/非正整数 `rulesVersion`。
- 管理员参与者仍只能看公开预览。
- 非 ADMIN 403；审计 `DAY_LOCKED` / `DAY_PREVIEWED`。
- LOCKED PAUSED 时 PREVIEW 409。
- SSE 只在 lock 提交后发。

**验收**

- 提交集合冻结、seed 固定、previewHash 确定性；`rulesVersion` 固化与不兼容拒绝；LOCK/PREVIEW API 无秘密。

---

### P3-3-2：SETTLE + Snapshot + 下一天/结束

**目标**

- begin：LOCKED→SETTLING，attemptId。
- compute：事务外 `definition.settle`。
- apply：短事务写 Snapshot、Game、Day、下一天/结束、审计。
- 同 attempt 幂等；previewHash 校验；失败回 LOCKED。

**文件**

```text
src/platform/persistent/settlement/settle.ts
src/platform/persistent/settlement/apply.ts
src/platform/persistent/settlement/fail.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/settle/route.ts
```

**关键逻辑**

- begin 条件更新 `where status=LOCKED, settleAttemptId=null` → SETTLING；只有 count=1 成功；attemptId 唯一。
- compute 不占事务；输入按 seat/userId 排序；missingSeats 默认无行动。
- apply：
  1. 条件校验 `status=SETTLING + 当前 attemptId`、Game revision/schemaVersion、previewHash；
  2. 创建 Snapshot（before-day-N，`(gameId, settleAttemptId)` 唯一）；
  3. 更新 Game state/revision/status/outcome/deadline/phase；
  4. Day SETTLED + report + settledRevision + settledAt/By；
  5. 未结束：先 SETTLED Day，再创建下一天 OPEN；默认 `AFTER_SETTLEMENT`，`opensAt = apply 提交时刻`，`closesAt = opensAt + submissionDurationMs`；
  6. 结束：Game FINISHED，无下一天；
  7. 写 `SETTLE_APPLIED` 审计。
- 同 attempt 已 SETTLED 的重放返回已有结果，不重新 compute，不创建第二份 Snapshot/下一天。
- 不同 attempt 不能应用同一 SETTLING Day（409）。
- fail 条件更新 `where status=SETTLING, settleAttemptId=当前 attempt` → LOCKED；写 error、清 attempt、保留 seed、审计 `SETTLE_FAILED`。
- **不得依赖进程内锁**；SQLite 条件更新与唯一约束是最终并发保护。
- 事务提交后 SSE `day.updated`/`game.updated`。

**测试**

- 成功结算：Game revision+1、Snapshot、report、下一天；下一天 opensAt 为 apply 时刻。
- outcome → Game FINISHED，无下一天。
- 两个并发 begin：一个成功，一个 409；不产生两个 attempt。
- 同 attempt 重试不重复 Snapshot/下一天；返回已有结果。
- 不同 attempt 409；不覆盖 SETTLING。
- stale previewHash / revision / schemaVersion 409，无写入。
- 计算/apply 失败：恢复 LOCKED，无半状态；失败 attempt 可从审计追踪。
- 失败不发 SSE；成功提交后才发。
- 结算输入排序确定；固定 seed 重放一致。
- 事务提交后、恢复并发：恢复不得覆盖已 SETTLED 的 Day。
- 公开 report 无秘密。
- 管理员权限/审计。

**验收**

- attempt 幂等、Snapshot 原子性、下一 Day 创建正确；失败可重试；公开报告生成。

---

### P3-3-3：RECOVERY + ROLLBACK + LOCKED pause/resume

**目标**

- 启动扫描 SETTLING→LOCKED，审计，不自动应用。
- 最近已结算 Day 回滚：验证 Snapshot/attempt/revision/后续状态。
- 空下一天 void；有有效 Submission 拒绝。
- LOCKED 暂停/恢复（P3-2 已做 OPEN）。
- LOCKED PAUSED 时拒绝 PREVIEW / BEGIN SETTLE / ROLLBACK。

**文件**

```text
src/platform/persistent/settlement/recovery.ts
src/platform/persistent/settlement/rollback.ts
src/platform/persistent/day-service.ts（扩展 LOCKED pause/resume）
src/instrumentation.ts（启动时 ensureDatabaseConfigured + recovery）
src/app/api/admin/games/[gameId]/days/[dayNumber]/rollback/route.ts
prisma/schema.prisma（Snapshot 唯一身份调整）
prisma/migrations/<timestamp>_p3_3_snapshot_attempt_identity/migration.sql
```

**关键逻辑**

- 启动恢复：启动时先设置数据库连接参数，再扫描 `SETTLING`；条件更新 `SETTLING→LOCKED`；`settleError=interrupted`、`interruptedAt`、清 attempt、审计；count=0 时重新读取，不得覆盖已 SETTLED；恢复失败阻塞启动；`SETTLE_INTERRUPTED` 使用明确的 SYSTEM actor。
- Snapshot 身份：`(gameId, settleAttemptId)` 唯一；label 不唯一；同日多份 Snapshot 保留；ROLLBACK 按 Day 当前 attempt 精确引用。
- rollback：
  - ADMIN；actor 必须来自当前认证管理员 Session，禁止 fallback；
  - 最近 SETTLED；Snapshot 按 attempt 存在且 dayNumber 匹配；
  - `snapshot.gameRevision === day.settledRevision - 1`；`game.revision === day.settledRevision`；
  - 下一 Day 无有效 Submission，且未进入不可逆结算流程（未 lock/SETTLING/SETTLED）；
  - **先** void 空 OPEN 下一 Day，再恢复当前 Day 为 LOCKED，避免活跃 Day 唯一索引冲突；
  - 只 void 空 OPEN 下一 Day，保留 GameDay/Submission/Revision；
  - 恢复 snapshot state/schemaVersion/status/outcome/deadline/phase；`Game.revision = 当前 revision + 1`，绝不回退；
  - Day → LOCKED，清 settled 字段/report/attempt，写 rolledBackAt；
  - 关联 Room：`CLOSED` 拒绝；`FINISHED` → `IN_GAME` 并递增 version；无 Room 不变；
  - Game、Room、Day、空下一 Day、审计在同一事务；
  - 审计 `ROLLBACK_APPLIED` 的 actor 为当前管理员。
- 重新结算：
  - 如果 `dayNumber + 1` 已存在且为空 voided OPEN Day，复用该行，清空 `voidedAt`，写入新的 opensAt/closesAt；
  - 不创建重复 dayNumber；不删除历史；
  - 旧 attempt Snapshot 保留，已有 Snapshot 的 attempt 不得复用。
- LOCKED pause/resume：pausedFrom=LOCKED，不涉及提交期限；PAUSED 期间拒绝 PREVIEW/SETTLE/ROLLBACK。
- SETTLING/SETTLED 不普通暂停。
- 恢复与 apply 通过数据库状态和事务竞争，不依赖进程内标记。

**测试**

- 启动恢复：模拟 SETTLING，恢复 LOCKED + 审计；不自动执行 settle。
- 恢复审计 actor 是 SYSTEM，不借用 lockedBy/游戏创建者。
- 恢复条件更新 count=0（已 SETTLED）时不覆盖，不产生重复审计/下一天。
- apply 与 recovery 并发：要么已 SETTLED + Snapshot，要么 LOCKED + 无 Snapshot，不得混合。
- rollback 成功：快照恢复、Day LOCKED、空 next day voided，历史保留；下一 Day 先 void 再恢复 Day。
- rollback 审计 actor 等于当前管理员；缺失 actor 时拒绝且无部分写入。
- 关联 Room FINISHED → IN_GAME，事务提交后发 room.updated。
- 关联 Room CLOSED 拒绝 rollback，无部分写入、无 SSE。
- 有后续有效 Submission 拒绝；rollback 与新提交并发不产生半状态。
- 下一 Day 已 lock / SETTLING / SETTLED 拒绝。
- snapshot/dayNumber/attempt/revision 不匹配拒绝。
- 非最近 Day 拒绝。
- 回滚后重新 preview/settle 成功；复用 voided 下一 Day，不创建重复 dayNumber。
- 同日多 attempt 产生多份 Snapshot，旧 Snapshot 保留。
- LOCKED pause/resume；PAUSED 拒绝 PREVIEW/SETTLE/ROLLBACK；SETTLING/SETTLED 拒绝暂停。
- 审计/SSE。

**验收**

- 中断恢复不自动应用、不覆盖已提交结果；最近 Day 限制与历史完整性；LOCKED 暂停语义正确；Snapshot 身份迁移可应用。

---

### P3-3-4：端到端验收与公开报告

**目标**

- 汇总 P3-3 HTTP/权限/泄漏/并发验收。
- 公开日报告历史有数据。
- QUICK/PERSISTENT 回归。
- 文档/验收报告。

**测试**

- 管理员创建→提交→lock→preview→settle→下一天。
- 第二个 Day 重复。
- 结束游戏。
- 失败/中断/重试。
- 回滚与关联 Room 恢复。
- 真实服务器重启 E2E：
  1. 启动生产服务器；
  2. 制造持久化 SETTLING；
  3. 停止服务器；
  4. 重新启动；
  5. 验证恢复在对外请求前完成；
  6. Day 回到 LOCKED，seed/previewHash 保留；
  7. 已 SETTLED Day 不受影响；
  8. 恢复失败时启动被阻止。
- 玩家历史/公开报告；无 Snapshot。
- SSE 事件顺序。
- QUICK 回归。
- 非 ADMIN/非参与者权限。
- `npm run verify`。

**验收**

- 权限、秘密隔离、公开报告、SSE 与 QUICK 回归全部通过；文档更新；不 commit/push。

---

## 3. 服务函数草案

```ts
lockDay({ gameId, dayNumber, adminId, now }): Promise<DayView>;
previewDay({ gameId, dayNumber, adminId }): Promise<{
  previewHash: string;
  revision: number;
  report: JsonObject;
  outcome: GameOutcome | null;
}>;
beginSettle({ gameId, dayNumber, adminId, attemptId, previewHash }): Promise<...>;
applySettle(...): Promise<...>;
failSettle(...): Promise<void>;
rollbackDay({ gameId, dayNumber, adminId, reason, now }): Promise<DayView>;
recoverSettlingDays(): Promise<number>;
```

- 所有函数只从 Session/DB 取身份。
- `settle` 纯函数在事务外调用。
- 不返回 state/Snapshot。
- 不把 payload 写入审计/日志/错误。

---

## 4. 事务边界

| 操作 | 事务 |
| --- | --- |
| lock | 短事务 |
| preview | 读取；hash 保存可短事务 |
| begin | 短事务 |
| compute | 无事务 |
| apply | 短事务（Snapshot + Game + Day + next + audit） |
| fail | 短事务 |
| recovery | 启动短事务 |
| rollback | 短事务 |

禁止事务内 SSE、网络、长计算、限流器。

### 4.1 数据库条件更新

| 操作 | 条件更新 |
| --- | --- |
| lock | `status=OPEN` → `LOCKED`；count=1 |
| begin | `status=LOCKED, settleAttemptId=null` → `SETTLING`；count=1 |
| apply | `status=SETTLING, settleAttemptId=attempt` → `SETTLED`；count=1 |
| fail | `status=SETTLING, settleAttemptId=attempt` → `LOCKED`；count=1 |
| recovery | `status=SETTLING` → `LOCKED`；count=0 时不覆盖 |
| rollback | `Day=SETTLED + game.revision=settledRevision` → `LOCKED`；count=1 |

- 所有条件更新 count 不为 1 时返回 409 或安全退出，不继续写后续数据。
- Snapshot `(gameId, settleAttemptId)` 唯一、Day `(gameId, dayNumber)` 唯一、当前 Day 部分唯一索引是最终兜底。
- **禁止仅依赖进程内锁/内存标记**；重启、并发请求和启动恢复都必须以数据库状态为准。

---

## 5. API

| 方法 | 路径 | 权限 |
| --- | --- | --- |
| POST | `/api/admin/games/:gameId/days/:dayNumber/lock` | ADMIN |
| POST | `/api/admin/games/:gameId/days/:dayNumber/preview` | ADMIN |
| POST | `/api/admin/games/:gameId/days/:dayNumber/settle` | ADMIN |
| POST | `/api/admin/games/:gameId/days/:dayNumber/rollback` | ADMIN |
| POST pause/resume | 现有路径 + LOCKED 支持 | ADMIN |

Settle body：

```json
{
  "settleAttemptId": "admin-generated-uuid",
  "previewHash": "sha256..."
}
```

错误码：

- `DAY_NOT_LOCKED`
- `STALE_PREVIEW`
- `SETTLE_IN_PROGRESS`
- `SETTLE_ATTEMPT_CONFLICT`
- `GAME_REVISION_CONFLICT`
- `ROLLBACK_NOT_ALLOWED`
- `SETTLE_FAILED`

---

## 6. 测试与验收

### 分阶段验收

| 阶段 | 必须通过 |
| --- | --- |
| P3-3-1 | LOCK 后提交集合冻结；seed 幂等；PREVIEW 不改业务状态；hash 稳定且绑定 revision/schemaVersion/rulesVersion/seed/Submission 集合；PAUSED 拒绝；非 ADMIN 403；审计 |
| P3-3-2 | 并发 begin 仅一个成功；apply 条件更新；Snapshot 原子；同 attempt 重放返回已有结果；不同 attempt 409；stale 409；失败回 LOCKED；下一天/结束正确；SSE 提交后 |
| P3-3-3 | 启动恢复不自动应用、不覆盖已 SETTLED；rollback 仅最近 Day、空下一 Day、历史保留；LOCKED pause/resume；PAUSED 拒绝 PREVIEW/SETTLE/ROLLBACK |
| P3-3-4 | 管理员+玩家 HTTP 验收；权限矩阵；秘密隔离；公开报告；SSE 顺序；QUICK 回归；`npm run verify` |

### 单元/集成

- previewHash 规范化/稳定性。
- settle 输入排序/确定性。
- 公开 report 泄漏断言。
- Snapshot 唯一/attempt 唯一。
- lock/preview/settle 并发。
- fail/recovery/rollback。
- 审计/SSE。
- 历史接口有报告后只返回公开报告。

### 回归

- P1/P2/P3-1/P3-2/P3-3-1/P3-3-2 现有 138 项测试保持通过。
- QUICK 视图/SSE/act 不变。
- 不新增 Schema migration。
- `npm run verify`。

### 验收

- P3-3 HTTP 验收（管理员+注册玩家）。
- 管理员/玩家权限矩阵。
- 跨玩家泄漏、Snapshot 边界、错误详情。
- 文档 `docs/verification/p3-3-acceptance.md`。

---

## 7. 风险

1. `previewHash` 规范化错误会导致合法预览被拒或 stale 未检出；需要固定算法测试。`rulesVersion` 未随规则变更提升会让旧预览错误通过，必须有契约校验与测试。
2. apply 事务内创建下一天顺序错误会触发当前 Day 部分唯一索引；必须先 SETTLED 再插入。
3. 失败后 attempt 清理不彻底会阻塞重试；需测试。
4. 启动恢复若在 HTTP 服务前未完成，可能接受新 settle；需启动顺序。
5. rollback 后续有效 Submission 判断必须使用有效 revision，不是逻辑 Submission 存在。
6. `GameSnapshot.state` 秘密可能误入日志/错误；需泄漏测试。
7. 事务外 compute 读取的 state/revision 可能在 apply 前变化；apply 条件校验必须 409。
8. 公开 report 可能包含游戏规则秘密；需要游戏规则/契约责任与测试。
9. 不新增 Schema；若发现字段不足，先停止报告。
10. P3-3 不实现自动 lock/settle，避免与现有规则冲突。

---

## 8. 实施前置

- P3-2 已通过总体验收。
- P1-AUTH 已通过。
- P3-3 设计审查通过。
- P3-3-1、P3-3-2 已通过架构验收。
- P3-3-3 已通过验收。
- P3-3-4 最终端到端已自验通过，等待最终验收；P4 未开始。
- 当前仍不 commit/push。
- 不修改 P2-B。

---

## 9. 审查请求

P3-3-4 最终端到端已自验通过，请最终验收：

1. 真实生产服务器重启 E2E：SETTLING 持久化、恢复在对外服务前完成、seed/preview 保留、SETTLED 不受影响、失败注入阻止服务。
2. 管理员/玩家 HTTP E2E：权限、秘密隔离、LOCK/PREVIEW/SETTLE、回滚重结算、LOCKED 暂停、公开历史、SSE 刷新。
3. HTTP E2E 52/52、真实重启 E2E 17/17、Vitest 141/141。
4. `npm run verify` 通过，migration 可应用，QUICK 回归通过。
5. 是否确认 P3-3 最终验收并进入 P4 准备。

当前未新增未说明的 migration、不修改 P2-B、不 commit/push；P4 尚未开始。
