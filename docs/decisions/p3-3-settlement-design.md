# P3-3 长期游戏结算架构设计

> 状态：**P3 长期游戏结算系统已正式验收（2026-11-24）；P4 进入规划阶段，尚未实施**
> 日期：2026-11-24
> 依赖：P3-1 数据模型/契约、P3-2 创建/Day/Submission/投影/SSE
> 范围：LOCK、PREVIEW、SETTLE、ROLLBACK、RECOVERY、公开日报告
> 不包含：具体群岛规则、长期游戏 UI、自动调度器、P3-3 之外的功能

---

## 1. 目标

P3-3 要建立长期游戏的结算闭环：

```text
OPEN
  ├─ 管理员 lock → LOCKED
  │    ├─ 管理员 preview → previewHash（游戏业务状态只读）
  │    └─ 管理员 settle → SETTLING → 计算 → SETTLED
  │         └─ 未结束：创建下一天 OPEN
  └─ pause / resume（P3-2 已实现 OPEN 暂停；P3-3 扩展 LOCKED）

SETTLING ──失败/进程中断──► LOCKED
SETTLED ──管理员 rollback──► LOCKED（仅最近已结算 Day）
```

要求：

- 同一 Day 最多结算一次。
- 预览与正式结算使用同一 seed、同一规则函数。
- 计算在事务外，应用在短事务内。
- 任一步失败不留下半结算状态。
- 进程重启不自动应用未完成结算。
- 公开日报告不泄漏秘密。
- 管理员操作全部审计。

---

## 2. 状态机

```text
OPEN ───lock───► LOCKED ───beginSettle───► SETTLING ───applySettle───► SETTLED
  │                 │                          │
  │                 │                          └──fail/recovery──► LOCKED
  │                 │
  ├───pause─────────┘
  │
  ▼
PAUSED ──resume──► pausedFrom

SETTLED ──rollback──► LOCKED
```

- 上图的 `pause` 同时来自 `OPEN` 和 `LOCKED`；`SETTLING` **绝对不能暂停**。
- `SETTLING` 只有 fail/recovery 回到 `LOCKED`。
- `SETTLED` 不可普通暂停，只能按 rollback 处理。
- `PAUSED` 通过 `pausedFrom` 恢复原状态。

| 转换 | 操作者 | 条件 | 副作用 |
| --- | --- | --- | --- |
| OPEN → LOCKED | ADMIN | 当前 Day；OPEN | 固定 `settlementSeed`、lockedAt/By、审计 |
| OPEN → PAUSED | ADMIN | 当前 Day；OPEN；`opensAt <= now < closesAt` | 冻结提交剩余时间、审计 |
| LOCKED → PAUSED | ADMIN | 当前 Day；LOCKED | `pausedFrom=LOCKED`；不涉及提交期限；审计 |
| PAUSED → pausedFrom | ADMIN | pausedFrom 为 OPEN/LOCKED | 恢复原状态；OPEN 按剩余时间重算 closesAt；审计 |
| LOCKED → SETTLING | ADMIN | previewHash 有效、无 attempt | attemptId/startedAt/By、审计 |
| SETTLING → SETTLED | ADMIN/SYSTEM | attempt/revision/preview 校验通过 | Snapshot、Game、Day、下一天/结束、审计 |
| SETTLING → LOCKED | SYSTEM/ADMIN | 失败或启动恢复 | settleError、清 attempt、保留 seed、审计 |
| SETTLED → LOCKED | ADMIN | 最近已结算 Day、后续无有效提交、下一 Day 未进入不可逆结算流程、快照校验 | 恢复快照、void 空下一天、审计 |
| SETTLING → PAUSED | — | **禁止** | 409 |
| SETTLED → PAUSED | — | **禁止普通暂停** | 409 |
| OPEN → SETTLED | — | **禁止跳过 LOCK/SETTLING** | 409 |

---

## 3. 权限与审计

### 3.1 权限

- LOCK、PREVIEW、SETTLE、ROLLBACK：仅 ADMIN。
- 暂停/恢复：仅 ADMIN；P3-3 扩展 LOCKED 暂停/恢复。
- LOCKED 暂停期间只允许 RESUME/只读查看；拒绝 PREVIEW、BEGIN SETTLE、ROLLBACK。
- SETTLING 绝对不可暂停；SETTLED 不可普通暂停。
- 管理员如果是参与者，仍只能通过玩家身份查看自己的 Submission；结算/预览只返回公开摘要。
- 玩家不能触发或读取内部结算数据。

