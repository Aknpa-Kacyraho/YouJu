# P3-2 验收报告：长期游戏服务层端到端安全验收

> 日期：2026-11-24
> 状态：**P3-2 已通过总体验收（2026-11-24）；P3-3 设计等待审查；未 commit/push**
> 范围：P3-2-1 ~ P3-2-5 的长期游戏服务层、权限、数据泄漏、SSE 与 QUICK 兼容
> 不包含：lock/preview/settle/rollback、启动恢复、自动调度器、长期游戏 UI

---

## 1. 结论

P3-2 服务端主体已完成，并通过端到端安全验收：

- 长期游戏创建、管理员列表、当前 Day、暂停/恢复。
- Submission 首次提交、修订、revision 历史、requestId 幂等、expectedRevision 并发。
- 玩家投影、公开聚合、公开历史、SSE 信号。
- QUICK 与 PERSISTENT 路由/SSE 隔离。
- 跨玩家秘密、管理员权限、错误响应与 SSE 泄漏检查。
- 时间边界、事务、并发与幂等边界补测。

**未实现**：LOCK、PREVIEW、SETTLE、ROLLBACK、Snapshot 恢复、启动恢复、自动调度器、长期 UI。

---

## 2. 最终权限矩阵

| 操作 | 参与者 | 管理员非参与者 | 游客 |
| --- | --- | --- | --- |
| 玩家游戏投影 `GET /api/games/:gameId` | 允许 | 404 | 403 |
| 提交 `POST /api/games/:gameId/submissions` | 允许（窗口内） | 404 | 403 |
| 自己的提交历史 | 允许 | 404 | 403 |
| 公开日报告 | 允许 | 404 | 403 |
| 管理员游戏详情 `GET /api/admin/games/:gameId` | 403 | 允许 | 403 |
| 暂停/恢复 Day | 403 | 允许 | 403 |

补充：

- 管理员同时是参与者时：
  - 玩家接口返回自己的玩家投影；
  - 管理员接口返回公开视图；
  - 不能通过管理员接口读取其他玩家的 Submission/Revision/payload。
- 玩家侧长期游戏私有接口：非参与者统一 404，避免 Game ID 枚举。
- 快速游戏非玩家仍保持 P2-A/P2-B 的 403 行为。

---

## 3. 数据泄漏审计

已检查：

- HTTP 玩家视图、公开历史、管理员公开视图。
- Submission 历史与错误响应。
- SSE 事件。
- 跨玩家并发提交。

结果：

- 不返回 `Game.state`。
- 不返回 `GameSnapshot.state`。
- 不返回其他玩家 Submission payload。
- 不返回其他玩家 Revision 历史。
- 不返回未提交玩家身份。
- 玩家视图不返回其他玩家 userId；公开聚合只含计数。
- SSE 只发 `ready` / `game.updated` / `day.updated` / `submission.progress`，不含 payload、提交者身份、Submission ID、Revision ID、修改次数。
- Submission 校验错误只返回稳定 ruleCode 和通用消息，不回显提交 payload；平台错误响应不包含秘密。
- 快速游戏事件与长期游戏事件按 gameId/Hub 隔离；长期事件不发送给 QUICK 订阅者。

---

## 4. QUICK 回归

P3-2-5 继续运行既有 P2-B 关键 HTTP/引擎测试：

- QUICK 视图结构、权限、刷新。
- Action 提交、幂等、revision 并发。
- QUICK SSE ready/事件结构。
- 房间结束与关闭。
- P3-2-4/5 新增分派测试确认：
  - QUICK `GET /api/games/:gameId` 仍返回原结构；
  - QUICK stream ready 不含 `mode=PERSISTENT`/`dayStatus`；
  - 快速非玩家仍 403。

未修改 P2-B 游戏规则或快速行为。

---

## 5. 时间与状态边界

已验证：

- `now === opensAt` 可以提交。
- `now === closesAt` 拒绝 `SUBMISSION_CLOSED`。
- 暂停后拒绝 `DAY_PAUSED`。
- 恢复后按新的 `closesAt` 判断。
- 非当前 Day 拒绝 `DAY_NOT_CURRENT`。
- `SETTLED` Day 不再作为当前 Day。
- `voidedAt` Day 不参与当前 Day。
- `LOCKED` 拒绝提交；P3-2 只读取/拒绝，不实现 LOCKED 暂停/恢复。
- 当前 Day 缺失明确返回 `CURRENT_DAY_MISSING`。

---

## 6. 幂等、并发与事务

已验证：

- 创建事务失败无 Game/GamePlayer/GameDay/审计残留。
- 提交 requestId 重放不重复创建 Revision。
- 相同 requestId 不同 payload → `IDEMPOTENCY_CONFLICT`。
- 两个并发修改只有一个成功，只有一个 active revision。
- 暂停并发只有一个成功，审计只写一条 `DAY_PAUSED`。
- 失败提交不发送 SSE；成功提交事务提交后发送 `submission.progress`。
- `expectedRevision` 冲突不写新 revision。
- 数据库唯一约束与部分唯一索引兜底。

---

## 7. 测试结果

```text
Test Files  24 passed (24)
Tests       106 passed (106)
```

P3-2-5 新增 6 项安全/边界测试：

- 参与者/管理员/游客权限矩阵。
- 管理员同时为参与者时，玩家视图与管理视图隔离。
- 玩家视图/公开历史/管理员视图不泄漏 state、Snapshot、其他 Submission/Revision/ID。
- 精确时间边界、暂停/恢复新截止时间、非当前 Day、SETTLED/voided 当前 Day。
- 失败提交不发 SSE；成功提交发聚合进度；暂停并发审计只有一条。
- QUICK 视图/stream 分派与权限兼容。

完整验证：

```text
npm run lint      通过
npm run typecheck 通过
npm run test      106/106 通过
npm run build     通过
npm run verify    通过
```

---

## 8. 数据库

**P3-2 全程无新增 Schema migration。**

复用 P3-1 已验证的：

- `GameDay`
- `Submission`
- `SubmissionRevision`
- `GameSnapshot`（不进入普通 API）
- 现有部分唯一索引与复合外键

---

## 9. 已知问题与技术债

1. P3-2 无结算，因此公开历史当前为空；P3-3 才会产生 `GameDay.report`。
2. `LOCKED` 由 P3-3 的 lock 服务正式产生；P3-2 只读取并拒绝提交。
3. 未实现 lock/preview/settle/rollback、启动恢复、自动调度器。
4. SSE/Hub 仍为单进程内存实现；无多实例支持。
5. 长期游戏无 UI；当前仅服务端/API。
6. 创建接口弱幂等，依赖管理员列表核对；无持久化 creationRequestId。
7. 管理员秘密审计未实现；普通管理员接口只返回公开信息。
8. 公开日报告目前无数据；P3-3 需补报告生成与历史验证。
9. 额外安全风险（非 P3-2 改动）：P1-AUTH 审计发现 `/api/auth/[...all]` 曾允许直接 `/api/auth/sign-up/email` 绕过邀请码；已在 P1-AUTH 修复（404），详见 `docs/verification/p1-auth-audit.md`。
10. 未 commit，未 push。

---

## 10. 审查请求

请确认：

1. P3-2 权限矩阵和秘密隔离是否满足要求。
2. QUICK/PERSISTENT 路由与 SSE 兼容是否通过。
3. 时间、并发、幂等和审计边界是否完整。
4. 是否批准结束 P3-2，进入 P3-3 设计阶段；暂不实现 P3-3 代码。
