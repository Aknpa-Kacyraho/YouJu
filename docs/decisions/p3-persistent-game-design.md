# P3 长期游戏架构设计提案（修订 v2）

> 状态：**P3-1 已实施，等待负责人审查；P3-2 未开始**
> 日期：2026-11-24
> 范围：长期游戏引擎、`GameDay`、`Submission`、`SubmissionRevision`、`GameSnapshot`、截止时间、结算与故障恢复
> 不包含：P3 代码实现、密令/群岛完整玩法、`GameAction.events` 事件溯源、自动匹配、排行榜、观战

---

## 0. 已确认的决策

### 0.1 核心设计决策

1. **截止时间方案 A**
   - `closesAt` 到达后拒绝新提交。
   - GameDay 保持 `OPEN`，等待管理员手动 lock 和 settle。
   - 不自动 lock，不自动 settle。

2. **提交允许多次修订**
   - 截止前允许修改。
   - 每次修改保留独立 revision 记录，只有最新有效版本参与结算。
   - lock 后禁止修改。
   - 并发修改必须保护，不能覆盖较新版本。

3. **缺席玩家默认无行动**
   - 平台不沿用上一周期指令。
   - 游戏规则层可以定义额外处理，但必须在规则文档写明。

4. **回滚只允许最近一个已结算 Day**
   - 如果下一周期已有有效 Submission，默认禁止直接回滚。
   - 暂不实现级联撤销。
   - 回滚必须验证快照、`settleAttemptId`、revision 和后续周期状态，并写管理员审计。

5. **长期游戏由管理员创建**
   - 不通过普通 Room Lobby 创建。
   - 玩家加入方式另行设计；P3-1 不实现邀请 API。

6. **历史记录**
   - 所有玩家可查看公开日报告。
   - 玩家只能查看自己的 Submission 与 revision 历史。
   - 管理员默认使用公开视图；秘密内容审计另设权限边界。

7. **不增加 `Game.currentDayNumber`**
   - 当前 Day 通过 `GameDay` 查询。
   - 必须保证每个 Game 最多只有一个有效当前 Day。
   - 使用 SQLite 部分唯一索引保证。

### 0.2 补充确认

- 暂停期间冻结剩余提交时间；恢复后顺延 `closesAt`。
  - `OPEN` 暂停时记录冻结的剩余时间。
  - `OPEN` 恢复时重新计算 `closesAt`。
  - `LOCKED` 暂停不涉及提交期限。
  - P3-1 只建立必要字段，不实现暂停服务。
- 长期游戏采用邀请制加入。
  - 管理员创建游戏并确定参与人数。
  - 参与者身份与 seat 持久化。
  - 开始后禁止增加参与者。
  - P3-1 不实现邀请 API。
- 周期配置由具体游戏定义提供默认规则。
  - 包含 `totalDays`、`submissionDuration`、`timezone`、`firstDayOpensAt`。
  - 每个 GameDay 保存实际 `opensAt`、`closesAt`。
  - 不通过 Day 编号直接推算实际时间。
- `GameSnapshot` 在 P3 MVP 阶段完整保留，不自动清理，不设固定保留期限。
- 公开聚合提交进度：`submittedCount / participantCount`。
  - 不公开已提交玩家身份、未提交玩家身份、修改次数或提交内容。

### 0.3 状态机规则

- `OPEN` / `LOCKED` 可以暂停。
- `SETTLING` 不允许暂停。
- `SETTLING` 失败或进程中断后恢复为 `LOCKED`。
- `SETTLED` 不允许普通暂停。
- `PAUSED` 必须保留 `pausedFrom`，恢复回原状态。

---

## 1. 目标与边界

P3 要让一局游戏能够：

- 跨越多个游戏日（周期）。
- 接受玩家在期限内的提交，并允许服务器重启后恢复。
- 由管理员在安全边界内锁定、预览、结算。
- 每周期只结算一次；失败可重试，崩溃可恢复。
- 结算结果确定；同一 seed + 同一组提交得到同一结果。
- 不向玩家泄漏其他玩家的提交或隐藏状态。

