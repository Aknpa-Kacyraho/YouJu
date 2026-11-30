# P3-2 长期游戏服务层设计

> 状态：**P3-2 已完成并通过端到端安全验收，等待审查；P3-3 未开始**
> 日期：2026-11-24
> 依赖：P3-1 已验收的 Schema、持久契约、注册表
> 范围：长期游戏创建、GameDay 服务、Submission 服务、当前视图/历史、权限、API
> 不包含：lock/preview/settle、rollback、SETTLING 恢复、自动调度器、onDeadline 持久任务、具体长期规则、长期游戏 UI

---

## 1. 目标与边界

P3-2 建立长期游戏的服务层与 HTTP 边界：

- 管理员创建长期游戏并固定参与者/seat。
- 玩家在期限内首次提交、修改提交。
- 当前 Day 查询、OPEN ↔ PAUSED 暂停/恢复；LOCKED 仅读取/拒绝提交，不在 P3-2 写状态。
- 截止时间检查，暂停冻结剩余时间，恢复顺延。
- 当前视图、自己的提交历史、聚合提交进度；公开历史在 P3-2 为空。
- 权限、错误语义、幂等与并发冲突。
- SSE 只发信号，不发送秘密；兼容现有快速游戏 SSE。

P3-2 **不实现**：

- `LOCKED → SETTLING → SETTLED` 的 lock/settle 服务。
- preview、settle、rollback。
- SETTLING 启动恢复。
- 自动 lock / 自动 settle / `onDeadline` 持久任务。
- 具体长期游戏规则与 UI。
- 邀请接受流程（若需要，另行设计）。

P3-2 不新增数据库迁移；P3-1 的数据模型已支持本阶段。若发现结构性缺陷，先报告原因与迁移方案，不擅自改 Schema。

---

## 2. 现有基础

可复用的 P3-1 模型：

| 模型 | P3-2 用途 |
| --- | --- |
| `Game` | 长期游戏元数据、当前 state/revision、config、status |
| `GamePlayer` | 固定参与者、seat、displayName |
| `GameDay` | 当前周期、opensAt/closesAt、状态、暂停冻结 |
| `Submission` | 玩家每 Day 的逻辑提交 |
| `SubmissionRevision` | revision 历史、requestId 幂等 |
| `GameSnapshot` | P3-2 不读取、不返回；保留给 P3-3 |

已验收约束：

- 每个 Game 最多一个未完成、未作废的当前 Day（部分唯一索引）。
- 每个玩家每 Day 一个逻辑 Submission。
- 每个 Submission 最多一个有效 Revision（部分唯一索引）。
- Submission 的 Day/Player 通过复合外键属于同一 Game。
- GameSnapshot 不进入普通 API。

---

## 3. 服务分层

```text
app/api/**
  → platform/persistent/*-service.ts
    → platform/db/client
    → games/persistent-registry
    → games/persistent-contract
```

建议文件：

```text
src/platform/persistent/
  create-game.ts
  day-service.ts
  submission-service.ts
  game-view.ts
  permissions.ts
  errors.ts（或复用 lib/errors）
```

规则：

- Route Handler 只做 Zod 解析、鉴权、service 调用、响应映射。
- 所有数据库访问在 `platform/**`。
- 具体游戏规则只在 `games/**`；服务层不写群岛规则。
- 不直接返回 Prisma 对象；统一映射 DTO。
- `GameSnapshot` 只能由 P3-3 的结算服务写入/读取；P3-2 不引用。

---

## 4. 长期游戏创建

### 4.1 权限与参与者

- 仅 ADMIN；`requireAdmin`。
- 长期游戏要求注册用户参与；拒绝 anonymous。
- 参与者由管理员在创建时确定：
  - 推荐请求传 `participants: [{ userId, seat? }]`；
  - 未提供 seat 时按顺序分配 `0..n-1`；
  - seat 必须唯一、非负；
  - 参与者必须是 ACTIVE、非 anonymous 用户；
  - 人数必须满足游戏 `meta.players.min/max`；
  - 同一请求不能重复 userId。