### 3.2 审计

必须写 `AdminAuditLog`：

| action | 时机 |
| --- | --- |
| `DAY_LOCKED` | OPEN → LOCKED |
| `DAY_PREVIEWED` | 预览成功（记录 previewHash、revision；不记录 payload） |
| `SETTLE_BEGIN` | LOCKED → SETTLING |
| `SETTLE_APPLIED` | SETTLED 事务提交后（可同事务写） |
| `SETTLE_FAILED` | SETTLING → LOCKED |
| `SETTLE_INTERRUPTED` | 启动恢复 SETTLING → LOCKED |
| `ROLLBACK_APPLIED` | SETTLED → LOCKED |
| `DAY_PAUSED` / `DAY_RESUMED` | LOCKED 暂停/恢复 |

审计 detail 只允许：gameId、dayNumber、attemptId、previewHash、revision、结果/错误码。禁止 payload、完整 state、Snapshot state、玩家秘密。

- `ROLLBACK_APPLIED` 的 actor 必须是当前请求认证的 ADMIN Session；不得用 `lockedById` 或游戏创建者替代。
- `SETTLE_INTERRUPTED` 是系统恢复操作，使用明确的 SYSTEM actor（不可登录的系统账号），不得伪装成管理员或游戏创建者。
- 审计写入与对应事务同提交；审计失败则整个操作回滚。

---

## 4. LOCK

`POST /api/admin/games/:gameId/days/:dayNumber/lock`

- 仅 ADMIN；当前 Day；`OPEN` 且未处于 PAUSED。
- 生成并保存 `settlementSeed`（服务端 `crypto.randomUUID()`，不返回、不写日志）。
- 写 `lockedAt`、`lockedById`，状态 LOCKED。
- 事务提交后发 `day.updated(LOCKED)`。
- 幂等：已 LOCKED 返回当前 Day；PAUSED/SETTLING/SETTLED 409（PAUSED 需先 RESUME）。
- 锁定后不再接受 Submission；P3-2 已拒绝。
- 不自动 lock；仍由管理员手动触发。

**结算输入快照**：LOCKED 后，Day 的有效 Submission 集合固定。除非 rollback 回 LOCKED 后重试，否则不再变化。

---

## 5. PREVIEW

`POST /api/admin/games/:gameId/days/:dayNumber/preview`

- 仅 ADMIN；仅 LOCKED，且 Day 未处于 PAUSED。
- 读取 Game state/revision/schemaVersion、`Game.config.rulesVersion` 固化规则版本、当前 Day、有效 Submission、GamePlayer。
- 结算时的规则定义必须与固化版本一致；注册表当前最新版本不得替代它。
- 若固化值缺失、注册表无该定义、或 `rulesVersion`/`stateVersion` 与 Game 记录不匹配 → `GAME_VERSION_UNSUPPORTED`，拒绝预览。
- 调用与正式结算**同一个** `settle`、同一个 `settlementSeed`。
- 计算 `previewHash`，保存 `previewHash`/`previewedAt`，写 `DAY_PREVIEWED` 审计。
- **游戏业务状态只读**：
  - 不修改 `Game.state`、`Game.revision`、`Game.schemaVersion`；
  - 不修改 Submission/Revision；
  - 不修改 GameDay 结算状态；
  - 不创建 Snapshot。
- 允许写：`GameDay.previewHash`、`previewedAt`、管理员审计记录。
- 不返回 Submission payload、完整 state、Snapshot。
- 相同输入（state、seed、规则版本、有效 Submission 集合）必须产生相同 `previewHash`。
- 重复 preview 允许；最新 hash 覆盖 Day 上的 previewHash；apply 会重新计算并验证。
- LOCKED 暂停期间不允许 PREVIEW。

### 5.1 previewHash 规范化

至少包含：

```text
gameType + gameId + dayNumber
game revision / schemaVersion
rulesVersion（Game.config 固化值；创建时写入，不使用注册表最新值）
settlementSeed
settlementNow（Day.lockedAt，传给 settle 的固定参考时间）
sorted submissions: seat, userId, revision, requestId, payloadHash
player seats
```

