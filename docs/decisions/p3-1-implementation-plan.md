# P3-1 实施计划：长期游戏 Schema 与契约

> 状态：**P3-1 已实施，等待负责人审查；未进入 P3-2**
> 日期：2026-11-24
> 对应设计：`docs/decisions/p3-persistent-game-design.md`（修订 v2）
> 范围：Schema、迁移、长期游戏契约、注册表、内部夹具、纯规则/约束测试
> 明确不包含：提交 API、管理 API、结算/恢复/暂停/回滚服务、自动调度器、群岛规则、UI

---

## 1. 目标

P3-1 只建立长期游戏地基：

1. `GameDay`、`Submission`、`SubmissionRevision`、`GameSnapshot` 数据模型与迁移。
2. 当前 Day 唯一性、Submission 有效 revision 唯一性等数据库约束。
3. `PersistentGameDefinition` 契约与 `definePersistentGame`。
4. 长期游戏注册表扩展。
5. 内部纯测试夹具。
6. Schema/约束/投影/确定性测试。
7. 确认不改变 P1/P2 快速游戏行为。

**P3-1 不实现任何 API、Service 或结算逻辑。**

---

## 2. 前置条件

- 设计修订 v2 获得负责人审查通过。
- P3-1 计划获得负责人审查通过。
- 不修改历史迁移；新增独立迁移。
- 不修改 P2-B `demo-quick`。
- 不 commit、不 push，直到负责人另行授权。

---

## 3. Schema 交付物

实际迁移（P3-1）：

```text
20261124053326_p3_persistent_engine   # GameDay / Submission / SubmissionRevision / GameSnapshot + 部分唯一索引
20261124054500_p3_submission_game_fk  # Submission 的 gameId + 复合外键 + GameDay/GamePlayer 复合唯一
```

### 3.1 新枚举

```prisma
enum DayStatus {
  OPEN
  LOCKED
  SETTLING
  SETTLED
  PAUSED
}
```

### 3.2 GameDay

关键字段：

| 字段 | 用途 |
| --- | --- |
| `gameId/dayNumber` | 唯一周期编号 |
| `status` | OPEN/LOCKED/SETTLING/SETTLED/PAUSED |
| `opensAt/closesAt` | 实际 UTC 时间；不从 dayNumber 推算 |
| `lockedAt/lockedById` | 锁定审计 |
| `pausedFrom/pausedAt/pausedById` | 暂停恢复 |
| `pausedRemainingMs` | OPEN 暂停冻结的剩余提交时间 |
| `settleAttemptId` | 结算 attempt 唯一 |
| `settlementSeed` | 固定 seed |
| `previewHash/previewedAt` | 预览校验/审计 |
| `settleStartedAt/settledAt/settledById` | 结算审计 |
| `settledRevision` | 结算后的 Game revision，回滚校验 |
| `report` | 公开日报告 |
| `settleError/interruptedAt/rolledBackAt` | 失败/恢复/回滚 |
| `voidedAt` | 软作废空的下一天，不参与当前 Day 唯一性 |

约束：

```text
UNIQUE(gameId, dayNumber)
```

SQLite 部分唯一索引：

```sql
CREATE UNIQUE INDEX "GameDay_active_game_key"
ON "GameDay" ("gameId")
WHERE "status" <> 'SETTLED' AND "voidedAt" IS NULL;
```

### 3.3 Submission + SubmissionRevision

