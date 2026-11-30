# P3-2-4 验收报告：玩家投影、公开进度、历史与 SSE

> 日期：2026-11-24
> 状态：**P3-2-4 完成，等待负责人审查；P3-2-5 未开始；未 commit/push**
> 范围：长期游戏玩家视图、公开聚合、公开历史、SSE 扩展、QUICK/PERSISTENT 路由隔离
> 不包含：lock/preview/settle/rollback、启动恢复、自动调度器、长期游戏 UI

---

## 1. 实施内容

### 1.1 玩家投影

`src/platform/persistent/player-view.ts`

`GET /api/games/:gameId`：

- `QUICK`：保持 P2-B 原有 `getGameView` 响应、权限与刷新行为。
- `PERSISTENT`：
  - 必须是注册用户；
  - 必须是 GamePlayer，非参与者统一 404；
  - 返回游戏元数据、当前 Day、公开聚合、自己的 Submission 元数据、`project(state, viewer)`；
  - 不返回 `Game.state`、其他玩家提交、Snapshot。
- 管理员如果不是参与者，不能通过玩家接口读取秘密数据。

长期视图示例字段：

```json
{
  "gameId": "...",
  "gameName": "长期引擎验收桩",
  "gameType": "persistent-fixture",
  "mode": "PERSISTENT",
  "status": "ACTIVE",
  "revision": 0,
  "schemaVersion": 1,
  "day": {
    "dayNumber": 1,
    "status": "OPEN",
    "opensAt": "...",
    "closesAt": "...",
    "pausedFrom": null
  },
  "aggregate": {
    "submittedCount": 2,
    "participantCount": 4
  },
  "ownSubmission": {
    "submissionId": "...",
    "revisionId": "...",
    "revision": 2,
    "submittedAt": "..."
  },
  "view": { "...": "game projection" },
  "outcome": null
}
```

公开聚合只含计数；不返回提交者/未提交者身份、提交次数、Submission ID、Revision ID 或 payload。

### 1.2 公开历史

`GET /api/games/:gameId/history?cursor=&limit=`

- 仅长期游戏参与者可读。
- 只返回 `GameDay.status=SETTLED` 且 `report` 非空的公开报告。
- P3-2 无 settle，因此当前返回空列表。
- 不返回 Snapshot、Game.state、Submission。
- 非参与者/不存在游戏统一 404。

### 1.3 SSE

复用 `GET /api/games/:gameId/stream`，按 Game.mode 分发。

长期游戏事件：

- `ready`：`{ gameId, mode: "PERSISTENT", dayNumber, dayStatus, revision }`
- `day.updated`：`{ gameId, dayNumber, dayStatus }`
- `submission.progress`：`{ gameId, dayNumber, submittedCount, participantCount }`
- `game.updated` 保持现有信号结构。

限制：

- 不发送提交内容、提交者身份、Submission/Revision ID、修改次数、Snapshot、Game.state。
- `submission.progress` 只发聚合计数。
- 暂停/恢复事务提交后发 `day.updated`。
- 新 Submission 成功后发 `submission.progress`；幂等重放不重复发。
- 快速游戏 SSE 行为保持不变；长期游戏事件不会发给快速游戏订阅者。

### 1.4 路由隔离

- `GET /api/games/:gameId` 按 `Game.mode` 分派。
- `GET /api/games/:gameId/stream` 按 `Game.mode` 分派。
- `POST /api/games/:gameId/actions` 继续只服务快速游戏。
- 快速游戏非玩家保持 P2-A 的 403；长期游戏非参与者统一 404。
- 没有新增冲突路由。

---

## 2. 数据库

**无新增 Schema migration。**

复用 P3-1 模型与 P3-2 服务层。

---

## 3. 测试结果

```text
Test Files  23 passed (23)
Tests       100 passed (100)
```

P3-2-4 新增 5 项测试：

- 玩家投影：聚合只含计数；自己的 Submission 元数据；没有 state/submissions/snapshots；非参与者 404。
- 公开历史：当前无 settled 报告时为空；管理员非参与者 404。
- HTTP 视图/历史：参与者 200；外部注册用户 404；匿名用户 403。
- SSE：`ready`、暂停/恢复 `day.updated`、提交 `submission.progress`；事件不含 payload/Submission ID/Revision ID；取消后连接清理。
- QUICK 兼容：快速游戏 stream ready 仍为原结构，不含 persistent 字段。

完整验证：

```text
npm run lint      通过
npm run typecheck 通过
npm run test      100/100 通过
npm run build     通过
npm run verify    通过
```

构建新增/使用路由：

```text
GET /api/games/:gameId/history
GET /api/games/:gameId
GET /api/games/:gameId/stream
POST /api/games/:gameId/submissions
```

---

## 4. 已知问题与限制

1. P3-2-4 无 settle，公开历史正常为空；报告要等 P3-3。
2. 长期游戏没有 UI；仅服务端/HTTP/SSE。
3. SSE 仍为进程内单实例 Hub；无 Redis/多进程。
4. 管理员公开历史接口未单独实现；管理员默认使用公开视图。
5. 玩家视图暴露自己的 Submission ID/revision 元数据，这是自己的授权数据；不暴露他人。
6. 未实现 lock/preview/settle/rollback/启动恢复/自动调度器。
7. 未修改 P2-B 规则或快速游戏行为。
8. 未 commit，未 push。

---

## 5. 审查请求

请确认：

1. 玩家投影与公开聚合字段是否符合秘密边界。
2. 公开历史为空的状态是否接受。
3. SSE 事件内容与快速游戏兼容性是否通过。
4. 是否批准进入 P3-2-5 集成验收（端到端安全、权限、QUICK/PERSISTENT 隔离）。
