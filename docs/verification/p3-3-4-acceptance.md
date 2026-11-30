# P3-3-4 最终验收报告：长期游戏结算系统端到端验收

> 日期：2026-11-24
> 状态：**P3-3-4 已通过最终架构验收（2026-11-24）；P3 长期游戏结算系统正式完成；P4 规划阶段；未 commit/push**
> 范围：LOCK、PREVIEW、SETTLE、RECOVERY、ROLLBACK、PAUSE/RESUME、公开历史、SSE、QUICK 回归
> 环境：生产构建 `.next` + `next start` 真实进程 + 独立 SQLite 数据库

---

## 1. 验收结论

| 验收项 | 结果 |
| --- | --- |
| 真实服务器重启 E2E | 通过 |
| 管理员/玩家 HTTP 端到端 | 通过 |
| 权限矩阵与秘密隔离 | 通过 |
| 公开日报告与历史接口 | 通过 |
| RECOVERY 启动恢复 | 通过 |
| ROLLBACK / 暂停 / 并发回归 | 通过 |
| SSE 事件与客户端刷新 | 通过 |
| QUICK 回归 | 通过 |
| `npm run verify` | 通过 |

关键数字：

```text
Vitest:        29 files / 141 tests passed
HTTP E2E:      52/52 checks passed
Restart E2E:   17/17 checks passed
```

---

## 2. 真实服务器重启 E2E

### 2.1 环境

- 生产构建：`npm run build`
- 真实进程：`node node_modules/next/dist/bin/next start -p 3210`
- 独立数据库：`data/p3-3-4-restart.db`
- 失败注入数据库：`data/p3-3-4-failure.db`
- 证据：`data/p3-3-4-restart-evidence.json`

### 2.2 主流程

1. 迁移独立数据库。
2. 启动生产服务器并等待 `/api/health`。
3. 通过服务层创建：
   - 一个推进到 `SETTLING` 的长期游戏；
   - 一个已经 `SETTLED`、Game `FINISHED` 的长期游戏。
4. 确认数据库中的 Day 已持久化为 `SETTLING`。
5. 停止服务器进程。
6. 使用同一数据库重新启动生产服务器。
7. `/api/health` 成功返回时，立即查询数据库：
   - Day 已恢复为 `LOCKED`；
   - `settleAttemptId` 已清空；
   - `settlementSeed`、`previewHash`、`previewedAt` 保持不变；
   - `interruptedAt` 已写入；
   - `settleError="interrupted"`。
8. 校验 `SETTLE_INTERRUPTED` 审计：
   - `actorId="system"`；
   - detail 包含 `actorType="SYSTEM"`；
   - SYSTEM 用户 `name=SYSTEM`、`status=SUSPENDED`。
9. 校验原本 `SETTLED` 的 Day 未受影响。

结果：**17/17 checks passed**。

### 2.3 恢复失败注入

- 在失败数据库中创建 `SETTLING` Day。
- 预先占用 `system@youju.invalid`，但使用不同用户 ID。
- 启动生产服务器：
  - instrumentation hook 抛错；
  - `/api/health` 未成功响应；
  - 服务器未对外提供服务。

证据中的关键错误：

```text
Error [PrismaClientKnownRequestError]: An error occurred while loading instrumentation hook:
Unique constraint failed on the fields: (`email`)
```

结果：**恢复失败阻止服务正常启动/对外服务**。

---

## 3. HTTP 端到端验收

### 3.1 环境

- 真实生产服务器：`next start -p 3220`
- 独立数据库：`data/p3-3-4-http.db`
- 真实 Better Auth Session Cookie
- 证据：`data/p3-3-4-http-evidence.json`

结果：**52/52 checks passed**。

### 3.2 覆盖内容

#### 权限与秘密隔离

- ADMIN 创建长期游戏。
- 管理员公开视图不返回 state、settlementSeed、Snapshot、Submissions。
- 非参与者玩家视图 404。
- 非参与者历史 404。
- 非管理员访问管理端点 403。
- 游客访问长期游戏视图 403（registered-only）。
- 游客访问管理端点 403。
- 玩家 Submission 历史只返回自己的 Revision。
- 公开历史只返回已结算 Day 的报告，不含 state/payload/Snapshot。
- SSE 数据不含 state/payload/Snapshot/settlementSeed。

