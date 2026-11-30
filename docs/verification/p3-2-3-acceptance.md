# P3-2-3 验收报告：Submission 服务与 Revision 历史

> 日期：2026-11-24
> 状态：**P3-2-3 完成，等待负责人审查；P3-2-4 未开始；未 commit/push**
> 范围：首次提交、修改提交、revision 历史、requestId 幂等、expectedRevision 并发、窗口/参与者校验
> 不包含：完整玩家投影、公开聚合进度、lock/preview/settle、rollback、启动恢复、调度器、长期 UI

---

## 1. 实施内容

### 1.1 Submission 服务

`src/platform/persistent/submission-service.ts`

- 三类 ID 分离：
  - `Submission.id`：逻辑提交
  - `SubmissionRevision.id`：revision
  - `SubmissionRevision.requestId`：幂等请求
- 每个玩家每个 GameDay 一个逻辑 Submission。
- 首次提交 `expectedRevision=0`，创建 revision 1。
- 修改提交：
  - `expectedRevision` 必须等于当前有效 revision；
  - 旧 revision 写 `invalidatedAt`；
  - 创建 revision+1；
  - 旧 revision 永不删除。
- `requestId` 幂等：
  - 相同 requestId + 相同 payload：返回原 revision；
  - 相同 requestId + 不同 payload：409 `IDEMPOTENCY_CONFLICT`；
  - 即使 Day 已截止/暂停/锁定，已有请求仍可返回原结果；新请求拒绝。
- 并发保护：
  - `expectedRevision` 乐观并发；
  - 条件更新旧 revision；
  - 部分唯一索引 + `(submissionId, revision)` + `(submissionId, requestId)` 唯一约束；
  - 两个并发修改只有一个成功。
- 权限：
  - 必须为注册用户；
  - 必须为 GamePlayer；
  - 非参与者统一 404；
  - 管理员如果也是参与者，只能用玩家身份提交。
- 窗口：
  - 当前 Day；
  - OPEN；
  - `opensAt <= now < closesAt`；
  - 未暂停、未锁定；
  - 复用 P3-2-2 `assertSubmissionWindow`。
- 游戏定义校验：
  - `submissionSchema.parse`；
  - 可选 `validateSubmission`；
  - JSON 可序列化。

### 1.2 自己的 Submission 历史

`getOwnSubmissionHistory`

- 只返回当前用户自己的逻辑 Submission 与 revisions。
- 可指定 `dayNumber`；缺省使用当前 Day。
- 返回 revision、payload、requestId、submittedAt、invalidatedAt、active。
- 分页 `limit <=50`，按 revision 升序。
- 不返回其他玩家、Snapshot、公开聚合。

### 1.3 API

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/games/:gameId/submissions` | 首次提交/修改 |
| GET | `/api/games/:gameId/submissions?dayNumber=&cursor=&limit=` | 自己的 Submission/revision 历史 |

- `requireRegistered`。
- 提交限流 10/10 秒/用户/game；历史 60/分钟/用户。
- POST 校验 Origin，请求体上限 64 KB。
- 非参与者/不存在游戏统一 404。
- 不返回完整 Game.state、Snapshot 或其他玩家内容。

---

## 2. 数据库

**无新增 Schema migration。**

复用 P3-1：

- `Submission`
- `SubmissionRevision`
- 部分唯一索引 `SubmissionRevision_active_submission_key`
- 复合外键 `(gameId, dayId)` / `(gameId, gamePlayerId)`

---

## 3. 测试结果

```text
Test Files  22 passed (22)
Tests       95 passed (95)
```

P3-2-3 新增 4 项集成/路由测试：

- 首次提交、revision 修改、旧 revision 软失效、requestId 重放、payload 冲突、stale expectedRevision。
- 两个并发修改只有一个成功；只有一个 active revision；自己的历史正确，其他玩家历史为空。
- 未开始/已截止/暂停/LOCKED/非参与者边界。
- POST/GET 路由；管理员创建游戏；参与者提交/读取历史；外部注册用户 404。

覆盖重点：

- `IDEMPOTENCY_CONFLICT`。
- `SUBMISSION_CONFLICT`。
- `DAY_NOT_STARTED`、`SUBMISSION_CLOSED`、`DAY_PAUSED`、`SUBMISSION_LOCKED`。
- 非参与者 404。
- 自己的 payload 只出现在自己的历史。
- 并发/唯一约束保护有效 revision。

---

## 4. 完整验证

```text
npm run lint      通过
npm run typecheck 通过
npm run test      95/95 通过
npm run build     通过
npm run verify    通过
```

构建新增路由：

```text
POST /api/games/:gameId/submissions
GET  /api/games/:gameId/submissions
```

---

## 5. 已知问题与限制

1. P3-2-3 不实现完整玩家投影、公开聚合进度或公开历史；这些属于 P3-2-4。
2. P3-2-3 不实现 lock/preview/settle/rollback/启动恢复/调度器。
3. 现有 Day 服务只支持 OPEN ↔ PAUSED；LOCKED 由 P3-3 正式产生。
4. 创建接口仍为弱幂等；使用管理员列表核对，不宣称强幂等。
5. 自己的历史按 revision 升序、最多 50 条；更多需 cursor。
6. `requestId` 仅在同一逻辑 Submission 内唯一；不同玩家可使用相同 requestId。
7. 长期游戏 UI、公开聚合、玩家完整投影未实现。
8. 未修改 P2-B；未 commit，未 push。

---

## 6. 审查请求

请确认：

1. requestId 幂等与 expectedRevision 并发语义是否符合要求。
2. 首次/修改/revision 软失效是否符合 P3-1 设计。
3. 自己的历史接口是否满足 P3-2-3 边界。
4. 是否批准进入 P3-2-4（玩家投影、公开聚合、公开历史与 SSE）。