- 创建后参与者名单固定；P3-2 不提供加入/邀请接受/增删参与者 API。
- P3-2 使用**管理员分配参与者（Admin-assigned participants）**：管理员把指定注册用户加入名单；被邀请者无需点击接受。它不是完整邀请系统（无 token、过期、接受、拒绝），未来需要时另设计。

### 4.2 创建事务

输入：

```json
{
  "gameType": "archipelago-demo",
  "participants": [
    { "userId": "user_1", "seat": 0 },
    { "userId": "user_2", "seat": 1 }
  ],
  "config": {}
}
```

流程：

1. 读取持久游戏定义；校验 `meta.modes` 包含 persistent。
2. 校验 participants、用户、人数、seat。
3. 通过 `configSchema` 校验 config；解析 `cycleDefaults`。
4. 计算第一天：
   - `firstDayOpensAt = cycleDefaults.firstDayOpensAt ?? now`；
   - `closesAt = firstDayOpensAt + submissionDurationMs`；
   - 不按 dayNumber 推算。
5. 生成 `gameId`/seed；调用 `definition.create` 生成初始 state。
6. 单事务：
   - 创建 `Game`（mode=PERSISTENT、status=ACTIVE、state、seed、config、phase、schemaVersion、createdById）；
   - 创建 `GamePlayer` 快照（seat/displayName/isAnonymous）；
   - 创建 `GameDay` #1（OPEN、dayNumber=1、opensAt/closesAt）；
   - 写审计 `PERSISTENT_GAME_CREATED`。
7. 提交后返回公开创建结果，不发秘密。

`Game.config` 保存：

```json
{
  "cycle": {
    "totalDays": 10,
    "submissionDurationMs": 86400000,
    "timezone": "Asia/Shanghai",
    "firstDayOpensAt": "..."
  },
  "game": { }
}
```

- `Game.config` 不包含玩家提交或秘密。
- 创建失败全部回滚，包括审计与 GamePlayer/GameDay。

### 4.3 创建幂等（强幂等不保证）

- P3-2 没有持久化的创建请求 ID，**创建接口不保证强幂等**。
- 前端必须在提交期间禁用重复点击，并在创建成功后展示 Game ID。
- 请求超时后先通过 `GET /api/admin/games` 查询是否已创建，再决定是否重试；**不得盲目重试**。
- 服务端记录完整创建审计，但审计不能替代幂等。
- 若未来要求强幂等，增加 `creationRequestId` 字段或独立请求表，属于 Schema 变更，先报告。

### 4.4 周期配置校验

- 周期默认值必须来自 `PersistentGameDefinition.cycleDefaults`。
- 管理员请求只允许通过显式 `cycle` 覆盖受支持的字段，不直接信任任意 `Game.config`：
  - `totalDays`：整数，`1..365`；
  - `submissionDurationMs`：整数，`60_000..30*24*3600*1000`；
  - `timezone`：IANA 名称，必须能被 `Intl.DateTimeFormat` 解析；
  - `firstDayOpensAt`：显式带时区偏移的 ISO-8601（`Z` 或 `±HH:mm`），缺省为 `now`。
- 服务端合并默认值与覆盖值，再次校验，最终固化到 `Game.config.cycle`。
- Day #1 的 `opensAt = firstDayOpensAt`；`closesAt = opensAt + submissionDurationMs`。
- 后续 Day 的实际时间由结算事务显式写入，不能按 dayNumber 推算。
- 不假设每天固定 24 小时；如果后续需要用本地时间表达，使用显式偏移或时区感知 API，处理 DST/时区差异。
- 最终周期配置不在玩家投影中完整返回；只返回当前 Day 的公开时间。

---

## 5. GameDay 服务

### 5.1 当前 Day 查询

