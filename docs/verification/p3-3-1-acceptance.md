# P3-3-1 验收报告：LOCK、PREVIEW 与 rulesVersion 固化

> 日期：2026-11-24
> 状态：**P3-3-1 已通过架构验收（2026-11-24）；P3-3-2/P3-3-3 已另行实施；未 commit/push**
> 范围：管理员锁定 GameDay、只读结算预览、previewHash 持久化、rulesVersion 固化
> 不包含：正式 SETTLE、Snapshot、ROLLBACK、RECOVERY、LOCKED 暂停/恢复

---

## 1. 本轮交付

### 1.1 LOCK

`POST /api/admin/games/:gameId/days/:dayNumber/lock`

- 仅 ADMIN，且请求同源。
- 校验当前 Day、`OPEN` 状态、未暂停、游戏未结束。
- 事务内条件更新 `OPEN → LOCKED`，同时写入：
  - `lockedAt`
  - `lockedById`
  - `settlementSeed`（服务端 `crypto.randomUUID()`，不返回、不写日志）
- 写 `DAY_LOCKED` 审计。
- 事务提交后发送 `day.updated(LOCKED)` SSE。
- 已 LOCKED 时幂等返回当前 Day，不改变 seed、不重复审计、不重复发 SSE。
- 并发 LOCK 只有一个事务完成状态转换；未抢到的事务返回 `DAY_STATE_CONFLICT`。

### 1.2 PREVIEW

`POST /api/admin/games/:gameId/days/:dayNumber/preview`

- 仅 ADMIN，且请求同源。
- 仅当前 `LOCKED` Day；`PAUSED`、`OPEN`、`SETTLING`、`SETTLED` 均拒绝。
- 读取 Game state/revision/schemaVersion、有效 Submission、GamePlayer。
- 使用 `Game.config.rulesVersion` 固化值选择持久游戏定义，不使用注册表最新版本。
- 调用与未来正式结算相同的 `definition.settle`，并使用：
  - 固定 `settlementSeed`
  - `ctx.now = Day.lockedAt`，避免预览与正式结算使用不同参考时间
  - 玩家按 seat 排序
  - 有效 Submission 按 `seat ASC, userId ASC` 稳定排序
  - 缺失座位写入 `missingSeats`
- 生成 SHA-256 `previewHash`，绑定：
  - gameType、gameId、dayNumber
  - Game.revision、schemaVersion
  - rulesVersion
  - settlementSeed
  - settlementNow（Day.lockedAt）
  - 玩家座位
  - 有效 Submission 的 submissionId、revisionId、gamePlayerId、userId、seat、revision、requestId、payloadHash
- 持久化 `GameDay.previewHash`、`previewedAt`，写 `DAY_PREVIEWED` 审计。
- **游戏业务状态只读**：
  - 不修改 `Game.state`、`Game.revision`、`Game.schemaVersion`
  - 不修改 Submission/Revision
  - 不修改 GameDay 结算状态
  - 不创建 Snapshot
- 返回公开预览摘要，不返回 state、settlementSeed、Submission payload、玩家列表或 Snapshot。

### 1.3 rulesVersion 固化

- `PersistentGameDefinition` / `AnyPersistentGameDefinition` 增加必填 `rulesVersion`（正整数）。
- `definePersistentGame` 校验 `rulesVersion`。
- `createPersistentGame` 把创建时的 `definition.rulesVersion` 写入 `Game.config.rulesVersion`。
- PREVIEW 只读取 `Game.config.rulesVersion`。
- 以下情况返回 `GAME_VERSION_UNSUPPORTED`：
  - `Game.config.rulesVersion` 缺失或非法
  - 注册表已无该游戏定义
  - 固化 `rulesVersion` 与当前定义不一致
  - `Game.schemaVersion` 与当前定义 `stateVersion` 不一致
- 不静默使用新规则。

### 1.4 ROLLBACK 约束（已写入计划，未实现）

P3-3-2/P3-3-3 实施时必须遵守：

- 前置 `game.revision === day.settledRevision`。
- 恢复 Snapshot 业务字段，但 `Game.revision = 当前 revision + 1`，不得回退。
- Game 恢复、Day 状态、空下一天作废、审计在同一事务完成。

---

## 2. 关键文件

```text
src/platform/persistent/settlement/lock.ts
src/platform/persistent/settlement/preview.ts
src/platform/persistent/settlement/preview-hash.ts
src/platform/persistent/settlement/rules-version.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/lock/route.ts
src/app/api/admin/games/[gameId]/days/[dayNumber]/preview/route.ts
src/games/persistent-contract.ts
src/games/persistent-fixture/definition.ts
src/platform/persistent/create-game.ts
src/platform/persistent/day-service.ts
src/lib/errors.ts
```

测试：

```text
tests/unit/preview-hash.test.ts
tests/unit/persistent-contract.test.ts
tests/integration/persistent-lock-preview.test.ts
tests/integration/persistent-create.test.ts
```

---

## 3. 验收覆盖

| 项目 | 结果 |
| --- | --- |
| 当前 OPEN Day 锁定 | 通过 |
| 锁定写入 lockedAt/lockedById/settlementSeed | 通过 |
| 重复 LOCK 幂等、seed 不变 | 通过 |
| 并发 LOCK 只产生一条审计、seed 稳定 | 通过 |
| LOCK 后提交被拒绝，有效 Submission 集合冻结 | 通过 |
| 非 ADMIN / 错误 Day / PAUSED / FINISHED 拒绝 | 通过 |
| PREVIEW 使用固化 rulesVersion | 通过 |
| rulesVersion 缺失/不匹配拒绝 | 通过 |
| PREVIEW 不改变 Game/Submission/Day/Snapshot | 通过 |
| 相同输入 previewHash 稳定 | 通过 |
| seed/revision/schemaVersion/rulesVersion/lockedAt/Submission 变化影响 hash | 通过 |
| 预览响应无 state/seed/payload/submissions | 通过 |
| 管理员路由成功、游客/错误 Origin 拒绝 | 通过 |
| 既有 P1/P2/P3-1/P3-2 回归 | 通过 |

---

## 4. 验证结果

```text
Test Files  27 passed (27)
Tests       121 passed (121)
npm run verify 通过（lint + typecheck + test + build）
```

- 未新增 Schema migration。
- 未修改 P2-B 快速游戏规则或 act 管线。
- 未实现正式 SETTLE、Snapshot、ROLLBACK、RECOVERY。
- 未 commit、未 push。

---

## 5. 残余风险与后续

1. 旧长期游戏若没有 `Game.config.rulesVersion`，PREVIEW 会返回 `GAME_VERSION_UNSUPPORTED`；当前 P3 尚未上线，暂无存量数据迁移需求。
2. `previewHash` 的稳定性依赖 JSON 规范化和 Submission 稳定排序；已用单元测试覆盖键顺序、seed、revision、rulesVersion 和 Submission Revision 变化。
3. LOCK 与提交并发依赖 SQLite 事务串行化和状态条件更新；当前单实例假设成立，横向扩容前需重新设计。
4. 正式 SETTLE 已由 P3-3-2 实现；仍需在 P3-3-3 验证恢复、回滚与 LOCKED 暂停。
5. P3-3-3 已按 revision 单调递增规则实现 ROLLBACK。
