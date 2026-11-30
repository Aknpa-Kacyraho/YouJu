# T-075 反馈入口：站内反馈表 + 管理员列表

> 日期：2026-11-28
> 结论：**最小可用反馈入口已完成：玩家可从大厅/结算页提交，游客可用；反馈自动关联真实参与过的对局；管理员通过 TOTP 权限查看只读列表。**
> 边界：未部署、未连 VPS、未执行生产 migration、未 commit。P4-1/T-076 上线硬门禁未完成。
> 后续：T-079 已补房间成员校验与响应丢失幂等重试（无新迁移），见 `t-079-feedback-reliability.md`。

## 1. 数据模型

新增 additive migration `20261128043823_feedback_entry`：

```sql
CREATE TABLE "Feedback" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "gameType" TEXT,
  "gameId" TEXT,
  "roomCode" TEXT,
  "pagePath" TEXT,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("userId") REFERENCES "user" ("id") ON DELETE CASCADE
);
CREATE INDEX "Feedback_createdAt_idx" ...;
CREATE INDEX "Feedback_userId_createdAt_idx" ...;
CREATE INDEX "Feedback_gameType_createdAt_idx" ...;
```

- 不修改既有表；不改旧游戏/个人站数据。
- 升级与回滚已在旧库副本验证：`t-075-local-migration-compatibility.md`。

## 2. API

### `POST /api/feedback`

- `requireUser`：登录玩家和游客都可提交；`userId` 只取 Session，忽略请求体伪造值。
- 类型：`BUG` / `IDEA` / `OTHER`。
- 正文：trim 后 10–1000 字；拒绝控制字符；不渲染 HTML。
- 可选上下文：
  - `gameId`：只有提交者确实是该局玩家时才关联；`gameType` 从数据库取，忽略客户端伪造。
  - `gameType`：无 `gameId` 时只接受已注册的公开游戏。
  - `roomCode`：只接受数据库中存在的房间。
  - `pagePath`：只存路径，去掉 `?query` / `#hash`，不存 token。
- 限流：同一用户 3 次/小时；同一 IP 30 次/小时。
- 返回：`{ feedback: { id, createdAt } }`；不返回其他玩家反馈。

### `GET /api/admin/feedback`

- `requireAdmin`：ADMIN + ACTIVE + 已完成 TOTP 验证。
- 限流：60 次/分钟/管理员。
- 按 `createdAt desc, id desc` 返回；`limit` 1–100，默认 50；cursor 分页。
- 字段：type、body、gameType、gameId、roomCode、pagePath、提交者昵称、是否游客、createdAt；不返回邮箱。
- 只读；没有回复、状态流转、统计、复杂筛选。

## 3. UI

- `/feedback`：类型、正文、字数、上下文说明、错误/成功态；游客提示；375 可完整操作。
- 入口：
  - `/rooms` 大厅“反馈与建议”；
  - 《共谋》结算“反馈这局”；
  - 示例游戏结算“反馈这局”。
- `/admin/feedback`：只读列表、时间倒序、加载更多、空/错误态；未完成 TOTP 时指向 `/admin/security`。
- 375 实测：反馈表单 `scrollWidth=360`（<375），无 <44px 按钮；管理员列表修复长邮箱换行后 `scrollWidth=375`；桌面 1280 正常。
- 截图：
  - `t-075-feedback-form-375.png`
  - `t-075-feedback-success-375.png`
  - `t-075-feedback-form-desktop.png`
  - `t-075-admin-feedback-375.png`
  - `t-075-admin-feedback-desktop.png`

## 4. 测试

`tests/integration/feedback.test.ts`：**3/3 通过**。

- 未登录 401；游客可提交；伪造 `userId` 被忽略。
- 类型/长度/控制字符校验。
- 同用户第 4 次 429。
- 游戏上下文：真实玩家提交时以数据库 `gameType` 为准；非玩家提交不关联对局。
- 管理员列表：未登录 401、普通玩家 403、TOTP 管理员 200；倒序；cursor 分页；无效 cursor 400；响应不含邮箱。
- 迁移：旧库副本应用三条 pending migration 后数据保留，`Feedback` 表/索引可用；回滚到基线后 `Feedback` 表不存在。

全量 `npm.cmd run verify`：**57 文件 / 311 项通过，退出码 0**（本次反馈功能完成时）。

## 5. 未做 / 风险

- 不做回复、状态流转、统计图表、复杂筛选、导出。
- 管理员列表暂无“标记已读”；后续需要时再加，不在本次范围。
- `pagePath` 与可选上下文来自客户端；`gameId` 已做玩家归属校验，`roomCode` 已做存在校验，但仍不是强审计数据。
- 限流为进程内单实例；与平台现有假设一致。
- 反馈正文只存 DB；日志只记 `http_request` 摘要，不记正文。
- VPS 真实 age 备份、离线副本、独立恢复、生产 migration 仍未执行（T-076）；P4-1 未签署，play 仍 404。