```ts
getCurrentDay(gameId): GameDay
```

查询条件：

```text
gameId = ?
voidedAt IS NULL
status != SETTLED
orderBy dayNumber desc
limit 1
```

- 部分唯一索引保证最多一条。
- 如果返回多条，视为数据损坏：记录错误，返回 `INTERNAL`/`DAY_STATE_CONFLICT`，不回退到任意一条。
- 活动游戏应始终有当前 Day；没有时返回 `CURRENT_DAY_MISSING`。

### 5.2 提交窗口

提交允许条件：

```text
day.status = OPEN
day.voidedAt IS NULL
day.opensAt <= now < day.closesAt
```

- `now < opensAt`：`DAY_NOT_STARTED`。
- `now >= closesAt`：`SUBMISSION_CLOSED`，Day 仍保持 OPEN。
- `PAUSED`：`DAY_PAUSED`。
- `LOCKED`：`SUBMISSION_LOCKED`。
- `SETTLING/SETTLED`：`SUBMISSION_LOCKED` / `DAY_NOT_OPEN`。
- 服务器时间权威；`closesAt` 使用绝对 UTC。

### 5.3 暂停（仅 OPEN，且仅在开始后、截止前）

`pauseDay(gameId, dayNumber, adminId, now)`

- ADMIN。
- 仅当前 Day，且状态必须为 `OPEN`。
- 只允许 `opensAt <= now < closesAt`：
  - `now < opensAt`：409 `DAY_NOT_STARTED`；
  - `now >= closesAt`：409 `SUBMISSION_CLOSED`；
  - 已 `PAUSED`：409 `DAY_PAUSED`，不重复暂停。
- `LOCKED` / `SETTLING` / `SETTLED`：409，P3-2 不实现 LOCKED 暂停。
- OPEN 暂停：
  - `pausedRemainingMs = max(0, closesAt - now)`；
  - `pausedFrom = OPEN`；
  - `pausedAt = now`；`pausedById = adminId`；
  - `status = PAUSED`。
- 写审计 `DAY_PAUSED`；提交后 SSE。

### 5.4 恢复（仅 OPEN）

`resumeDay(gameId, dayNumber, adminId, now)`

- ADMIN；仅 `PAUSED`，且 `pausedFrom` 必须为 `OPEN`。
- `closesAt = now + pausedRemainingMs`（若为空，拒绝并记录数据异常）。
- `pausedRemainingMs = null`。
- `status = OPEN`。
- 清空 `pausedFrom/pausedAt/pausedById`。
- 写审计 `DAY_RESUMED`；提交后 SSE。
- 不自动 lock，不自动 settle。
- P3-2 不实现 LOCKED 的暂停/恢复；`pausedFrom=LOCKED` 的记录由 P3-3 接管。

### 5.5 LOCKED 在 P3-2 的定位

P3-2 不实现 lock 服务，因此正常流程不会从 OPEN 进入 LOCKED。

- P3-2 只读取 LOCKED 并拒绝提交（`SUBMISSION_LOCKED`）。
- P3-2 不暂停、不恢复、不构造 LOCKED 生产路径。
- LOCKED 的 pause/resume 由 P3-3 实现；P3-2 只保留状态读取兼容。
- P3-2 不提供 `POST .../lock`。

---

## 6. Submission 服务

### 6.1 请求

`POST /api/games/:gameId/submissions`

```json
{
  "dayNumber": 1,
  "requestId": "client-generated-uuid",
  "expectedRevision": 0,
  "payload": { "...": "game-specific" }
}
```

身份：

- `requireRegistered`；长期游戏仅注册用户。
- 通过 `GamePlayer(gameId,userId)` 解析 player/seat；非参与者统一 404（避免枚举）。
- 不信任客户端 userId/seat/gameId。

### 6.2 首次提交

