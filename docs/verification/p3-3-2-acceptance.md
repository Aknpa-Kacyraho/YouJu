# P3-3-2 验收报告：SETTLE begin / compute / apply

> 日期：2026-11-24
> 状态：**P3-3-2 已通过架构验收（2026-11-24）；P3-3-3 已另行实施；未 commit/push**
> 范围：beginSettle、事务外 compute、applySettle、GameSnapshot、GameDay SETTLED、下一 Day/Game FINISHED、SETTLE_FAILED、审计与 SSE
> 不包含：RECOVERY、ROLLBACK、LOCKED pause/resume、UI、QUICK 规则改造

---

## 1. 实现结果

### 1.1 共享输入装配

新增 `src/platform/persistent/settlement/context.ts`：

- PREVIEW 与正式 SETTLE 使用同一套：
  - Game/Day/Player/Submission 读取
  - 有效 Submission Revision 选择
  - `seat ASC, userId ASC` 稳定排序
  - `missingSeats`
  - `settlementSeed`
  - `settlementNow = Day.lockedAt`
  - 固化 `rulesVersion`
  - `previewHash` 计算
- PREVIEW 只调用 `computeSettlement` 后写 hash/审计，不修改业务状态。
- SETTLE 复用同一 context 和 compute，不复制规则或排序逻辑。

### 1.2 beginSettle

- 仅 ADMIN。
- 校验：
  - Day 状态 `LOCKED`
  - 无已有 `settleAttemptId`
  - `Day.previewHash` 与请求一致
  - 重新计算的 context `previewHash` 与请求一致
  - 固化 `rulesVersion`、`stateVersion`、周期配置可用
- 事务内条件更新：
  - `status=LOCKED`
  - `settleAttemptId=null`
  - `previewHash=请求值`
  - `settlementSeed=锁定值`
- 写入 `settleAttemptId`、`settleStartedAt`，清空旧错误。
- 写 `SETTLE_BEGIN` 审计。
- 并发 begin 只有一个成功；同 attempt 进行中返回 `SETTLE_IN_PROGRESS`，不同 attempt 返回 `SETTLE_ATTEMPT_CONFLICT`。
- 已 SETTLED 的同 attempt 重放直接返回已有结果，不重新计算。

### 1.3 compute

- 在数据库事务外执行 `definition.settle`。
- 使用锁定时固定的：
  - `settlementSeed`
  - `settlementNow = lockedAt`
  - `rulesVersion`
  - 稳定排序的 Submission 集合
- 校验 state/report/outcome 可 JSON 序列化。
- 计算后再次比较 `previewHash`；不一致返回 `STALE_PREVIEW` 并进入失败恢复。

### 1.4 applySettle

单事务完成：

1. 校验 Day `SETTLING` + 当前 `settleAttemptId` + `previewHash` + `settlementSeed`。
2. 校验 Game 存在、`ACTIVE`、revision/schemaVersion 与计算输入一致。
3. 校验 `Game.config.rulesVersion` 和周期配置仍与锁定值一致。
4. 创建 `GameSnapshot(before-day-N)`：
   - 旧 state/status/outcome/deadline/phase/schemaVersion
   - `gameRevision`
   - `settleAttemptId`
5. 条件更新 Game：
   - state/revision/status/outcome/phase/deadlineAt/finishedAt
6. 条件更新 Day：
   - `SETTLED`
   - `settledAt/settledById/settledRevision/report`
   - 清空 `settleError`
7. 未结束：
   - 先 SETTLED 当前 Day，再创建下一 Day OPEN
   - 默认 `AFTER_SETTLEMENT`：`opensAt = apply 时刻`，`closesAt = opensAt + submissionDurationMs`
   - 不按 dayNumber 推算时间，不假设 24 小时
8. 已结束：
   - 不创建下一 Day
   - `Game.status=FINISHED`、`finishedAt`
   - 如存在关联 Room 且状态为 `IN_GAME`，同事务改为 `FINISHED`
9. 写 `SETTLE_APPLIED` 审计。

结束判定：

- `settle` 返回 `outcome`
- 或 `runtimeStatus.finished`
- 或下一 dayNumber 超过固化 `totalDays`

### 1.5 失败与幂等

- compute/apply 失败后，`failSettle` 条件更新：
  - `SETTLING + 当前 attempt` → `LOCKED`
  - 清空 attempt/startedAt/settled 字段
  - 保留 `settlementSeed`、`previewHash`、`previewedAt`
  - 写 `settleError` 和 `SETTLE_FAILED` 审计
