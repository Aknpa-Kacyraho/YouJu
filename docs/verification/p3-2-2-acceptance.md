# P3-2-2 验收报告：GameDay 查询、暂停与恢复

> 日期：2026-11-24
> 状态：**P3-2-2 完成，等待负责人审查；P3-2-3 未开始；未 commit/push**
> 范围：当前 Day 查询、OPEN ↔ PAUSED、截止检查、管理员公开视图
> 不包含：Submission、lock/preview/settle、rollback、启动恢复、调度器、长期 UI

---

## 1. 实施内容

### 1.1 GameDay 服务

`src/platform/persistent/day-service.ts`

- `getCurrentDay(gameId)`：
  - `voidedAt IS NULL`
  - `status != SETTLED`
  - 取最新 `dayNumber`，最多一条；缺失/多条明确报错。
- `assertSubmissionWindow(day, now)`：
  - `PAUSED` → `DAY_PAUSED`；
  - 非 OPEN → `SUBMISSION_LOCKED`；
  - `now < opensAt` → `DAY_NOT_STARTED`；
  - `now >= closesAt` → `SUBMISSION_CLOSED`。
- `pauseOpenDay`：
  - 仅 ADMIN；
  - 仅当前 Day；
  - 仅 OPEN，且 `opensAt <= now < closesAt`；
  - `pausedRemainingMs = closesAt - now`；
  - 写 `pausedFrom=OPEN`、`pausedAt`、`pausedById`、`status=PAUSED`；
  - 审计 `DAY_PAUSED`。
- `resumeOpenDay`：
  - 仅 ADMIN；
  - 仅当前 Day、PAUSED、pausedFrom=OPEN；
  - `closesAt = now + pausedRemainingMs`；
  - 清空暂停字段、恢复 OPEN；
  - 审计 `DAY_RESUMED`。
- `getAdminGameView`：
  - 游戏元数据、当前 Day、参与人数、公开聚合提交数；
  - 不返回 state、Submission、Snapshot。
- P3-2-2 不写 LOCKED 暂停/恢复；只读取 LOCKED 并拒绝提交。

### 1.2 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/admin/games/:gameId` | 管理员公开视图 |
| POST | `/api/admin/games/:gameId/days/:dayNumber/pause` | OPEN → PAUSED |
| POST | `/api/admin/games/:gameId/days/:dayNumber/resume` | PAUSED(OPEN) → OPEN |

- 均要求 ADMIN。
- mutation 校验 Origin。
- 暂停/恢复限流 20/分钟/管理员。
- 截止后只拒绝提交/暂停，不自动 LOCK。

---

## 2. 数据库

**无新增 Schema migration。**

复用 P3-1：

- `GameDay.status/pausedFrom/pausedAt/pausedById/pausedRemainingMs`
- `Game` / `GamePlayer`
- `AdminAuditLog`

---

## 3. 测试结果

```text
Test Files  21 passed (21)
Tests       91 passed (91)
```

P3-2-2 新增 5 项测试：

- 当前 Day 查询；未开始/可提交/已截止边界。
- OPEN 暂停冻结剩余时间；恢复顺延 closesAt。
- 未到期前暂停、已截止暂停、非当前 Day、非 ADMIN、LOCKED 暂停拒绝。
- 管理员公开视图无 state/players/submissions/snapshots。
- 管理员公开视图、暂停、恢复路由；游客 403。

覆盖重点：

- `DAY_NOT_STARTED`、`SUBMISSION_CLOSED`、`DAY_PAUSED`、`SUBMISSION_LOCKED`、`DAY_NOT_CURRENT`、`DAY_NOT_OPEN`、`FORBIDDEN`。
- 暂停与恢复审计。
- 不自动 LOCK / SETTLE。
- P3-2-2 未实现 Submission；截止检查作为 P3-2-3 可复用服务函数。

---

## 4. 完整验证

```text
npm run lint      通过
npm run typecheck 通过
npm run test      91/91 通过
npm run build     通过
npm run verify    通过
```

构建新增/使用路由：

```text
GET  /api/admin/games/:gameId
POST /api/admin/games/:gameId/days/:dayNumber/pause
POST /api/admin/games/:gameId/days/:dayNumber/resume
```

---

## 5. 已知问题与限制

1. P3-2-2 不实现 Submission；`assertSubmissionWindow` 将供 P3-2-3 使用。
2. LOCKED 不可由 P3-2 正常产生；只读取/拒绝，暂停恢复留 P3-3。
3. P3-2-2 无自动 lock/settle；截止后 Day 仍 OPEN。
4. 管理员公开视图包含聚合 `submittedCount`，但没有提交身份/内容。
5. 暂停恢复使用服务器 now；无自动调度。
6. 快速游戏既有行为未修改；P3-2-4 才做 mode 路由分发。
7. 未实现长期游戏 UI、Submission、结算、回滚。
8. 未 commit，未 push。

---

## 6. 审查请求

请确认：

1. 当前 Day 查询与边界错误语义是否符合要求。
2. OPEN 暂停冻结/恢复顺延是否正确。
3. 管理员公开视图字段是否足够且无秘密。
4. 是否批准进入 P3-2-3（Submission 服务、requestId 幂等、expectedRevision 并发）。