1. 校验 game 为 PERSISTENT、ACTIVE。
2. 校验 dayNumber 是当前 Day。
3. 校验 OPEN、未暂停、`opensAt <= now < closesAt`。
4. `expectedRevision` 必须为 0。
5. `submissionSchema.parse(payload)`；JSON 可序列化；限制大小。
6. 事务：
   - 创建 `Submission(gameId,dayId,gamePlayerId)`；
   - 创建 `SubmissionRevision(revision=1, requestId, payload)`；
   - 唯一约束兜底。
7. 返回 `{ submissionId, revisionId, revision:1, submittedAt }`。
8. 提交后发 SSE 聚合进度信号（不含身份/内容）。

### 6.3 修改提交

1. 读取该玩家该 Day 的逻辑 Submission 与有效 revision（`invalidatedAt IS NULL`）。
2. 当前 revision 必须等于 `expectedRevision`；不匹配 409 `SUBMISSION_CONFLICT`。
3. 校验 Day 仍 OPEN/未截止（在事务内再次检查）。
4. 事务：
   - 条件更新旧有效 revision `invalidatedAt`；
   - 创建 revision+1；
   - `(submissionId, revision)` / `(submissionId, requestId)` / 部分唯一索引兜底。
5. 并发两个修改：
   - 只有一个能匹配 expectedRevision 并成功；
   - 另一个 409，不覆盖较新版本。
6. 返回新 revision ID/号。

### 6.4 幂等

- `requestId` 在同一逻辑 Submission 内唯一。
- 相同 requestId 重试：
  - payload 哈希一致：返回原 revision；
  - payload 不一致：409 `IDEMPOTENCY_CONFLICT`；
  - 即使 Day 已 locked/closed，原请求仍可返回原结果（网络重试友好）；新修改拒绝。
- `expectedRevision` 与 requestId 的关系：
  - 新 requestId 必须匹配 expectedRevision；
  - 同一 requestId 不重复检查 expectedRevision，直接返回原 revision。
- 不把 requestId 当 Submission ID 或 revision ID。

### 6.5 锁定/截止后

- `pauseDay` 后：拒绝提交/修改。
- `closesAt` 后：拒绝，Day 仍 OPEN。
- LOCKED/SETTLING/SETTLED：拒绝。
- 已存在 requestId 的幂等重放按 §6.4 返回原结果；新 requestId 拒绝。

### 6.6 自己的提交历史

`GET /api/games/:gameId/submissions?dayNumber=...&cursor=&limit=`

- 仅当前用户。
- 返回逻辑 Submission 与 revision 列表：
  - submissionId、dayNumber、revision、requestId?（可返回自己的）、payload、submittedAt、invalidatedAt、active 标记。
- 默认不返回其他玩家任何信息。
- 分页限制 ≤50。

---

## 7. 当前视图与公开报告

### 7.1 当前视图

`GET /api/games/:gameId`

- 要求注册用户且为 GamePlayer（管理员若不是参与者，用管理员公开视图）。
- 返回：

```json
{
  "gameId": "...",
  "gameType": "...",
  "gameName": "...",
  "mode": "PERSISTENT",
  "status": "ACTIVE",
  "revision": 0,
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
    "revision": 2,
    "revisionId": "...",
    "submittedAt": "..."
  },
  "view": { "...": "game projection" }
}
```

- `view` 来自 `definition.project(state, viewer)`；不得返回 `Game.state`。
- `ownSubmission` 只含自己的元数据；不返回 payload（payload 走自己的历史接口）或他人数据。
- `aggregate` 只有计数；不返回身份/修改次数/内容。

### 7.2 公开日报告

`GET /api/games/:gameId/history?cursor=&limit=`

- 仅返回 `GameDay.status=SETTLED` 且 `report` 非空的公开报告。
- P3-2 无 settle，因此正常返回空列表；接口预留给 P3-3。
- 报告来自 `GameDay.report`，不返回 Snapshot/state。
- 所有参与者可读；非参与者统一 404（P3-2 不提供公开分享）。

