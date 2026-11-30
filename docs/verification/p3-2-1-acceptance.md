# P3-2-1 验收报告：管理员创建服务与管理员 API

> 日期：2026-11-24
> 状态：**P3-2-1 完成，等待负责人审查；P3-2-2 未开始；未 commit/push**
> 范围：长期游戏创建服务、管理员创建 API、管理员游戏列表 API
> 不包含：Day 查询/暂停恢复、Submission、投影/SSE、lock/settle/rollback/调度器、长期游戏 UI

---

## 1. 实施内容

### 1.1 创建服务

`src/platform/persistent/create-game.ts`

- 仅 ADMIN；服务内再次校验 admin role/status。
- 管理员分配参与者（Admin-assigned participants），不实现邀请接受流程。
- 校验：
  - 参与者数量符合 `meta.players.min/max`；
  - userId 不存在/重复拒绝；
  - seat 必须全部提供或全部省略；重复/负数拒绝；
  - 用户必须 ACTIVE、非 anonymous；
  - 周期配置合法。
- 周期配置：
  - 来自 `PersistentGameDefinition.cycleDefaults`；
  - 可选 `cycle` 覆盖 `totalDays/submissionDurationMs/timezone/firstDayOpensAt`；
  - `firstDayOpensAt` 必须带显式时区偏移；
  - 最终固化到 `Game.config.cycle`；
  - Day #1 保存实际 `opensAt/closesAt`。
- 单事务创建：
  - `Game`（mode=PERSISTENT、status=ACTIVE、state、seed、config、phase）；
  - `GamePlayer`（固定 seat/displayName）；
  - `GameDay #1`（OPEN、dayNumber=1、实际 opensAt/closesAt）；
  - `AdminAuditLog`（`PERSISTENT_GAME_CREATED`，与创建同事务）。
- 创建接口**不保证强幂等**；前端防重复，超时先查询列表。

### 1.2 管理员游戏列表

`src/platform/persistent/admin-games.ts`

`GET /api/admin/games?cursor=&limit=20`

- 仅 ADMIN。
- 仅 `mode=PERSISTENT`。
- `createdAt DESC, id DESC` 分页。
- 返回：
  - gameId、gameType、mode、status、createdAt、participantCount、currentDay（dayNumber/status）。
- 不返回玩家秘密、Submission、Snapshot、Game.state。
- 用于创建超时后核对是否已创建，不替代强幂等。

### 1.3 API 路由

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/admin/games` | 创建长期游戏 |
| GET | `/api/admin/games` | 管理员游戏列表，分页 |

- 所有 mutation 校验 Origin；请求体 64 KB 上限。
- 创建限流 5/小时/管理员；列表 60/分钟/管理员。
- 非 ADMIN 403。
- 响应 `Cache-Control: no-store`。

---

## 2. 数据库

**无新增迁移。**

复用 P3-1：

- `Game`：mode PERSISTENT。
- `GamePlayer`：固定参与者。
- `GameDay`：Day #1 OPEN。
- `AdminAuditLog`：创建审计。
- `Game.config.cycle`：最终周期配置（JSON）。

---

## 3. 测试结果

```text
Test Files  20 passed (20)
Tests       86 passed (86)
```

P3-2-1 新增 4 项测试：

- 创建 Game + 固定参与者 + Day #1 + 审计原子成功。
- 非法参与者/重复 userId/重复 seat/人数不足/匿名用户/非法周期/非管理员拒绝；失败后无残留 Game/GameDay/GamePlayer/审计。
- 管理员列表：仅 PERSISTENT、分页、无 state/players/submissions 秘密。
- HTTP 路由：管理员创建/列表成功；游客创建/列表 403。

覆盖重点：

- 事务原子性：失败输入不留下 Game/参与者/Day/审计。
- 参与者与 seat 约束：重复/越界/匿名/未注册拒绝。
- 创建审计：与创建同事务写入。
- 管理员权限边界：非 ADMIN 403。
- 周期校验：totalDays/duration/timezone/显式偏移。
- 列表分页与秘密字段隔离。
- 快速游戏既有代码未修改；本轮没有新增冲突路由。

---

## 4. 完整验证

```text
npm run lint      通过
npm run typecheck 通过
npm run test      86/86 通过
npm run build     通过
```

构建新增路由：

```text
GET  /api/admin/games
POST /api/admin/games
```

`prisma validate` / 既有 7 个迁移保持通过；无新增 Schema migration。

---

## 5. 已知问题与限制

1. 创建接口弱幂等：无持久化 creationRequestId；管理员必须用列表核对，不能盲目重试。
2. 管理员列表的 cursor 非法会返回 400；未实现按名称/类型搜索。
3. `persistent-fixture` 仅用于内部测试；当前没有产品长期游戏定义，真实创建 API 会在缺少注册定义时返回 404。
4. 长期游戏参与者必须注册；邀请接受流程未实现。
5. P3-2-1 不实现 Day 暂停/恢复、Submission、投影/SSE、lock/settle/rollback。
6. `GameSnapshot` 未读取/返回。
7. 未实现长期游戏 UI。
8. 快速游戏既有行为未修改；P3-2-4 才需要显式 mode 分发（本轮创建/列表不触碰快速路由）。

---

## 6. Git

未 commit，未 push。P3-2-1 改动仍在工作区。

---

## 7. 审查请求

请确认：

1. 创建服务的事务/参与者/seat/周期校验是否满足要求。
2. 管理员创建与列表 API 的响应与分页是否接受。
3. 创建弱幂等 + 列表核对的方案是否接受。
4. 是否批准进入 P3-2-2（当前 Day、OPEN↔PAUSED、管理员公开视图）。