- `rulesVersion` 必须来自持久游戏定义，并在创建长期游戏时固化到 `Game.config.rulesVersion`；PREVIEW/SETTLE 只读取该固化值。P3-3-1 在 `PersistentGameDefinition` / `AnyPersistentGameDefinition` 增加必填 `rulesVersion`（正整数，无 DB migration），规则行为变化必须提升。注册表当前定义与固化值或 `stateVersion` 不匹配时返回 `GAME_VERSION_UNSUPPORTED`，不得静默升级。
- 使用 SHA-256 + 稳定 JSON 规范化（键排序、数组顺序确定）。
- Submission 集合必须由 `seat ASC, userId ASC` 稳定排序，不依赖数据库自然顺序。
- 不把 payload/secret 放入 hash 之外的响应。
- 正式 apply 重新计算；状态、规则版本、seed 或 Submission 集合任一变化 → `STALE_PREVIEW`。

---

## 6. SETTLE

建议分三段，但 HTTP 可以一个入口内部执行：

### 6.1 Begin

`POST /api/admin/games/:gameId/days/:dayNumber/settle`

请求：

```json
{
  "settleAttemptId": "admin-generated-uuid",
  "previewHash": "sha256..."
}
```

- 先按 `settleAttemptId` 检查是否已有 attempt：
  - 同 attempt 且 SETTLING：返回进行中，不重新计算；
  - 同 attempt 且 SETTLED：返回已有报告/结果（幂等）；
  - 不同 attempt 且 Day 已 SETTLING/SETTLED：409 `SETTLE_ATTEMPT_CONFLICT`；
  - 无 attempt 且 Day 为 LOCKED 且未 PAUSED：继续。
- 仅 ADMIN；仅 LOCKED，且 Day 未处于 PAUSED。
- 事务内条件更新 `LOCKED → SETTLING`，写 attemptId/startedAt/By。
- 审计 `SETTLE_BEGIN`。
- 提交后返回 attemptId，计算在事务外。
- 不允许仅靠进程内锁；条件更新是最终并发保护。

### 6.2 Compute（事务外纯计算）

- 读取 Game state、有效 Submissions、玩家快照。
- 校验 Day 仍 SETTLING/attempt 匹配。
- 调用 `definition.settle`：
  - 纯函数；
  - 无 IO/网络/时间/随机；
  - `ctx.now` 使用 `Day.lockedAt`，使预览与正式结算使用同一参考时间；
  - 输入按 seat/userId 排序；
  - `missingSeats` 明确缺席，平台默认无行动。
- 返回 `{ state, report, outcome? }`。
- 计算 `previewHash`；与请求不一致 → `STALE_PREVIEW`（不写状态）。
- 计算失败 → failSettle。
- 不占用写事务。

### 6.3 Apply（短事务）

单事务：

1. 条件确认 Day `SETTLING` + attemptId。
2. 条件确认 Game revision/schemaVersion 与计算输入一致。
3. 创建 `GameSnapshot`：
   - label=`before-day-N`
   - `settleAttemptId`
   - `gameRevision`=旧 revision
   - state/status/outcome/deadline/phase/schemaVersion
4. 更新 Game state/revision/schemaVersion/status/outcome/deadlineAt/phase。
5. 更新 Day：`SETTLED`、settledAt/By、settledRevision、report、清空错误。
6. 未结束：
   - 同一事务**先更新 Day 为 SETTLED，再创建下一天 OPEN**；
   - 默认策略 `AFTER_SETTLEMENT`：`opensAt = apply 提交时刻`，`closesAt = opensAt + submissionDurationMs`；
   - 具体游戏定义可以提供下一周期时间策略；平台不写死所有游戏；
   - 不按 dayNumber 推算时间，不假设每天 24 小时；timezone 仅用于展示/规则配置。
7. 结束：Game FINISHED、finishedAt，无下一天。
8. 写 `SETTLE_APPLIED` 审计。
9. 事务提交后发 SSE。

应用阶段不做游戏规则计算；只做快照、状态写入和条件校验。

### 6.4 数据库并发保护