### 7.3 管理员公开视图

`GET /api/admin/games/:gameId`

- ADMIN。
- 返回游戏元数据、当前 Day、聚合提交进度、公开报告摘要。
- 不返回原始 Submission、`Game.state`、`GameSnapshot`。
- 管理员若不是参与者，不使用玩家投影；只读取公开数据。
- 秘密审计（如需要）另设权限边界、独立审计流程；P3-2 不实现。

---

## 8. 状态转换图

### 8.1 GameDay

```text
OPEN ──pause──► PAUSED ──resume──► OPEN

P3-3：
OPEN/LOCKED ──lock/pause──► LOCKED/PAUSED
LOCKED ──begin──► SETTLING ──apply──► SETTLED
SETTLING ──fail/recovery──► LOCKED
```

P3-2 实际写入：

- 只写 `OPEN ↔ PAUSED`。
- `LOCKED` 只读，用于拒绝提交；不实现 LOCKED 暂停/恢复。
- P3-3 才写 LOCKED 的暂停/恢复与结算状态。

### 8.2 Submission

```text
（无逻辑提交）
  └─ 首次提交 revision=1
       └─ 修改 revision=2（旧 revision invalidated）
            └─ 修改 revision=3 ...
                 └─ day 截止/暂停/锁定 → 拒绝新修改
```

- 同一 requestId 重试不产生新 revision。
- 并发修改只有一个成功。

---

## 9. 权限矩阵

| 操作 | 玩家（GamePlayer） | 管理员 | 非参与者 | 系统/SSE |
| --- | --- | --- | --- | --- |
| 创建长期游戏 | 否 | 是 | 否 | 否 |
| 查看当前视图 | 是（自己投影） | 仅管理员公开视图 | 否 | 否 |
| 提交/修改 Submission | 是（仅自己） | 仅当自己是参与者 | 否 | 否 |
| 查看自己的 Submission 历史 | 是 | 仅当自己是参与者 | 否 | 否 |
| 查看公开日报告 | 是 | 是（公开视图） | 否（P3-2 默认） | 否 |
| 查看聚合进度 | 是 | 是 | 否 | 否 |
| 暂停/恢复 Day | 否 | 是 | 否 | 否 |
| lock/preview/settle | 否 | P3-3 | 否 | P3-3 |
| 查看 GameSnapshot | 否 | 否（普通 API） | 否 | 否 |
| 秘密审计 | 否 | 独立授权 | 否 | 否 |

补充：

- 所有权限从 Session + DB 读取，不信任客户端 role/seat/userId。
- 玩家侧长期游戏私有接口：游戏不存在或玩家不是参与者，统一返回 **404**，不通过 403/404 差异暴露游戏是否存在。
- 快速游戏既有接口保持原权限语义（非玩家仍按 P2-A 的 403），不得为统一 404 改变快速游戏行为。
- 管理员 API 先校验 ADMIN，再校验资源；管理员公开视图只返回公开数据。
- 管理员作为玩家时，必须使用玩家投影；不得通过管理员接口获得额外秘密。
- `GameSnapshot.state` 不得进入普通 API、SSE、日志、错误详情。
- 审计不得记录 Submission payload、完整 state、秘密。

---

## 10. API 草案

### 10.1 玩家

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/games/:gameId` | 当前投影；仅参与者 |
| POST | `/api/games/:gameId/submissions` | 首次提交/修改 |
| GET | `/api/games/:gameId/submissions` | 自己的逻辑提交与 revision 历史 |
| GET | `/api/games/:gameId/history` | 公开日报告（P3-2 为空） |
| GET | `/api/games/:gameId/stream` | SSE 信号 |

### 10.2 管理员

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/admin/games` | 创建长期游戏与参与者 |
| GET | `/api/admin/games` | 管理员游戏列表（分页，用于创建超时后核对） |
| GET | `/api/admin/games/:gameId` | 管理员公开视图 |
| POST | `/api/admin/games/:gameId/days/:dayNumber/pause` | OPEN → PAUSED（仅 opensAt <= now < closesAt） |
| POST | `/api/admin/games/:gameId/days/:dayNumber/resume` | PAUSED(OPEN) → OPEN |

