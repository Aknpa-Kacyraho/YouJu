# P3-1 验收报告：长期游戏 Schema 与契约

> 日期：2026-11-24
> 状态：**P3-1 已通过架构审查（2026-11-24）；P3-2 设计等待审查；未 commit/push**
> 范围：Schema、迁移、长期契约、注册表、内部夹具、纯规则/约束测试

---

## 1. 结论

P3-1 已建立长期游戏地基，但没有实现任何 P3 API、Service、结算、恢复、暂停或调度器。

- `GameDay`、`Submission`、`SubmissionRevision`、`GameSnapshot` 已建表。
- 当前 Day 唯一性和有效 revision 唯一性使用 SQLite 部分唯一索引。
- Submission 通过 `(gameId, dayId)` 与 `(gameId, gamePlayerId)` 复合外键，保证 Day 与参与者属于同一 Game。
- `PersistentGameDefinition` / `definePersistentGame` / 长期注册表已完成。
- 内部夹具通过确定性、缺席玩家、投影隔离测试。
- P1/P2 现有行为未被修改。

---

## 2. Schema 变更摘要

### 2.1 迁移

| 迁移 | 内容 |
| --- | --- |
| `20261124053326_p3_persistent_engine` | 新增 `DayStatus`、`GameDay`、`Submission`、`SubmissionRevision`、`GameSnapshot`；基础唯一索引；两个部分唯一索引 |
| `20261124054500_p3_submission_game_fk` | Submission 增加 `gameId`；GameDay/GamePlayer 增加 `(gameId,id)` 复合唯一；Submission 使用复合外键 |

### 2.2 表与职责

| 模型 | 职责 |
| --- | --- |
| `GameDay` | 周期、实际 opensAt/closesAt、暂停冻结、结算状态、公开报告 |
| `Submission` | 玩家每 Day 的逻辑提交；一个玩家/天最多一个 |
| `SubmissionRevision` | 每次修改的不可变 revision；只保留一个有效版本 |
| `GameSnapshot` | 结算前状态快照；`(gameId, settleAttemptId)` 唯一；仅内部使用 |

### 2.3 关键字段

- `GameDay.pausedRemainingMs`：OPEN 暂停时冻结剩余提交时间。
- `GameDay.settledRevision`：结算后 Game revision，回滚校验。
- `GameDay.voidedAt`：软作废空的下一天。
- `SubmissionRevision.requestId`：幂等请求 ID。
- `Submission.id`：逻辑提交 ID。
- `SubmissionRevision.id`：revision ID。
- `GameSnapshot.gameRevision` / `settleAttemptId` / `state`。

### 2.4 部分唯一索引

```sql
-- 每个 Game 最多一个未完成、未作废的当前 Day
CREATE UNIQUE INDEX "GameDay_active_game_key"
ON "GameDay" ("gameId")
WHERE "status" <> 'SETTLED' AND "voidedAt" IS NULL;

-- 每个逻辑 Submission 最多一个有效 revision
CREATE UNIQUE INDEX "SubmissionRevision_active_submission_key"
ON "SubmissionRevision" ("submissionId")
WHERE "invalidatedAt" IS NULL;
```

### 2.5 未增加

- `Game.currentDayNumber`
- `GameStatus.ABANDONED`
- `GameEvent` / 事件表
- 自动调度相关表
- 任何 P3 API / Service

---

## 3. 契约与注册表

新增：

- `src/games/persistent-contract.ts`
  - `PersistentGameDefinition`
  - `PersistentCycleDefaults`
  - `SettleInput` / `PersistentSettleResult` / `SubmissionContext`
  - `AnyPersistentGameDefinition`
  - `definePersistentGame`
- `src/games/persistent-registry.ts`
  - 长期注册表；重复 ID 拒绝
- `src/games/persistent-fixture/definition.ts`
  - 内部测试夹具；4 人、1 Day、固定 seed 可重放
  - 缺失玩家默认无行动
  - 投影只返回自己的私有提交值

快速游戏 `GameDefinition` / `act` / `GameRegistry` 未修改。