- `beginSettle`：条件更新 `where status=LOCKED, settleAttemptId=null`；count 必须为 1。
- `applySettle`：条件更新 `where status=SETTLING, settleAttemptId=当前 attempt`；count 必须为 1。
- `failSettle`：条件更新 `where status=SETTLING, settleAttemptId=当前 attempt`；不匹配则不覆盖。
- `recovery`：条件更新 `where status=SETTLING`；如果 apply 已提交，Day 已是 SETTLED，更新 count=0，不得回写 LOCKED。
- 同一 attempt 已 SETTLED 的重放：返回已有 Day report/Snapshot 摘要；不得创建第二份 Snapshot 或下一 Day。
- Snapshot `(gameId, settleAttemptId)` 唯一、Day `(gameId, dayNumber)` 唯一作为最终约束。
- **不得只依赖进程内锁/内存标记**；SQLite 条件更新与唯一约束是最终一致性保护。

---

## 7. 失败、重复、并发

### 7.1 Fail

- compute/apply 失败：回滚事务。
- 独立 `failSettle` 事务：条件 `SETTLING + attemptId` → `LOCKED`，写 `settleError`，清空 `settleAttemptId`（旧 attempt 记入审计），保留 `settlementSeed`。
- 审计 `SETTLE_FAILED`，至少记录旧 attemptId、失败阶段（begin/compute/apply）、错误分类；不记录 payload/state。
- 管理员可重新 preview/settle；同 seed 保持确定性。
- 不把 SETTLING 留在失败状态。
- 失败 attempt 的历史不能丢失：审计记录 attempt 开始、失败原因分类和最终结果；Snapshot 唯一约束仍按 attemptId。

### 7.2 重复请求

- 同 `settleAttemptId` 已 SETTLED：返回已有报告/结果（幂等）。
- 同 attempt 仍 SETTLING：返回进行中，不重复计算。
- 不同 attempt：409 `SETTLE_ATTEMPT_CONFLICT`。
- 重试不得创建第二个 Snapshot/下一天。
- 已 SETTLED 的 attempt 重放必须验证同一 Snapshot/报告，不重新 compute。

### 7.3 并发

- begin：条件更新 `LOCKED → SETTLING`，只有一个成功。
- apply：条件 attemptId + revision，只有一个成功。
- 两个管理员同时 settle：一个 SETTLING，另一个 409。
- lock 与 submit 竞争：lock 在事务内冻结；之后提交被拒。
- pause 与 settle：LOCKED 可 pause；SETTLING 不可 pause。
- LOCKED 处于 PAUSED 时：拒绝 PREVIEW、BEGIN SETTLE、ROLLBACK；只能 RESUME。
- 所有条件更新 count 必须为 1，否则 409/回滚。

---

## 8. RECOVERY

启动时扫描 `GameDay.status = SETTLING`：

1. 如果 apply 已提交，Day 应为 SETTLED；无需恢复，也不得覆盖。
2. 如果仍 SETTLING：
   - 使用条件更新 `SETTLING → LOCKED`；
   - 写 `interruptedAt`、`settleError="interrupted"`；
   - 清空 `settleAttemptId`（旧 attempt 记录审计）；
   - 保留 `settlementSeed`、previewHash；
   - 写 `SETTLE_INTERRUPTED` 审计。
3. 如果恢复条件更新 count=0（并发 apply 已提交），重新读取，不得覆盖 SETTLED。
4. 不自动 compute、不自动 apply、不自动创建下一天。
5. 管理员重新 preview/settle。

启动恢复必须在 HTTP 服务对外接受结算请求前完成；恢复失败要阻塞启动/告警，而不是继续服务。恢复操作与 apply 通过数据库状态和事务竞争，不依赖进程内标记。`SETTLE_INTERRUPTED` 审计使用明确的 SYSTEM actor，不使用 `lockedById` 或游戏创建者。

---

## 9. ROLLBACK

`POST /api/admin/games/:gameId/days/:dayNumber/rollback`

请求：`{ reason }`（必填，审计用）。

- 仅 ADMIN。
- 只能回滚最近一个已结算 Day。
- 下一周期已有有效 Submission：`ROLLBACK_NOT_ALLOWED`。
- 下一周期必须没有进入不可逆的结算流程（LOCKED/SETTLING/SETTLED 或已 lock）。
- 暂不实现级联撤销。
- 只允许 void 没有有效 Submission、没有不可逆结算痕迹的空 OPEN 下一 Day。

### 9.1 必须验证