**P3-2 不提供**：

- `lock`
- `preview`
- `settle`
- `rollback`
- 邀请接受/自助加入

### 10.2.1 管理员游戏列表

`GET /api/admin/games?cursor=&limit=20`

- 仅 ADMIN。
- 按 `createdAt DESC, id DESC` 分页；cursor 同时携带 `createdAt` 与 `id`，使用复合条件查询，避免相同创建时间下重复/遗漏。
- 返回：

```json
{
  "games": [
    {
      "gameId": "...",
      "gameType": "persistent-demo",
      "mode": "PERSISTENT",
      "status": "ACTIVE",
      "createdAt": "...",
      "participantCount": 4,
      "currentDay": { "dayNumber": 1, "status": "OPEN" }
    }
  ],
  "nextCursor": "..."
}
```

- 不返回参与者秘密、Submission、Snapshot、Game.state。
- 用于创建请求超时后核对是否已创建；不宣称创建强幂等。
- 限流与管理员查询类操作分开配置。

### 10.3 创建响应

```json
{
  "gameId": "...",
  "dayNumber": 1,
  "opensAt": "...",
  "closesAt": "...",
  "participantCount": 4
}
```

不返回初始 state、seed、完整 config 或参与者秘密。

### 10.4 Submission 响应

```json
{
  "submissionId": "...",
  "revisionId": "...",
  "revision": 2,
  "submittedAt": "..."
}
```

### 10.5 错误语义

| 情况 | HTTP | code |
| --- | --- | --- |
| 未登录 | 401 | `UNAUTHENTICATED` |
| 玩家侧非参与者/游戏不存在 | 404 | `NOT_FOUND` |
| 管理员 API 非 ADMIN | 403 | `FORBIDDEN` |
| 非注册用户 | 403 | `REGISTERED_ONLY` |
| 游戏/日期不存在（已授权） | 404 | `NOT_FOUND` |
| Day 未开始 | 409 | `DAY_NOT_STARTED` |
| 非当前 Day | 409 | `DAY_NOT_CURRENT` |
| 已过 closesAt | 409 | `SUBMISSION_CLOSED` |
| Day PAUSED | 409 | `DAY_PAUSED` |
| Day LOCKED/SETTLING/SETTLED | 409 | `SUBMISSION_LOCKED` |
| expectedRevision 不匹配 | 409 | `SUBMISSION_CONFLICT` |
| requestId 内容冲突 | 409 | `IDEMPOTENCY_CONFLICT` |
| 游戏已结束 | 409 | `GAME_FINISHED` |
| 请求体非法 | 400 | `VALIDATION_FAILED` |
| 请求体过大 | 413 | `PAYLOAD_TOO_LARGE` |
| 限流 | 429 | `RATE_LIMITED` |
| 内部错误 | 500 | `INTERNAL` |

### 10.6 快速游戏路由兼容（P0）

现有路径已被快速游戏使用，不能新增冲突路由：

```text
GET /api/games/:gameId
GET /api/games/:gameId/stream
```

必须根据 `Game.mode` 分发：

- `QUICK`：调用现有快速游戏视图/SSE，响应结构、权限、刷新恢复、事件行为全部保持不变。
- `PERSISTENT`：调用长期游戏视图/SSE，玩家侧非参与者统一 404。
- `POST /api/games/:gameId/actions`：继续只服务快速游戏；长期游戏不接入。
- 不改变现有快速游戏的非玩家 403 行为。
- 不把长期游戏的 `day.updated` / `submission.progress` 事件发送给快速游戏订阅者。