#### 结算流程

- OPEN 暂停 → 玩家看到 PAUSED → PREVIEW 被拒绝 → 恢复 OPEN。
- LOCK → PREVIEW → SETTLE。
- 结算创建下一 Day。
- 同 attempt 重放返回已有结果，`idempotent=true`。
- 不同 attempt 返回 409。
- 回滚空下一 Day 的已结算 Day。
- 回滚后 Game revision 递增、Day 回到 LOCKED、公开历史移除该 Day。
- 回滚后重新 PREVIEW/SETTLE，复用 Day 2。
- LOCKED Day 暂停/恢复；PAUSED 拒绝 PREVIEW。
- 最终结算 Game FINISHED，无下一 Day。
- 玩家视图报告 FINISHED。

#### SSE

- 事务提交前不发送成功结算事件。
- 提交后收到 `day.updated(SETTLED)`、下一 Day `OPEN`、`game.updated`。
- SSE 不含秘密。
- 客户端收到事件后重新获取授权视图，看到下一 Day。
- 重复信号/重复读取不产生状态重复变更。

#### QUICK 回归

- 创建房间、4 名玩家加入、启动 `demo-quick`、玩家视图可读。
- 完整 QUICK 规则、GameAction 幂等、revision 并发、私有手牌投影等由 Vitest 回归覆盖。

---

## 4. 自动化测试

```text
Test Files  29 passed (29)
Tests       141 passed (141)
```

新增/覆盖：

- SYSTEM actor 并发幂等创建。
- SYSTEM actor 属性漂移拒绝覆盖。
- 真实重启恢复。
- 恢复失败阻止服务。
- HTTP 管理员/玩家流程。
- 权限、秘密隔离、历史、SSE。
- 回滚重结算、LOCKED 暂停、最终结算。
- QUICK 房间/开局 smoke。

---

## 5. 完整验证

```text
npm run verify
- lint 通过
- typecheck 通过
- test 141/141 通过
- build 通过
```

Prisma：

- 8 个 migration 全部可应用。
- `prisma generate` 通过。
- Snapshot 身份为 `(gameId, settleAttemptId)`，label 非唯一。
- 无新增未说明的 schema/migration 变更。

---

## 6. 文件变更

```text
新增：
scripts/p3-3-4-seed.ts
scripts/p3-3-4-restart-e2e.mjs
scripts/p3-3-4-http-seed.ts
scripts/p3-3-4-http-acceptance.mjs
docs/verification/p3-3-4-acceptance.md

修改：
src/platform/audit/system-actor.ts（并发幂等 + 属性校验）
tests/integration/persistent-recovery-rollback.test.ts
AGENTS.md / PROJECT_PLAN.md / README.md
docs/decisions/p3-3-settlement-design.md
docs/decisions/p3-3-implementation-plan.md
docs/verification/p3-3-3-acceptance.md
ARCHITECTURE.md（Snapshot schema 已同步）
```

---

## 7. 残余风险与边界

1. **无长期游戏 UI**：P3-3-4 的 HTTP 验收覆盖 API；没有长期游戏管理/玩家 UI。
2. **QUICK HTTP 仅 smoke**：QUICK 完整规则由 Vitest 回归覆盖，HTTP 仅验证房间/开局/视图未回归。
3. **单实例**：SSE Hub、限流器、恢复与结算事务仍假设单 Node 进程 + SQLite。
4. **Snapshot 保留**：同日多份 Snapshot 会持续增长，P3 MVP 不自动清理。
5. **SYSTEM actor**：固定 `system` 用户行必须保留；属性不符会阻止启动，不静默覆盖。
6. **Room 边界**：长期游戏创建不自动关联 Room；存在关联 Room 时 apply/rollback 已对称处理。
7. **恢复失败**：当前行为是阻止服务启动；尚未实现自动告警/运维面板。
8. **未 commit / 未 push**：P3 已验收，但所有改动仍保持工作区状态。