保留：

- 快速游戏继续使用现有 `act` 管线与 `GameAction`。
- 长期游戏使用独立的 `Submission` + `GameDay` + `settle` 管线。
- 不把 `GameAction` 改造成通用事件溯源。
- 不引入 Redis、消息队列或微服务；单进程 + SQLite。

---

## 2. 两条生命周期并存

```text
快速游戏：
Room LOBBY → IN_GAME
  └─ POST Action → 立即校验 → 更新 Game → SSE → 继续/结束

长期游戏：
Admin 创建 Game + 参与者
  └─ GameDay #1 OPEN
       ├─ 玩家 Submission（可修订）
       ├─ 管理员 lock → LOCKED
       ├─ 管理员 preview → 只读预览 + previewHash
       ├─ 管理员 settle → SETTLING → 计算 → SETTLED
       └─ 创建 GameDay #2 OPEN（或 Game FINISHED）
```

两者共享 Game、GamePlayer、注册表、确定性 RNG、JSON 校验、投影、SSE 形态、错误码、权限、限流、日志、审计。

两者不共享 Action/Submission 管线。

### 2.1 参与者

- **复用 `GamePlayer` 作为长期游戏参与者名单。**
  - `gameId`、`userId`、`seat`、`displayName`、`isAnonymous` 已满足需求。
  - `(gameId, userId)` 与 `(gameId, seat)` 唯一。
- 参与者名单在创建游戏时持久化；开始后禁止增加。
- Submission 通过 `gamePlayerId` 关联合法参与者，而不是只关联 User。
- 快速游戏与长期游戏都不物理删除用户。

---

## 3. 状态机

### 3.1 Game

```text
ACTIVE ──settle 产生 outcome──► FINISHED
```

- `Game.status` 仍为 `ACTIVE | FINISHED`。
- 暂停是 GameDay 的状态，不把 Game 改成 `PAUSED`。
- 不增加 `Game.currentDayNumber`。

### 3.2 GameDay 状态转换表

| 当前状态 | 目标状态 | 操作者 | 允许条件 | 副作用 / 说明 |
| --- | --- | --- | --- | --- |
| `OPEN` | `LOCKED` | ADMIN | 未暂停；可早于或晚于 closesAt | 固定 `settlementSeed`，写 `lockedAt/lockedById`，审计 `DAY_LOCKED` |
| `OPEN` | `PAUSED` | ADMIN | 未暂停 | `pausedFrom=OPEN`；保存剩余提交时间，审计 `DAY_PAUSED` |
| `LOCKED` | `PAUSED` | ADMIN | 未暂停 | `pausedFrom=LOCKED`；不涉及提交期限，审计 `DAY_PAUSED` |
| `PAUSED` | `pausedFrom` | ADMIN | `pausedFrom` 为 OPEN/LOCKED | 恢复原状态；若 OPEN，按冻结剩余时间重算 closesAt，审计 `DAY_RESUMED` |
| `LOCKED` | `SETTLING` | ADMIN | previewHash 有效；无进行中 attempt | 写 `settleAttemptId/settleStartedAt/settledById`，审计 `SETTLE_BEGIN` |
| `SETTLING` | `SETTLED` | ADMIN/SYSTEM | attemptId、revision、previewHash 校验通过 | 快照、Game 更新、day report、下一天或结束，审计 `SETTLE_APPLIED` |
| `SETTLING` | `LOCKED` | SYSTEM/ADMIN | 失败或启动发现中断 | 写 `settleError`，保留 seed，审计 `SETTLE_FAILED`/`SETTLE_INTERRUPTED` |
| `SETTLED` | `LOCKED` | ADMIN | 最近已结算 Day；后续无有效 Submission；快照/attempt/revision 校验通过 | 恢复快照，清理公开报告，审计 `ROLLBACK_APPLIED` |
| `SETTLING` | `PAUSED` | — | **禁止** | 409 |
| `SETTLED` | `PAUSED` | — | **禁止普通暂停** | 409；只能走回滚 |
| `SETTLED` | `OPEN` | — | **禁止** | 新周期由结算创建 |
| `OPEN/LOCKED` | `SETTLED` | — | **禁止跳过 SETTLING** | 409 |