验收必须包含快速游戏响应快照/回归测试，证明 P3-2 没有改变 P2-A/P2-B 行为。

---

## 11. 事务、并发与错误语义

### 11.1 创建

- 单事务创建 Game + GamePlayer + GameDay #1 + 审计。
- 人数/seat/用户校验在事务内重复一次，避免并发用户状态变化。
- 创建失败全部回滚。

### 11.2 Submission

- 事务内重新读取 Day 与 Submission；不能只依赖事务外检查。
- 条件更新旧 revision（`invalidatedAt IS NULL`）。
- 部分唯一索引 + `(submissionId,revision)` + `(submissionId,requestId)` 兜底。
- `expectedRevision` 乐观并发；冲突 409。
- 不在事务内发布 SSE；提交后发布。

### 11.3 Day 暂停/恢复

- 事务内条件更新 `status` 与 `pausedFrom`，count 校验。
- 恢复 OPEN 时计算新 `closesAt`；若 `pausedRemainingMs` 异常为空，拒绝。
- 写审计；提交后 SSE。

### 11.4 并发

- 提交 vs 截止：事务内重查 `now < closesAt`。
- 提交 vs 暂停/恢复：事务内检查 Day 状态。
- 两个修改：expectedRevision 只允许一个成功。
- 暂停/恢复同时：条件更新只允许一个成功；另一个 409/返回当前状态。
- 创建参与者重复：事务内唯一约束/校验。

---

## 12. SSE 设计

复用 `GET /api/games/:gameId/stream`，按 Game.mode 分发。

只发信号：

- `ready`：`{ gameId, mode, dayNumber, dayStatus, revision }`
- `game.updated`：`{ gameId, revision, status, dayNumber, dayStatus }`
- `day.updated`：`{ gameId, dayNumber, dayStatus }`
- `submission.progress`：`{ gameId, dayNumber, submittedCount, participantCount }`

约束：

- 不发 Submission payload、提交者身份、未提交者身份、Submission ID、Revision ID、修改次数、报告正文、Snapshot、完整 state。
- `day.updated` 不携带 `opensAt/closesAt`；客户端收到信号后重新拉取自己有权查看的视图。
- `submission.progress` 只公开聚合计数；不广播“谁提交了”。
- 快速游戏 SSE 行为不变；长期游戏事件不得发送给快速游戏订阅者。
- 订阅前校验 Session + GamePlayer（玩家侧）；管理员公开视图不通过玩家 SSE 获取秘密。
- 事务提交后发布。
- P3-2 不新增 WebSocket/Redis。

---

## 13. 存储映射（无 Schema 变更）

| 需求 | 现有字段 |
| --- | --- |
| 当前 Day | `GameDay` 查询（voidedAt null, status != SETTLED） |
| 周期时间 | `GameDay.opensAt/closesAt` |
| 暂停冻结 | `GameDay.pausedFrom/pausedRemainingMs/pausedAt` |
| 提交/修订 | `Submission` + `SubmissionRevision` |
| 幂等 | `SubmissionRevision.requestId` |
| 并发 | `expectedRevision` + 部分唯一索引 |
| 聚合进度 | COUNT Submission 有效 revision |
| 公开报告 | `GameDay.report` |
| 快照 | `GameSnapshot`（P3-2 不返回） |
| 周期默认 | `Game.config.cycle` |

**P3-2 不新增迁移。** 如果实现时发现必须增加字段，停止并报告结构缺陷与迁移方案。

---

## 14. 测试计划

### 14.1 创建

- ADMIN 创建成功；非 ADMIN 403。
- 人数/seat 重复/越界/非注册/匿名/不存在用户拒绝。
- 事务回滚：参与者或 day 创建失败不留 Game。
- `Game.config.cycle` 与 Day #1 opensAt/closesAt 正确。
- 创建后 GamePlayer 固定。

### 14.2 Submission