- 失败不发送 SSE。
- 同 attempt 成功重放返回已有结果，不创建第二份 Snapshot 或下一 Day。
- 不同 attempt 不能应用同一个结算结果。

### 1.6 SSE

仅在 apply 事务提交成功后发送：

- `day.updated` 当前 Day `SETTLED`
- 如有下一 Day：`day.updated` 下一 Day `OPEN`
- `game.updated` 新 revision/status
- 如 Room 结束：`room.updated`

不发送 state、Snapshot、Submission payload、seed 或审计详情。

---

## 2. 关键文件

```text
src/platform/persistent/settlement/context.ts
src/platform/persistent/settlement/preview.ts（改为复用 context/compute）
src/platform/persistent/settlement/settle.ts
src/platform/persistent/settlement/apply.ts
src/platform/persistent/settlement/fail.ts
src/platform/persistent/settlement/types.ts
src/platform/persistent/settlement/preview-hash.ts
src/platform/persistent/settlement/rules-version.ts
src/platform/persistent/config.ts（读取固化周期配置）
src/platform/persistent/schemas.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/settle/route.ts
src/games/persistent-fixture/definition.ts（多日/失败测试夹具）
src/lib/errors.ts
```

测试：

```text
tests/integration/persistent-settle.test.ts
tests/integration/persistent-lock-preview.test.ts（回归）
tests/unit/preview-hash.test.ts（回归）
```

---

## 3. 验收覆盖

| 项目 | 结果 |
| --- | --- |
| 并发 begin 只有一个成功 | 通过 |
| 同 attempt 进行中返回 `SETTLE_IN_PROGRESS` | 通过 |
| stale preview 拒绝 | 通过 |
| Game revision 不匹配拒绝 | 通过 |
| Game schemaVersion 不匹配拒绝 | 通过 |
| rulesVersion 不匹配拒绝 | 通过 |
| Snapshot 与结算前 Game 状态一致 | 通过 |
| Snapshot/Game/Day/下一 Day/审计同事务 | 通过 |
| apply 冲突无 Snapshot/无部分写入 | 通过 |
| 同 attempt 重放幂等 | 通过 |
| 不同 attempt 冲突 | 通过 |
| compute 失败恢复 LOCKED、保留 seed | 通过 |
| 下一 Day opensAt/closesAt 正确 | 通过 |
| 游戏结束不创建下一 Day | 通过 |
| 关联 Room 在游戏结束时改为 FINISHED | 通过 |
| 失败不发 SSE | 通过 |
| 成功提交后发 SSE | 通过 |
| 公开历史返回 Day report | 通过 |
| 结算路由无 state/seed/payload/snapshot 泄漏 | 通过 |
| QUICK/P1/P2/P3-1/P3-2/P3-3-1 回归 | 通过 |

---

## 4. 验证结果

```text
Test Files  28 passed (28)
Tests       128 passed (128)
npm run verify 通过（lint + typecheck + test + build）
```

- 未新增 Schema migration。
- 未修改 P2-B 快速游戏规则或 `act` 管线。
- 未实现 RECOVERY、ROLLBACK、LOCKED pause/resume、UI。
- 未 commit、未 push。

---

## 5. 残余风险

1. **进程中断**：P3-3-3 已实现启动恢复；`SETTLING` 会恢复为 `LOCKED`，不自动 apply。
2. **Snapshot 标签**：P3-3-3 已将身份调整为 `(gameId, settleAttemptId)`，label 不再唯一，同日多 Snapshot 保留。
3. **失败清理自身失败**：P3-3-3 的启动恢复可识别遗留 `SETTLING`；`settle_fail_transition_failed` 仍需运维关注。
4. **Room 关联**：长期游戏创建目前不自动关联 Room；apply 已覆盖手动关联 Room 时更新为 `FINISHED`，但产品流程尚未创建该关联。
5. **SQLite 单实例**：begin/apply 依赖条件更新和 SQLite 事务串行化；横向扩容前需重新设计。
6. **公开报告责任**：`report`/`outcome` 的公开性仍由游戏定义保证；平台只做 JSON 校验与秘密边界测试。
7. **旧游戏兼容**：没有固化 `Game.config.rulesVersion`/`cycle` 的长期游戏会被拒绝结算；P3 尚未上线，暂无存量迁移需求。