1. Day SETTLED，且是最高已结算 day。
2. `GameSnapshot` 按 `(gameId, day.settleAttemptId)` 存在。
3. `snapshot.settleAttemptId === day.settleAttemptId`，且 `snapshot.dayNumber === day.dayNumber`。
4. `snapshot.gameRevision === day.settledRevision - 1`，且 `game.revision === day.settledRevision`。
5. 回滚恢复业务状态后，`Game.revision` 必须递增，不得恢复为 Snapshot 的旧 revision。
6. 后续 Day 仅为空的 OPEN（无有效 Submission、无 lock/settle 痕迹、未进入不可逆流程）；否则拒绝。
7. 下一 Day 只能设置 `voidedAt`，不删除 GameDay/Submission/Revision，不级联撤销其他数据。

### 9.2 事务

1. 读取 Snapshot（按 `gameId + day.settleAttemptId`）。
2. 条件校验 Day/Game revision、Snapshot attempt/day/revision。
3. 恢复 Game state/`schemaVersion`/status/outcome/deadlineAt/phase；`Game.revision = 当前 revision + 1`，**不回退到 Snapshot 的 gameRevision**。
4. **先** void 空的下一 Day，避免与当前 Day 恢复 LOCKED 时触发“每游戏仅一个活跃 Day”部分唯一索引冲突。
5. Day → LOCKED；写 rolledBackAt；清空 settledAt/By/settledRevision/report/settleAttemptId。
6. 保留该 Day 的有效 Submission、settlementSeed、previewHash；玩家仍不可修改（LOCKED）；管理员可重新 preview/settle。
7. 空的下一天标记 `voidedAt`（软作废，不删除；不撤销提交）。
8. 关联 Room：
   - 若 Room 为 `CLOSED`，拒绝整个回滚。
   - 若 Room 因本次游戏结束为 `FINISHED`，同事务恢复为 `IN_GAME` 并递增 version。
   - 无关联 Room 时保持现有行为。
9. 写 `ROLLBACK_APPLIED` 审计（snapshot id、旧 attempt、旧 revision、新 revision、voided day、reason、roomRestored）。actor 为当前认证管理员。
10. 提交后发 SSE：day.updated、game.updated，以及 room.updated（若恢复）。
11. Game 恢复、Day 状态、空下一天作废、Room 恢复和审计在同一事务完成。

### 9.3 Snapshot 边界与身份

- `GameSnapshot` 的唯一身份是 `(gameId, settleAttemptId)`。
- `label` 只是描述性字段，不再承担唯一身份；同一 Day 可因不同 attempt 产生多份 Snapshot。
- `(gameId, dayNumber, label)` 不再唯一；历史 Snapshot 不覆盖、不删除。
- ROLLBACK 必须通过 Day 当前的 `settleAttemptId` 精确引用对应 Snapshot。
- `GameSnapshot.state` 只在结算/回滚事务内部读取。
- 不进入普通 API、玩家投影、公开历史、SSE、日志、错误详情。
- P3 MVP 完整保留，不自动清理。
- 管理员秘密审计不属于 P3-3 普通接口。

### 9.4 回滚后的重新结算

- ROLLBACK 会把空的下一 Day 标记 `voidedAt`，但不删除。
- 同一 Day 重新 SETTLE 时，如果 `dayNumber + 1` 已存在且是空的、已 void 的 OPEN Day，必须**复用该 Day**，清空 `voidedAt` 并写入新的 `opensAt/closesAt`，不得创建重复 dayNumber，也不得删除历史。
- 如果该 Day 已有有效 Submission、已进入 LOCKED/SETTLING/SETTLED 或存在其他不可逆痕迹，拒绝重新结算/回滚。
- 旧 attempt 的 Snapshot 保留；已有 Snapshot 的 `settleAttemptId` 不得再次用于重新结算。

---

## 10. 下一天与公开报告

### 10.1 下一天