补充：

- `(gameId, dayNumber)` 唯一。
- 同一 game 最多一个未完成、未作废的 Day。
- `SETTLING` 独占；不可提交、不可暂停。
- 所有状态变更写 `AdminAuditLog`，提交后发 SSE。

### 3.3 当前 Day 唯一性

当前 Day 定义：

```text
status != SETTLED AND voidedAt IS NULL
```

SQLite 部分唯一索引：

```sql
CREATE UNIQUE INDEX "GameDay_active_game_key"
ON "GameDay" ("gameId")
WHERE "status" <> 'SETTLED' AND "voidedAt" IS NULL;
```

- `SETTLED` 不计入当前 Day。
- `voidedAt` 非空的 Day 不计入当前 Day。
- 创建下一天必须在同一事务内先更新当前 Day 为 `SETTLED`，再插入新 Day，避免索引冲突。

---

## 4. 数据模型

### 4.1 GameDay

职责：**周期边界、截止时间、暂停冻结、结算状态、公开报告**。

```prisma
enum DayStatus {
  OPEN
  LOCKED
  SETTLING
  SETTLED
  PAUSED
}

model GameDay {
  id               String    @id @default(cuid())
  gameId           String
  game             Game      @relation(fields: [gameId], references: [id], onDelete: Cascade)
  dayNumber        Int
  status           DayStatus @default(OPEN)

  opensAt          DateTime?
  closesAt         DateTime?
  lockedAt         DateTime?
  lockedById       String?
  lockedBy         User?     @relation("DayLocker", fields: [lockedById], references: [id])

  pausedFrom       DayStatus?
  pausedAt         DateTime?
  pausedById       String?
  pausedBy         User?     @relation("DayPauser", fields: [pausedById], references: [id])
  pausedRemainingMs Int?     // OPEN 暂停时冻结的剩余提交时间

  settleAttemptId  String?   @unique
  settlementSeed   String?
  previewHash      String?
  previewedAt      DateTime?
  settleStartedAt  DateTime?
  settledAt        DateTime?
  settledById      String?
  settledBy        User?     @relation("DaySettler", fields: [settledById], references: [id])
  settledRevision  Int?
  report           Json?
  settleError      String?
  interruptedAt    DateTime?
  rolledBackAt     DateTime?
  voidedAt         DateTime?

  createdAt        DateTime  @default(now())
  submissions      Submission[]

  @@unique([gameId, dayNumber])
  @@index([status, closesAt])
}
```

说明：

- `opensAt/closesAt` 是实际时间，不能从 dayNumber 推算。
- `pausedRemainingMs` 只用于 OPEN 暂停；LOCKED 暂停为 null。
- `settledRevision` 记录结算后的 Game revision，回滚校验使用。
- `voidedAt` 用于回滚时软作废空的下一周期；不改变 DayStatus。
- 所有当前 Day 查询必须过滤 `voidedAt IS NULL` 且排除 `SETTLED`。

### 4.2 Submission 与 SubmissionRevision

必须分开三类 ID：

| 概念 | 字段/表 | 说明 |
| --- | --- | --- |
| 逻辑提交 | `Submission.id` | 玩家在某个 Day 的逻辑提交，一个玩家/天最多一个 |
| revision | `SubmissionRevision.id` | 每次修改的不可变记录 |
| 幂等请求 | `SubmissionRevision.requestId` | 客户端请求幂等键，避免网络重试重复建 revision |