---

## 4. 测试结果

### 4.1 Vitest

```text
Test Files  19 passed (19)
Tests       82 passed (82)
```

新增 8 项测试：

- 4 项 persistent contract：
  - persistent-only 校验、cycle defaults、stateVersion；
  - settle 确定性；
  - 缺失玩家默认无行动；
  - 投影隔离（两个 viewer）；
  - 独立注册表。
- 4 项 Schema 约束：
  - 当前 Day 部分唯一索引；SETTLED/voided 排除；
  - Submission 逻辑唯一；
  - SubmissionRevision 有效版本唯一；requestId 唯一；
  - 跨 Game 的 Submission 复合外键拒绝；
  - GameSnapshot attempt 唯一与级联删除。

### 4.2 迁移验证

- 空测试库执行 7 个迁移成功。
- 开发库 `data/youju.db` 应用 P3-1 迁移成功；P1/P2 表未被删除或重建（除新增 P3 表/Submission 新表）。
- `prisma validate` 通过。
- `prisma migrate diff --from-migrations ... --to-schema ...` 返回空迁移。

### 4.3 完整验证

```text
npm run lint      通过
npm run typecheck 通过
npm run test      82/82 通过
npm run build     通过
```

`npm run verify` 通过。

---

## 5. 未实现 / 明确不做

- 提交 API、管理 API。
- lock/preview/settle/pause/resume/rollback 服务。
- 启动恢复。
- 自动 lock 调度器。
- `onDeadline` 持久任务。
- 群岛或任何正式长期游戏规则。
- 对局/管理 UI。
- P2-B 修改。
- commit / push。

---

## 6. 已知问题与技术债

1. SQLite 部分唯一索引不在 Prisma schema 中，由迁移手写；未来 `migrate diff` 需审查，避免误删。
2. `Submission` 新增 `gameId` 与复合外键后，P3-2 服务必须按 `gameId` 查询，不能只按 `dayId`。
3. `voidedAt` 不是 DayStatus；所有当前 Day 查询必须显式过滤，P3-2 应封装 `getCurrentDay`。
4. `GameSnapshot.state` 含完整秘密；P3-2/P3-3 必须禁止进入任何 API/日志/错误详情。
5. P3-1 没有状态机服务，因此无法验收“SETTLING 恢复”“暂停冻结/顺延”“回滚”；留到后续阶段。
6. `GameSnapshot` P3 MVP 完整保留；清理策略未定。
7. 邀请制、玩家开始后不可增加由 P3-2 服务实现；P3-1 只保证参与者结构。
8. 夹具不是产品游戏，不注册到玩家可见列表。
9. P3-1 未新增 `Game.currentDayNumber`；当前 Day 靠 GameDay 查询。
10. 未实现玩家加入方式、周期默认值的实际创建逻辑；契约已定义字段。

---

## 7. 文件摘要

Schema/迁移：

- `prisma/schema.prisma`
- `prisma/migrations/20261124053326_p3_persistent_engine/`
- `prisma/migrations/20261124054500_p3_submission_game_fk/`

契约/注册表/夹具：

- `src/games/persistent-contract.ts`
- `src/games/persistent-registry.ts`
- `src/games/persistent-fixture/definition.ts`

测试：

- `tests/unit/persistent-contract.test.ts`
- `tests/integration/p3-schema.test.ts`
- `tests/helpers/db.ts`（清理新表）
- `tests/setup.ts`（启用内部长期夹具）

文档：

- `docs/decisions/p3-persistent-game-design.md`
- `docs/decisions/p3-1-implementation-plan.md`

---

## 8. Git

未 commit，未 push。P2-A、P2-B、P3-1 改动均在当前工作区。

---

## 9. 审查请求

请确认：

1. Schema 字段与复合外键是否符合设计。
2. 两个部分唯一索引与双表 Submission 模型是否接受。
3. 是否批准进入 P3-2：提交服务、当前 Day 查询、参与者/邀请制边界。
4. 是否需要先补 `GameSnapshot` 保留策略或历史投影设计。