**逻辑提交与 revision 分开。**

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
```

索引：

```sql
CREATE UNIQUE INDEX "SubmissionRevision_active_submission_key"
ON "SubmissionRevision" ("submissionId")
WHERE "invalidatedAt" IS NULL;
```

逻辑：

- `Submission.id` = 逻辑提交 ID。
- `SubmissionRevision.id` = revision ID。
- `requestId` = 幂等请求 ID。
- 每个玩家每 Day 最多一个 `Submission`。
- 每次修改一个 revision；旧的 `invalidatedAt`；只保留一个有效 revision。
- Submission 通过 `gamePlayerId` 关联合法参与者。
- `GameDay`、`GamePlayer` 增加 `(gameId,id)` 复合唯一约束；Submission 使用 `(gameId,dayId)` 与 `(gameId,gamePlayerId)` 复合外键，数据库层阻止跨 Game 关联。

### 3.4 GameSnapshot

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

> P3-3-3 已把 Snapshot 身份调整为 `(gameId, settleAttemptId)`；`label` 不再唯一，同一 Day 可保留多份 Snapshot。

- P3 MVP 完整保留，不自动清理。
- 不允许进入普通 API、玩家投影、公开日报告或 SSE。
- P3-1 只建表，不实现服务。

### 3.5 参与者

复用 `GamePlayer`：

- 已有 `gameId/userId/seat/displayName/isAnonymous/joinedAt`。
- `(gameId,userId)`、`(gameId,seat)` 唯一。
- 新增 `submissions Submission[]`。
- 不独立建表。
- 邀请制与“开始后禁止增加参与者”由 P3-2 服务实现；P3-1 只保证结构。

### 3.6 关系

`User` 新增：

- `lockedDays GameDay[] @relation("DayLocker")`
- `pausedDays GameDay[] @relation("DayPauser")`
- `settledDays GameDay[] @relation("DaySettler")`
- `gameSnapshots GameSnapshot[] @relation("SnapshotCreator")`

`Game` 新增：

- `days GameDay[]`
- `snapshots GameSnapshot[]`

`GamePlayer` 新增：

- `submissions Submission[]`

`GameDay` 新增：

- `submissions Submission[]`

**不增加**：

- `Game.currentDayNumber`
- `GameStatus.ABANDONED`
- `GameEvent` / 事件表
- 自动调度相关表

---

## 4. 契约交付物

新增 `src/games/persistent-contract.ts`：

```ts
export interface PersistentCycleDefaults {
  totalDays: number;
  submissionDurationMs: number;
  timezone: string;           // IANA
  firstDayOpensAt?: string;   // ISO-8601；缺省为创建时间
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

配套类型：

- `SettleInput<TSubmission>`：players、submissions（含 submissionId/revisionId/gamePlayerId）、missingSeats。
- `PersistentSettleResult<TState>`：state、report、可选 outcome。
- `SubmissionContext`：dayNumber、opensAt/closesAt、now。
- `AnyPersistentGameDefinition`。
- `definePersistentGame`。

校验：

- `modes` 包含且仅包含 persistent。
- `settle`、`submissionSchema`、`cycleDefaults` 必有。
- `stateVersion` 正整数。
- `totalDays` 正整数，`submissionDurationMs` 正整数，`timezone` 非空。
- 不改变快速游戏 `GameDefinition` / `act`。

---

## 5. 注册表交付物

建议新增 `src/games/persistent-registry.ts`：

- `PersistentGameRegistry`：register/get/has/list；重复 ID 拒绝。
- `registerPersistentGame` / `getPersistentGameDefinition` / `listPersistentGameDefinitions`。
- 不与快速游戏 `GameRegistry` 混用。
- 测试夹具通过环境变量 `ENABLE_PERSISTENT_FIXTURE=true` 或测试内临时注册；默认不进入产品列表。

---

## 6. 内部夹具

新增 `src/games/persistent-fixture/definition.ts`：

- 4 名玩家、固定 1 个 day（或 `totalDays=1`）。
- `submissionSchema`：每人提交 `{ value: 1..9 }`。
- `settle`：
  - 按 seat 排序；
  - 缺席者无行动；
  - 输出公开 report（`submittedCount`、总和/胜者等）；
  - state 可保存私有提交值用于投影测试；
  - 固定输入可重放。
- `project`：只返回自己的提交值/私有状态。
- `cycleDefaults`：`totalDays=1`、`submissionDurationMs=3600000`、`timezone="Asia/Shanghai"`。
- 不是产品游戏，不注册到玩家可见列表。

---

## 7. 测试交付物

### 7.1 Schema/约束测试

- 迁移在空库和 P2 库执行成功。
- `GameDay(gameId, dayNumber)` 唯一。
- `GameDay_active_game_key`：同 game 第二个非 SETTLED/非 voided day 插入失败；`voidedAt` 后允许。
- `Submission(dayId, gamePlayerId)` 唯一。
- `SubmissionRevision(submissionId, revision)` 唯一。
- `SubmissionRevision(submissionId, requestId)` 唯一。
- `SubmissionRevision_active_submission_key`：同 Submission 第二个有效 revision 失败；旧 revision invalidated 后允许。
- `GameSnapshot(gameId, settleAttemptId)` 唯一。
- 删除 Game 级联清理 day/submission/revision/snapshot；不误删 User。
- 当前 Day 查询必须过滤 voided。

### 7.2 契约测试

- `definePersistentGame` 校验 persistent、settle、submissionSchema、cycleDefaults、stateVersion。
- 同一 seed/输入 settle 重放一致。
- `missingSeats` 默认无行动。
- `report` JSON 可序列化、无秘密。
- 至少两个 viewer 的投影隔离：A 看不到 B 的 payload/私有值。
- 快速游戏契约与注册表行为不变。

### 7.3 回归

- 现有 74 项测试全部通过。
- `npm run verify` 通过。

---

## 8. 实施顺序

| 步骤 | 内容 | 验证 |
| --- | --- | --- |
| 1 | 修订设计/计划获审 | 本轮 |
| 2 | 修改 Prisma schema | `prisma validate` |
| 3 | `prisma migrate dev --create-only` 生成迁移 | 人工检查 SQL |
| 4 | 追加两个部分唯一索引 | SQL 审查 |
| 5 | 部署迁移到独立测试库/开发库 | 空库 + P2 库 |
| 6 | `prisma generate` | 类型检查 |
| 7 | 实现 persistent contract | 类型检查 |
| 8 | 实现 registry | 重复 ID/查找测试 |
| 9 | 实现夹具 | 纯函数测试 |
| 10 | 增加 schema/约束/投影测试 | 测试通过 |
| 11 | 运行全量验证 | `npm run verify` |
| 12 | 提交 P3-1 报告（不 commit/push） | 等待审查 |

---

## 9. 验收标准

- [ ] 新迁移可在空库与 P2 库执行，不丢 P1/P2 数据。
- [ ] `GameDay` 当前 Day 部分唯一索引生效。
- [ ] `Submission` / `SubmissionRevision` 逻辑、revision、requestId 分离。
- [ ] 有效 revision 部分唯一索引生效。
- [ ] `GameSnapshot` `(gameId, settleAttemptId)` 唯一。
- [ ] `PersistentGameDefinition` / `definePersistentGame` 完成。
- [ ] 长期注册表完成，快速注册表不变。
- [ ] 内部夹具通过确定性/投影测试。
- [ ] 现有 74 项测试 + 新增测试通过。
- [ ] `npm run verify` 通过。
- [ ] 未实现 API/Service/调度器/群岛规则/UI。
- [ ] 未修改 P2-B，未 commit，未 push。

---

## 10. 风险与技术债

1. Prisma schema 无法表达 SQLite 部分唯一索引；迁移需手写 SQL，后续 `migrate diff` 需人工审查。
2. `GameDay_active_game_key` 依赖 SQL 字符串枚举；SQLite 无 enum 约束，需测试实际值。
3. `SETTLED` + `voidedAt` 的当前 Day 查询必须封装，避免漏过滤。
4. `SubmissionRevision_active_submission_key` 与 revision 条件更新必须同时正确；只靠 revision 唯一不够。
5. `GameSnapshot.state` 是完整秘密；禁止进入任何 API/日志/错误详情。
6. 长期契约与快速契约分离，会有少量重复；不要为去重合并两套生命周期。
7. P3-1 不实现状态机，无法验收结算恢复；P3-2/P3-3 再测。
8. 迁移前备份开发数据库；生产迁移需 `migrate deploy`。
9. 邀请制/参与者开始后不可增加由 P3-2 服务实现；P3-1 只保证结构。
10. 夹具不是产品游戏，不注册到玩家可见列表。

---

## 11. 明确不做

- 不实现 Submission/Admin API。
- 不实现 lock/preview/settle/pause/resume/rollback 服务。
- 不实现启动恢复。
- 不实现自动调度器。
- 不实现 `onDeadline` 持久任务。
- 不实现群岛规则或 UI。
- 不修改 P2-B。
- 不 commit，不 push。

---

## 12. 审查请求

请确认：

1. P3-1 范围仅限 Schema + 契约 + 注册表 + 夹具 + 纯测试。
2. `Submission` / `SubmissionRevision` 双表模型与三类 ID 是否符合要求。
3. `GameDay_active_game_key`、`SubmissionRevision_active_submission_key` 两个部分唯一索引是否接受。
4. `GameDay.pausedRemainingMs`、`settledRevision`、`voidedAt` 字段是否接受。
5. 是否同意不增加 `Game.currentDayNumber`。