```prisma
model Submission {
  id           String   @id @default(cuid())
  gameId       String
  game         Game     @relation(fields: [gameId], references: [id], onDelete: Cascade)
  dayId        String
  day          GameDay  @relation(fields: [gameId, dayId], references: [gameId, id], onDelete: Cascade)
  gamePlayerId String
  gamePlayer   GamePlayer @relation(fields: [gameId, gamePlayerId], references: [gameId, id])
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  revisions    SubmissionRevision[]

  @@unique([dayId, gamePlayerId])
  @@index([dayId])
  @@index([gameId])
}

model SubmissionRevision {
  id            String    @id @default(cuid())
  submissionId  String
  submission    Submission @relation(fields: [submissionId], references: [id], onDelete: Cascade)
  revision      Int
  requestId     String
  payload       Json
  invalidatedAt DateTime?
  submittedAt   DateTime  @default(now())

  @@unique([submissionId, revision])
  @@unique([submissionId, requestId])
  @@index([submissionId, revision])
}

model GamePlayer {
  // 既有字段...
  submissions Submission[]
}
```

SQLite 部分唯一索引，保证每个逻辑提交最多一个有效 revision：

```sql
CREATE UNIQUE INDEX "SubmissionRevision_active_submission_key"
ON "SubmissionRevision" ("submissionId")
WHERE "invalidatedAt" IS NULL;
```

规则：

- 一个玩家每 Day 最多一个 `Submission`（逻辑提交）。
- 每次修改创建 `SubmissionRevision`，旧 revision 写 `invalidatedAt`。
- 旧 revision 不删除，保留历史。
- 同一 `requestId` 重试返回原 revision。
- `expectedRevision` 与当前有效 revision 不一致时 409。
- 并发修改：条件更新旧 revision + 部分唯一索引 + revision 唯一约束，不能覆盖较新版本。
- lock 后禁止新 revision。
- `GameDay` 与 `GamePlayer` 增加 `(gameId, id)` 复合唯一约束；`Submission` 通过 `(gameId, dayId)` 与 `(gameId, gamePlayerId)` 复合外键，保证 Day 与参与者属于同一 Game。

### 4.3 GameSnapshot

职责：**结算前状态快照，用于回滚与故障审计**。不用于玩家读取。

```prisma
model GameSnapshot {
  id              String      @id @default(cuid())
  gameId          String
  game            Game        @relation(fields: [gameId], references: [id], onDelete: Cascade)
  dayNumber       Int
  label           String      // before-day-N
  settleAttemptId String
  gameRevision    Int
  schemaVersion   Int
  state           Json
  status          GameStatus
  outcome         Json?
  deadlineAt      DateTime?
  phase           String?
  createdById     String
  createdBy       User        @relation("SnapshotCreator", fields: [createdById], references: [id])
  createdAt       DateTime    @default(now())

  @@unique([gameId, settleAttemptId])
  @@index([gameId, dayNumber])
  @@index([gameId, createdAt])
}
```

- `GameSnapshot` 在 P3 MVP 完整保留，不自动清理，不设固定保留期限。
- `(gameId, settleAttemptId)` 唯一。
- `label` 仅描述；同一 Day 可因不同 attempt 保留多份 Snapshot（P3-3-3 调整）。
- 不允许进入普通 API、玩家投影、公开日报告或 SSE 响应。
- P3-1 只建表，不实现服务。

---

## 5. 契约扩展

快速游戏 `GameDefinition` / `act` 保持不变。长期游戏独立契约：