- 只在 apply 成功且游戏未结束时创建。
- 默认 `AFTER_SETTLEMENT`：`opensAt = apply 提交时刻`；`closesAt = opensAt + submissionDurationMs`。
- 具体游戏定义可以提供下一周期时间策略；平台不写死所有长期游戏都必须在结算时刻开启下一天。
- 使用实际时间和 `submissionDurationMs`，不按 dayNumber 推算，不假设每天 24 小时；timezone 仅用于展示/规则配置。
- 当前 Day 部分唯一索引：先 SETTLED 当前 Day，再插入/复用新 Day。
- 如果 `dayNumber + 1` 已存在且是 ROLLBACK 留下的空 voided OPEN Day，重新结算必须复用它并清空 `voidedAt`。
- 若游戏结束：`Game.status=FINISHED`、finishedAt，无下一天。
- Snapshot 身份为 `(gameId, settleAttemptId)`；同日多次结算产生多份 Snapshot，label 不唯一。

### 10.2 公开日报告

- `definition.settle` 返回 `report: JsonObject`。
- `GameDay.report` 保存公开报告。
- 报告不得包含：
  - 玩家 Submission payload；
  - 其他玩家身份/秘密；
  - Snapshot/state；
  - 不必要 userId。
- `GET /api/games/:gameId/history` 已存在，只返回 SETTLED Day 的 report。
- 如需玩家特定历史视图，使用 `projectDayReport`，但必须按 viewer 投影并补泄漏测试；P3-3 MVP 可直接公开 report。

---

## 11. SSE 时机

事务提交后发送：

- `day.updated`：`{ gameId, dayNumber, status }`
- 若游戏结束：`game.updated`：`{ gameId, revision, status: "FINISHED" }`
- 可选 `game.updated` 用于 revision 变化（不包含 report 正文）。
- ROLLBACK 成功后：`day.updated(LOCKED)`、`game.updated(revision, ACTIVE)`；若关联 Room 从 FINISHED 恢复为 IN_GAME，再发 `room.updated(IN_GAME, version)`。
- 被 void 的下一 Day 不单独广播。

禁止：

- 事务内发送。
- 发送 Submission payload、Snapshot、state、内部 userId、secret。
- 发送失败/回滚前的事件。

---

## 12. SQLite 事务边界

| 阶段 | 事务 | 说明 |
| --- | --- | --- |
| LOCK | 短事务 | 状态 + seed + 审计 |
| PREVIEW | 游戏状态只读；短事务写 hash/审计 | 计算在事务外；previewHash/previewedAt/审计可单独短事务写 |
| BEGIN | 短事务 | LOCKED→SETTLING + attempt |
| COMPUTE | 无事务 | 纯函数、可能较慢 |
| APPLY | 短事务 | 快照 + Game + Day + 下一天 + 审计 |
| FAIL | 短事务 | SETTLING→LOCKED |
| ROLLBACK | 短事务 | 校验 + 恢复 + void + 审计 |

- 不在事务内做长时间 `settle` 计算。
- 不在事务内发 SSE、调用限流器或网络。
- 失败必须回滚到 LOCKED，不保留半结算状态。

---

## 13. API 草案

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| POST | `/api/admin/games/:gameId/days/:dayNumber/lock` | ADMIN | OPEN→LOCKED |
| POST | `/api/admin/games/:gameId/days/:dayNumber/preview` | ADMIN | 预览 + previewHash |
| POST | `/api/admin/games/:gameId/days/:dayNumber/settle` | ADMIN | attemptId + previewHash → SETTLED |
| POST | `/api/admin/games/:gameId/days/:dayNumber/rollback` | ADMIN | 最近 SETTLED→LOCKED |
| POST | `/api/admin/games/:gameId/days/:dayNumber/pause` | ADMIN | OPEN/LOCKED→PAUSED |
| POST | `/api/admin/games/:gameId/days/:dayNumber/resume` | ADMIN | PAUSED→pausedFrom |

错误码复用/新增：

- `DAY_NOT_LOCKED`
- `STALE_PREVIEW`
- `SETTLE_IN_PROGRESS`
- `SETTLE_ATTEMPT_CONFLICT`
- `GAME_REVISION_CONFLICT`
- `ROLLBACK_NOT_ALLOWED`
- `SETTLE_FAILED`

---

## 14. 测试计划

