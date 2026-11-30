# T-075 本地部分：生产迁移兼容与回滚演练

> 日期：2026-11-28
> 结论：**三条 pending migration（含反馈入口）在旧开发库副本上按顺序成功应用；代表数据未丢失；索引/新表符合预期；从迁移前基线恢复可回到旧 schema 且数据完整。**
> 边界：**仅本地副本，未连接 VPS、未执行生产 migration、未部署、未 commit。** 不能替代 P4-1 真实备份/离线副本/独立恢复。

## 1. 背景

`data/youju.db` 当前曾有两条 pending migration，加上反馈入口后共三条：

1. `20261124120000_p3_3_snapshot_attempt_identity`
2. `20261126120000_p4_2_3_admin_totp`
3. `20261128043823_feedback_entry`（新增 `Feedback` 表）

开发库本身为空（0 user / 0 Room / 0 Game / 0 GameSnapshot），因此没有直接用它做数据保留验证，而是：

1. 用 SQLite `VACUUM INTO` 生成一致性副本；
2. 在副本中插入代表数据（user / Game / GameSnapshot）；
3. 保存迁移前基线副本；
4. 对副本执行 `prisma migrate deploy`；
5. 校验数据、索引、外键与 JSON 往返；
6. 从基线副本恢复，验证旧 schema 与数据完整。

## 2. 迁移内容审查

### `20261124120000_p3_3_snapshot_attempt_identity`

```sql
DROP INDEX "GameSnapshot_gameId_dayNumber_label_key";
CREATE INDEX "GameSnapshot_gameId_dayNumber_idx" ON "GameSnapshot"("gameId", "dayNumber");
```

- 删除旧唯一索引，改为非唯一查询索引。
- 替换唯一性已由既有 `GameSnapshot_gameId_settleAttemptId_key` 保证。
- 不删除表/列/行。
- 代码不依赖旧索引名（`src/**` 无 `GameSnapshot_gameId_dayNumber_label` 引用）。

### `20261126120000_p4_2_3_admin_totp`

- `ALTER TABLE "user" ADD COLUMN "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false`。
- 新建 `twoFactor` 表 + `secret` / `userId` 索引。
- 纯增量；旧代码不读新列/新表时不受影响；新代码必须先迁移后启动。

### `20261128043823_feedback_entry`

```sql
CREATE TABLE "Feedback" (...);
CREATE INDEX "Feedback_createdAt_idx" ...;
CREATE INDEX "Feedback_userId_createdAt_idx" ...;
CREATE INDEX "Feedback_gameType_createdAt_idx" ...;
```

- 新建 `Feedback` 表，外键 `userId → user.id ON DELETE CASCADE`。
- 不修改既有表结构；不触碰旧游戏/个人站数据。
- `type`、`body` 等由 API Zod 校验；表本身只做存储。

## 3. 执行与结果

### 3.1 迁移前

- 副本 `PRAGMA integrity_check`：`ok`
- `PRAGMA foreign_key_check`：空
- 代表数据：user=1、Game=1、GameSnapshot=1（含 `settleAttemptId=attempt-1`）
- `prisma migrate status`：三条 pending，符合预期

### 3.2 应用迁移

```text
Applying migration `20261124120000_p3_3_snapshot_attempt_identity`
Applying migration `20261126120000_p4_2_3_admin_totp`
Applying migration `20261128043823_feedback_entry`
All migrations have been successfully applied.
```

### 3.3 迁移后校验

- `integrity_check`：`ok`
- `foreign_key_check`：空
- 原 user / Game / GameSnapshot 均保留；user 的 `twoFactorEnabled=0`
- `twoFactor` 表存在
- `Feedback` 表存在；`id/userId/type/body/gameType/gameId/roomCode/pagePath/createdAt` 字段齐全；三个索引存在；可插入并读回反馈行
- 旧唯一索引 `GameSnapshot_gameId_dayNumber_label_key` 已不存在
- 新唯一索引 `GameSnapshot_gameId_settleAttemptId_key` 存在
- 非唯一索引 `GameSnapshot_gameId_dayNumber_idx` 存在
- 同一 `gameId/dayNumber`、不同 `label`、不同 `settleAttemptId` 的第二条快照可插入
- 重复 `gameId/settleAttemptId` 被唯一约束拒绝
- `npx tsx scripts/verify-db.ts`：`SQLite Json round-trip: OK`

### 3.4 回滚演练

从迁移前基线副本恢复到新文件：

- `integrity_check`：`ok`
- `foreign_key_check`：空
- user / Game / GameSnapshot 数量与迁移前一致（1/1/1）
- `user.twoFactorEnabled` 列不存在
- `twoFactor` 表不存在
- `Feedback` 表不存在
- 旧唯一索引 `GameSnapshot_gameId_dayNumber_label_key` 存在

说明：生产回滚应恢复**迁移前一致性备份**，不是对迁移后的库执行反向 SQL。真正的加密备份/解密恢复路径仍以 P4-1 为准。

开发库 `data/youju.db` 随后由 `prisma migrate dev` 升级到 10 条 migration，`prisma migrate status` 显示 `Database schema is up to date!`；开发库本身未删除、未重置。

## 4. 生产升级顺序

1. 本地构建新镜像并传输；不在 VPS 构建。
2. 停旧 app，保留旧镜像。
3. `npm run db:deploy`：备份 → age 加密 → `prisma migrate deploy`；任一步失败停止。
4. 启动新 app，检查 health、登录、房间、对局、SSE、管理员 TOTP。
5. 失败则停新 app，恢复迁移前备份，启动旧镜像；不自动 down migration。
6. 新代码必须在迁移完成后启动；不能先启新代码再迁移。

详见 `docs/ops.md` 5.5.1。

## 5. 未验证

- VPS 真实生产库的数据量、磁盘空间、SQLite 锁、备份耗时。
- `db:deploy` 在 VPS 上调用真实 age/tools 容器的完整链路。
- 迁移后真实应用健康、SSE、管理员 TOTP 登录。
- 独立机器使用离线私钥恢复。
- 生产回滚的 RTO/RPO 实测。

这些属于 P4-1/T-076 的 VPS 授权范围；本地兼容通过不等于上线门禁完成。