```ts
export interface PersistentCycleDefaults {
  totalDays: number;
  submissionDurationMs: number;
  timezone: string;              // IANA，例如 Asia/Shanghai
  firstDayOpensAt?: string;      // ISO-8601；缺省为创建时间
}

export interface PersistentGameDefinition<TState, TView, TSubmission> {
  meta: GameMeta & { modes: readonly ["persistent"] };
  stateVersion: number;
  configSchema: z.ZodType<unknown>;
  submissionSchema: z.ZodType<TSubmission>;
  cycleDefaults: PersistentCycleDefaults;

  create(input: CreateGameInput): TState;
  validateSubmission?(
    state: TState,
    submission: TSubmission,
    ctx: SubmissionContext,
  ): GameResult<void>;

  settle(
    state: TState,
    input: SettleInput<TSubmission>,
    ctx: SettleContext,
  ): GameResult<PersistentSettleResult<TState>>;

  project(state: TState, viewer: Viewer): TView;
  projectDayReport?(
    state: TState,
    dayNumber: number,
    report: JsonObject,
    viewer: Viewer,
  ): JsonObject;

  runtimeStatus(state: TState): GameRuntimeStatus;
  migrateState?(state: unknown, fromVersion: number): TState;
}
```

```ts
interface SettleInput<TSubmission> {
  dayNumber: number;
  players: Array<{
    gamePlayerId: string;
    userId: string;
    seat: number;
    displayName: string;
    isAnonymous: boolean;
  }>;
  submissions: Array<{
    submissionId: string;
    revisionId: string;
    gamePlayerId: string;
    userId: string;
    seat: number;
    revision: number;
    payload: TSubmission;
  }>;
  missingSeats: number[];
}
```

- 平台按 `seat ASC, userId ASC` 排序。
- 缺席者进入 `missingSeats`；平台默认不生成行动。
- `settle` 纯函数，无 IO/时间/随机副作用。

```ts
interface PersistentSettleResult<TState> {
  state: TState;
  report: JsonObject;   // 公开日报告，不含秘密
  outcome?: GameOutcome;
}
```

- `report` 持久化到 `GameDay.report`，公开。
- 不写入玩家私有提交、手牌、身份等。
- `outcome` 只在游戏结束时出现。

### 5.1 周期配置

- `totalDays`、`submissionDurationMs`、`timezone`、`firstDayOpensAt` 由具体游戏定义提供默认值。
- 管理员创建游戏时使用默认值；是否允许覆盖由后续配置设计决定。
- 每个 GameDay 保存实际 `opensAt/closesAt`。
- 不能通过 dayNumber 直接推算真实时间；下一天时间由结算事务显式写入。

---

## 6. 提交与 revision 规则

### 6.1 请求

`POST /api/games/:gameId/submissions`

```json
{
  "dayNumber": 3,
  "requestId": "client-generated-uuid",
  "expectedRevision": 2,
  "payload": { "...": "game-specific" }
}
```

- `requestId`：幂等键，不是 Submission ID，也不是 revision ID。
- `expectedRevision`：当前有效 revision；首次提交为 `0`。
- 服务端生成/维护 `Submission.id` 与 `SubmissionRevision.id`。

### 6.2 服务端规则

1. Session 取 userId；通过 `GamePlayer` 取 gamePlayer/seat。
2. day 必须 `OPEN`、`voidedAt IS NULL`、`now < closesAt`。
3. 读取玩家该 day 的 `Submission`（逻辑提交）及有效 revision。
4. 校验 `currentRevision === expectedRevision`；不匹配返回 `SUBMISSION_CONFLICT`。
5. 事务内：
   - 若逻辑提交不存在，创建 `Submission`；
   - 条件更新旧有效 revision `invalidatedAt`；
   - 创建 revision+1 的 `SubmissionRevision`；
   - 唯一约束兜底。
6. 相同 `requestId` 重试：
   - 已存在且属于同一 Submission → 返回原 revision；
   - 被其他 Submission 使用 → 409；
   - day 已锁定，已存在请求仍返回原结果；新修改拒绝。
7. 事务提交后发 SSE 信号。

### 6.3 并发保护