- 首次提交 revision1。
- 修改 revision2，旧 revision invalidated。
- 同 requestId 重试返回原结果；payload 不同 409。
- expectedRevision 冲突 409。
- 并发两个修改只有一个成功。
- 截止/暂停/LOCKED/非当前 day 拒绝。
- 非参与者 404；非注册 403。
- 自己的历史只含自己；分页。

### 14.3 Day

- 当前 Day 查询唯一。
- pause OPEN 冻结 remaining；resume 顺延 closesAt。
- `now < opensAt` 暂停拒绝 `DAY_NOT_STARTED`。
- `now >= closesAt` 暂停拒绝 `SUBMISSION_CLOSED`。
- `LOCKED`/`SETTLING`/`SETTLED` 暂停拒绝。
- 已暂停重复暂停拒绝。
- 不自动 lock/settle。

### 14.4 View/权限/兼容

- 玩家投影只含自己的提交/私有状态；不含他人 payload/state。
- 聚合只有计数；无身份/Submission ID/Revision ID/修改次数。
- 管理员公开视图不含 submissions/state/snapshot。
- 管理员作为参与者时使用玩家投影；不能通过管理员接口看他人提交。
- 非参与者/不存在游戏统一 404（玩家侧）。
- 快速游戏 `GET /api/games/:gameId` 与 `/stream` 响应/权限/事件回归测试通过。
- GameSnapshot 不在任何 API 响应。
- SSE 事件无秘密；长期事件不发送给快速订阅者。
- 公开历史只含 settled report（P3-2 为空）。

### 14.5 回归

- P1/P2/P3-1 82 项测试保持通过。
- `npm run verify` 通过。

---

## 15. 风险与剩余开放问题

已确认决策不再作为开放项：

- 管理员分配参与者（无邀请接受）。
- 创建接口不保证强幂等，前端防重试 + 超时先查询。
- OPEN 只在 `opensAt <= now < closesAt` 暂停；LOCKED 暂停/恢复留 P3-3。
- P3-2 历史为空；SSE 新增 `day.updated` / `submission.progress`。
- 管理员公开视图正式保留；玩家侧非参与者 404。
- 周期配置由定义默认值 + 服务端校验；最终固化到 Game/Day。
- 管理员作为参与者使用玩家投影；公开聚合不暴露身份/ID。

剩余风险/待实现细节：

1. **创建强幂等**：仍未持久化 request ID；前端必须防重复，服务端审计不能替代幂等。
2. **限流阈值**：创建、提交、查询、暂停/恢复分别配置，具体数值实现时校准。
3. **快速游戏兼容性**：`GET /api/games/:gameId` 与 `/stream` 必须按 Game.mode 分支，P0 回归测试。
4. **周期时间**：`firstDayOpensAt` 必须显式时区偏移；后续 Day 由结算事务写入，不按 dayNumber 推算。
5. **管理员参与者的秘密**：需要自动权限测试证明管理员不能通过管理 API 看他人 Submission。
6. **公开历史为空**：P3-2 不产生报告；P3-3 接入结算报告。
7. **LOCKED 读路径**：P3-2 只读取/拒绝提交，不实现暂停/恢复；测试不构造生产状态。
8. **邀请接受流程**：未来若需要 token/接受/拒绝，另行设计，不属于 P3-2。

---

## 16. 实施计划

详细拆分：`docs/decisions/p3-2-implementation-plan.md`

---

## 17. 结论

P3-2 只建立长期游戏的服务层与 HTTP 边界：

- 管理员创建固定参与者名单；
- 玩家在 OPEN 窗口内提交/修订；
- requestId 幂等、expectedRevision 并发保护；
- 当前 Day 查询、暂停冻结/恢复顺延；
- 玩家投影、自己的历史、公开计数/报告、管理员公开视图；
- 不实现 lock/settle/rollback/调度器/秘密审计/UI。

在架构审查通过前不写 P3-2 代码。