- lock 幂等/并发；seed 固定；LOCKED 后提交集合冻结。
- preview 不改 Game.state/revision/schemaVersion、Submission、Day 状态，不建 Snapshot；仅写 hash/previewedAt/审计。
- previewHash 稳定；revision/schemaVersion/rulesVersion/seed/lockedAt/Submission Revision 集合变化 → hash 变化。
- settle 成功：Snapshot、Game revision、Day report、下一天/结束；下一天 opensAt 为 apply 时刻。
- 并发 begin 只有一个成功；不同 attempt 409。
- 同 attempt 重试幂等；不重复 Snapshot/下一天。
- previewHash 过期/不一致 → 409，无写入。
- 计算/apply 失败 → LOCKED，审计，无半状态；失败 attempt 可审计追踪。
- 启动恢复 SETTLING→LOCKED，不自动应用；已 SETTLED 不被覆盖。
- rollback 最近 Day；有后续有效 Submission 或不可逆结算痕迹拒绝；空下一天 void；快照/revision/attempt 校验。
- rollback 后重新结算同一 Day：复用 voided 空下一 Day，Snapshot 按 attempt 保留多份，revision 单调递增。
- 同日多次结算的 Snapshot 唯一性由 `(gameId, settleAttemptId)` 保证，label 不唯一。
- LOCKED pause/resume；PAUSED 拒绝 PREVIEW/SETTLE/ROLLBACK；SETTLING/SETTLED 暂停拒绝。
- 公开 report 无秘密；历史接口只读 settled report。
- SSE 只在提交后发送；失败不发。
- 管理员权限、审计、错误详情无秘密。
- QUICK 行为回归；不依赖进程内锁的并发测试。

---

## 15. 已确认与剩余事项

已确认：

1. 下一 Day 默认 `AFTER_SETTLEMENT`；具体游戏可定义自己的周期策略。
2. Rollback 允许 void 无有效 Submission、无不可逆结算痕迹的空 OPEN 下一 Day；不删除历史。
3. `previewHash` 持久化到 `GameDay.previewHash`，绑定 game/revision/schemaVersion/rulesVersion/seed/`lockedAt` 参考时间/稳定排序的有效 Submission Revision 集合。
4. 失败后清空当前 `settleAttemptId`，保留 seed 和审计历史，允许新 attempt。
5. LOCKED 暂停/恢复在 P3-3-3 实现；SETTLING 不可暂停。
6. P3-3 MVP 只使用公开 `report`，暂不实现 `projectDayReport`。
7. LOCKED 暂停期间只读查看允许；PREVIEW、BEGIN SETTLE、ROLLBACK 拒绝。
8. P3-3-1 在持久游戏定义中增加必填 `rulesVersion`，并在创建时固化到 `Game.config.rulesVersion`；previewHash 必须绑定；无 DB migration。
9. 注册表当前定义与固化值或 `stateVersion` 不匹配时，返回 `GAME_VERSION_UNSUPPORTED`，拒绝结算。
10. ROLLBACK 恢复业务状态但 `Game.revision` 递增，不倒退；回滚事务内完成 Game、Day、空下一天和审计。
11. Snapshot 身份改为 `(gameId, settleAttemptId)`；label 仅描述；同一 Day 可保留多份 Snapshot。
12. ROLLBACK 后重新结算复用已 void 的空下一 Day，不创建重复 dayNumber，不删除历史。
13. ROLLBACK actor 必须是当前认证管理员；RECOVERY 使用 SYSTEM actor。
14. 关联 Room 在 ROLLBACK 时：FINISHED → IN_GAME；CLOSED 拒绝；Room 更新与 Game/Day/审计同事务，提交后 SSE。

剩余实现细节：

- `rulesVersion` 的初始值与未来升级纪律（规则变更必须提升；P3-3-1 契约调整）。
- 具体游戏下一周期策略的契约扩展方式。
- Snapshot/报告保留策略（P3 MVP 完整保留，后续清理另设计）。

---

## 16. 结论

P3-3 以 `LOCK → PREVIEW → BEGIN → COMPUTE → APPLY → SETTLED` 为主线：

- 事务外纯计算，事务内只做条件写入；
- attemptId 幂等、seed 固定、previewHash 校验；
- 失败/中断回到 LOCKED，不自动应用；
- 快照只用于内部回滚；
- 公开报告和 SSE 只暴露公开信息；
- 所有管理员操作审计。

本设计已按架构审查意见修订：修正状态图、明确 PREVIEW 游戏状态只读语义、补充 SETTLING 并发与恢复的数据库条件更新规则。在负责人最终审查通过前，不写 P3-3 代码。