- `(dayId, gamePlayerId)` 唯一：每个玩家每天一个逻辑提交。
- `(submissionId, revision)` 唯一。
- `(submissionId, requestId)` 唯一。
- 部分唯一索引：每个 Submission 一个有效 revision。
- `expectedRevision` 乐观并发。
- 条件更新旧 revision + 事务；冲突 409，不静默覆盖。
- lock 与提交竞争：事务内重新检查 day 状态/截止时间。

### 6.4 可见性

- 玩家可查看自己的 Submission、revision 历史、提交时间。
- 其他玩家不可见。
- 公开聚合：`submittedCount / participantCount`。
- 不公开已提交/未提交身份、修改次数或内容。

---

## 7. 结算流水线

### 7.1 Lock

- ADMIN；仅 OPEN；生成/固定 `settlementSeed`。
- 写 LOCKED/lockedAt/lockedById；审计 `DAY_LOCKED`。
- 幂等；提交后发 SSE。

### 7.2 Preview

- ADMIN；仅 LOCKED。
- 同一 `settle`、同一 seed；返回公开摘要 + `previewHash`。
- 不写 Game.state，不返回 Submission payload。
- `previewHash` 包含 gameType/gameId/dayNumber、seed、game revision/schemaVersion、排序后的提交 `(seat,userId,revision,requestId,payloadHash)`、参与者快照。
- 审计 `DAY_PREVIEWED`（只记录 hash）。

### 7.3 Begin Settle

- ADMIN；仅 LOCKED。
- 请求包含 `settleAttemptId`、`previewHash`。
- 条件更新 LOCKED → SETTLING；attemptId 唯一；审计 `SETTLE_BEGIN`。
- 重复同 attempt 返回状态；不同 attempt 409。

### 7.4 Compute

- 事务外读取 Game + 有效 revisions。
- 校验 SETTLING + attempt。
- 调用纯 `settle`，校验 previewHash。
- 不占用写事务。

### 7.5 Apply Settle

单事务：

1. 条件确认 SETTLING + attempt。
2. 条件确认 Game revision/schemaVersion。
3. 创建 GameSnapshot（旧 state、旧 revision、attempt）。
4. 更新 Game state/revision/schemaVersion/status/outcome/deadlineAt/phase。
5. 更新 day SETTLED/settledAt/settledById/settledRevision/report。
6. 未结束：先确认 day 已 SETTLED，再创建下一天 OPEN（满足当前 Day 部分唯一索引）。
7. 已结束：Game FINISHED，不创建下一天。
8. 审计 `SETTLE_APPLIED`；提交后 SSE。

### 7.6 Fail / Retry

- 失败回滚；`SETTLING → LOCKED`，写 settleError，审计 `SETTLE_FAILED`。
- 保留 seed；重试同一 seed。
- 不允许重复 begin。

### 7.7 Crash Recovery

- 启动扫描 SETTLING。
- apply 已提交则已是 SETTLED；否则恢复 LOCKED + interruptedAt + 审计。
- 不自动重算/应用；管理员重新 preview/settle。

---

## 8. 截止时间与 `onDeadline`

- 方案 A 已确认：`closesAt` 到达后拒绝新提交，GameDay 保持 OPEN，管理员手动 lock/settle。
- `closesAt` UTC；UI Asia/Shanghai。
- 服务器时间权威。
- 不自动 lock，不自动 settle。
- `onDeadline` 只用于快速游戏阶段截止；长期结算不依赖它。
- P3 不实现自动调度器。

---

## 9. 暂停与恢复

- OPEN / LOCKED 可暂停；SETTLING / SETTLED 不可普通暂停。
- PAUSED 保存 `pausedFrom`、pausedAt/pausedById。
- OPEN 暂停：
  - 记录 `pausedRemainingMs = max(0, closesAt - now)`；
  - 恢复时 `closesAt = now + pausedRemainingMs`；
  - 清空暂停字段。
- LOCKED 暂停不涉及提交期限，`pausedRemainingMs=null`；恢复回 LOCKED。
- P3-1 只建字段，不实现服务。
- 恢复与暂停均写审计。

---

## 10. 回滚限制

- 只回滚最近一个已结算 Day。
- 下一周期已有有效 Submission → `ROLLBACK_NOT_ALLOWED`。
- 暂不实现级联撤销。
- 验证：
  1. ADMIN；
  2. day SETTLED 且为最高已结算；
  3. snapshot(`before-day-N`) 存在；
  4. `snapshot.settleAttemptId === day.settleAttemptId`；
  5. `snapshot.gameRevision` 与记录一致；
  6. `game.revision === day.settledRevision`；
  7. 后续 day 状态：不存在，或仅为空的 OPEN（无有效 Submission、无 lock/settle 痕迹）。
- 空下一周期可在同一事务标记 `voidedAt`，不删除行，不撤销提交。
- 恢复 Game 快照；day → LOCKED，清空 settled 字段/公开报告/attempt；保留当天有效 Submission，管理员可重新 preview/settle。
- 审计 `ROLLBACK_APPLIED`。
- 禁止：后续有效 Submission、后续已 lock/settle/暂停、非最近 day、快照/attempt/revision 不匹配。

---

## 11. 权限边界

| 操作者 | 允许 | 禁止 |
| --- | --- | --- |
| 玩家 | 提交/修改自己的 Submission；查看自己的 revision；查看公开报告；玩家投影 | 查看他人提交/秘密；lock/settle/pause/rollback；伪造 userId/seat |
| 管理员 | 创建长期游戏；lock/preview/settle/pause/resume/rollback；公开预览/报告 | 查看完整 state、原始 Submission、Snapshot.state；绕过审计；模拟玩家获取秘密 |
| 管理员且玩家 | 使用普通玩家投影 | 通过管理员接口获得额外秘密 |
| 系统启动恢复 | SETTLING → LOCKED + 审计 | 自动应用结算、创建下一天、读取秘密 |
| 调度器 | P3 不启用 | 自动 lock/settle |
| Room 房主 | 不参与长期游戏创建/推进 | 通过 Room 创建长期游戏 |

禁止项：

- 审计不得记录 Submission payload、完整 state、秘密。
- SSE 只发版本/状态信号，不发报告正文/提交内容。
- 长期游戏邀请制；开始后禁止增加参与者。

---

## 12. 投影与历史

### 12.1 当前视图

长期游戏当前视图包含：

- 元数据、current day、day 状态、opensAt/closesAt；
- 自己的 Submission/revision/提交时间；
- 聚合 `submittedCount / participantCount`；
- 公开阶段/截止时间；
- `project(state, viewer)`。

不返回：

- 他人 Submission/revision/提交时间；
- 他人隐藏状态；
- `Game.state`；
- 原始 Submission；
- `GameSnapshot.state`。

### 12.2 历史

- 公开日报告：所有玩家可读，来自 `GameDay.report`。
- 自己的 Submission/revision：仅本人。
- 管理员默认公开视图；秘密审计另设权限边界。
- 不提供逐玩家历史秘密视图（P3 MVP）。
- 如未来增加，必须服务端按 viewer 投影快照，绝不返回原始 state。

### 12.3 聚合进度

- 仅 `submittedCount / participantCount`。
- 不公开已提交/未提交身份、修改次数、内容。

---

## 13. API 草案

### 玩家

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/games/:gameId` | 当前投影 |
| POST | `/api/games/:gameId/submissions` | 提交/修订 |
| GET | `/api/games/:gameId/submissions` | 仅自己的 Submission/revision |
| GET | `/api/games/:gameId/history` | 公开日报告分页 |
| GET | `/api/games/:gameId/stream` | SSE 信号 |

### 管理员

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/admin/games` | 创建长期游戏 |
| POST | `/api/admin/games/:id/days/:n/lock` | OPEN→LOCKED |
| POST | `/api/admin/games/:id/days/:n/preview` | 预览 + previewHash |
| POST | `/api/admin/games/:id/days/:n/settle` | begin+compute+apply |
| POST | `/api/admin/games/:id/days/:n/pause` | OPEN/LOCKED→PAUSED |
| POST | `/api/admin/games/:id/days/:n/resume` | PAUSED→pausedFrom |
| POST | `/api/admin/games/:id/days/:n/rollback` | SETTLED→LOCKED（受限制） |

P3-1 不实现这些 API。

---

## 14. 错误码草案

| code | HTTP | 场景 |
| --- | --- | --- |
| `DAY_NOT_OPEN` | 409 | 非 OPEN 提交 |
| `SUBMISSION_CLOSED` | 409 | 已过 closesAt |
| `SUBMISSION_LOCKED` | 409 | 已 LOCKED/SETTLING/SETTLED/PAUSED |
| `SUBMISSION_CONFLICT` | 409 | expectedRevision 不匹配/requestId 冲突 |
| `STALE_PREVIEW` | 409 | previewHash 不匹配 |
| `SETTLE_IN_PROGRESS` | 409 | 已有 SETTLING attempt |
| `SETTLE_ATTEMPT_CONFLICT` | 409 | 不同 attemptId |
| `DAY_NOT_LOCKED` | 409 | preview/settle 状态不对 |
| `GAME_REVISION_CONFLICT` | 409 | apply 时 revision 已变 |
| `ROLLBACK_NOT_ALLOWED` | 409 | 后续有效提交/非最近 day/校验失败 |
| `GAME_FINISHED` | 409 | 已结束 |

---

## 15. 测试计划

### 规则/契约

- 固定 seed 的 settle 重放一致。
- 提交排序与对象键顺序无关。
- 缺席玩家默认无行动。
- 投影泄漏：当前视图、自己的历史、公开报告、管理员预览。
- 状态版本迁移。

### 状态机/集成

- lock 幂等/并发。
- expectedRevision、requestId 幂等、部分唯一索引。
- previewHash、attempt 重复、apply 失败回滚。
- 启动恢复 SETTLING→LOCKED + 审计。
- 下一天创建顺序满足当前 Day 唯一索引。
- 暂停冻结/顺延字段（服务在 P3-2 后测试）。
- 回滚最近 day、后续有效提交拒绝、空 day void。
- 审计与 SSE 提交后发送。

---

## 16. P3-1 实施计划

P3-1 只做 Schema + 长期契约 + 注册表 + 内部夹具 + 数据约束/投影/确定性纯测试。

详细计划：`docs/decisions/p3-1-implementation-plan.md`

---

## 17. 仍未确认的问题

1. 管理员创建长期游戏后的邀请/加入方式（管理员添加、邀请码或分享链接）。
2. 是否允许管理员覆盖游戏定义的周期默认值。
3. `GameSnapshot` P3 MVP 完整保留；P4/后续的清理策略待定。
4. 是否默认公开 `submittedCount / participantCount`（本设计采用默认公开聚合）。
5. 是否需要逐玩家历史投影（P3 MVP 不需要）。
6. 长期游戏创建后是否允许修改参与者名单（开始后禁止；开始前是否允许待定）。

---

## 18. 结论

P3 的核心是建立一套可恢复、可审计、幂等、确定性的长期游戏状态机：

- `GameDay` 管周期、期限、暂停冻结与结算状态；
- `Submission` 管逻辑提交，`SubmissionRevision` 管不可变 revision；
- `GameSnapshot` 管结算前状态与回滚；
- 管理员 lock/preview/begin/compute/apply/fail 分阶段；
- 截止时间方案 A：只拒绝提交，不自动 lock/settle；
- 数据库是唯一真相，启动恢复不自动应用未完成结算；
- 投影、历史与聚合进度默认最小暴露。

在负责人审查本修订版及 P3-1 计划前，不实现 P3 代码。
