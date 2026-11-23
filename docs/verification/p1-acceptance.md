# P1 正式认证验收报告

> 日期：2026-11-23
> 范围：P1 认证子阶段（Session 策略、Schema、邀请码、注册/登录/登出、游客、游客升级、权限、管理员 CLI、测试）
> 状态：**认证子阶段完成，等待负责人验收；房间系统尚未开始。**
> 未提交 Git commit，未推送远程。

---

## 1. 已确认的安全策略（方案 A）

- 接受 Better Auth 1.7.27 默认 Session Token 存储，不实现自定义 Session Adapter，不回退自建认证。
- Session 有效期 **7 天**。
- `BETTER_AUTH_SECRET` 独立于数据库，不提交 Git、不输出日志。
- 数据库文件权限、备份加密、备份与数据库分离：已写入 `docs/ops.md`，P4 部署时强制执行并验证。
- 已实现 Session 撤销：
  - 当前用户全部设备：`POST /api/auth/logout-all`
  - 管理员撤销指定用户：`POST /api/admin/users/:id/sessions/revoke`
  - 全量撤销应急：`POST /api/admin/security/revoke-all-sessions`
  - CLI：`npm run admin:revoke-sessions`
- Secret 轮换流程已写入 `docs/ops.md`：更新 secret → 重启 → 全量撤销 Session → 记录 → 通知用户。
- P4 必须验证 HTTPS + Cookie `Secure`；公网部署前管理员必须启用 TOTP。

## 2. Schema 与迁移

- `User.role`：非空，默认 `PLAYER`。
- `User.status`：非空，默认 `ACTIVE`。
- `User.isAnonymous`：非空，默认 `false`。
- 新增：
  - `InviteCode`
  - `InviteRedemption`（`PENDING / CONSUMED / RELEASED`）
  - `AdminAuditLog`
  - `GuestLink`
- 新迁移：`20261123102928_p1_auth_invites`
- SQLite 迁移使用 `coalesce` 回填旧数据后重建 `user` 表，未丢失已有字段。
- 客户端注册或 update-user 提交 `role/status` 均被忽略/拒绝；数据库保持 `PLAYER/ACTIVE`。

## 3. 邀请码事务边界

不能把 Better Auth 注册放进平台事务，因此采用两阶段预占：

1. **reserve**：单事务条件更新 `usedCount`（`revokedAt IS NULL`、未过期、`usedCount < maxUses`），写 `PENDING` 预占，TTL 15 分钟。
2. **Better Auth signUp**：事务外执行。
3. **consume**：成功后标记 `CONSUMED` 并绑定 userId；不释放名额。
4. **release**：注册失败标记 `RELEASED` 并减回次数；只有 `PENDING` 可释放，重复释放不重复扣减。
5. **过期对账**：释放前检查邮箱是否已有用户；有则按 `CONSUMED` 处理，避免“用户已创建但 consume 前崩溃”导致超额使用。
6. **撤销**：立即阻止新预占；已预占的 15 分钟窗口仍允许完成，避免注册中途被抢名额。

并发测试：`maxUses=1` 两个并发预占，只有一个成功，`usedCount=1`，无超额。

## 4. 游客升级事务

- Better Auth `onLinkAccount` 在创建新账号后、删除匿名用户前调用。
- `runGuestLinkMigration` 在单个 Prisma 事务内：
  - 先查 `GuestLink` 做幂等；
  - 执行迁移步骤；
  - 写 `GuestLink`；
  - 写 `AdminAuditLog`。
- 任一步抛错 → 事务回滚 → 回调失败 → Better Auth 保留匿名用户与数据。
- P1 阶段还没有游戏表，迁移步骤列表为空；已用合成步骤测试“写入后抛错”的回滚，以及重复调用幂等。
- **P2 引入 GamePlayer/GameAction/Submission 后必须追加真实迁移步骤并重跑失败/冲突测试。**

## 5. 权限

- `requireUser` / `requireRegistered` / `requireAdmin` 全部从服务器 Session + 数据库读取；不信任客户端 `role/userId`。
- `getCurrentSession` 每次从数据库读取 `role/status`；未知状态按 `SUSPENDED` 处理（fail-closed）。
- 自定义认证/管理 mutation 额外做 Origin 同源校验（`src/lib/request.ts`）；非法或缺失 Origin 返回 403。Better Auth 内置端点由它自身校验。
- 管理员接口均要求 `ADMIN`，并写 `AdminAuditLog`：
  - 邀请码生成/撤销
  - 用户封禁/恢复
  - 角色变更（不能移除最后一个管理员，不能移除自己）
  - 撤销用户 Session
  - 全量 Session 撤销
- 普通用户访问 `/api/admin/invites` 实测 403。

## 6. 管理员初始化

```powershell
$env:ADMIN_PASSWORD="至少10位密码"
npm.cmd run admin:create -- admin@example.com "管理员昵称"
```

- 新用户通过 Better Auth 创建；已有用户直接提升。
- 强制 `role=ADMIN`、`status=ACTIVE`。
- 删除 CLI 顺带产生的 Session，避免留下未知登录态。
- 写 `AdminAuditLog`。
- 不打印密码。

## 7. 测试结果

### 7.1 Vitest

```text
Test Files  7 passed (7)
Tests       25 passed (25)
```

覆盖：

- Better Auth 注册/会话（7 天）/密码哈希。
- `requireUser` / `requireRegistered` / `requireAdmin`。
- 封禁用户后拒绝访问。
- 游客不能访问注册功能。
- `logout-all`。
- 客户端 update-user 注入 role/status 被拒绝。
- 普通用户不能修改账号状态；管理员可以。
- 同源校验：合法 Origin 通过，非法/缺失 Origin 被拒绝。
- 邀请码：预占/消费/释放、并发超额、撤销、过期、使用情况、邮箱脱敏。
- 游客迁移：失败回滚、幂等。
- SQLite JSON 与 PRAGMA。

### 7.2 独立验收库 HTTP 测试

`scripts/p1-acceptance.mjs` 在独立 `data/acceptance.db` 上实际调用 Next 16 HTTP：

```text
[acceptance] 25/25 checks passed
```

覆盖：

- health、管理员登录。
- 管理员生成邀请码。
- 邀请码注册成功。
- Session Cookie `Max-Age=604800`，数据库生命周期 7.00 天。
- 邀请码用尽后 409。
- 重复邮箱注册失败后邀请码次数回滚为 0。
- 普通用户访问管理接口 403。
- 游客创建、昵称、`isAnonymous=true`。
- 游客升级注册成功，`GuestLink` 写入，匿名用户被删除。
- 管理员撤销邀请码，撤销后注册 422。
- `logout-all` 后旧 Session 失效。
- AdminAuditLog 有记录。

### 7.3 质量检查

```text
npm run verify
lint      ✅
typecheck ✅
test      ✅ 25/25
build     ✅
```

Next 16 生产构建包含全部认证/管理路由。

## 8. 变更文件

| 类别 | 文件 |
| --- | --- |
| Schema/迁移 | `prisma/schema.prisma`、`prisma/migrations/20261123102928_p1_auth_invites/` |
| 认证基础 | `src/platform/auth/auth.ts`、`constants.ts`、`guards.ts`、`schemas.ts`、`guest-migration.ts` |
| 邀请码 | `src/platform/invites/service.ts` |
| 审计 | `src/platform/audit/log.ts` |
| 限流 | `src/platform/rate-limit/limiter.ts` |
| API 工具 | `src/lib/errors.ts`、`src/lib/api.ts`、`src/lib/request.ts` |
| Auth API | `src/app/api/auth/register/`、`guest/`、`me/`、`logout-all/` |
| 管理 API | `src/app/api/admin/invites/`、`users/[id]/status/`、`users/[id]/role/`、`users/[id]/sessions/revoke/`、`security/revoke-all-sessions/` |
| CLI | `scripts/create-admin.ts`、`scripts/revoke-all-sessions.ts` |
| 验收脚本 | `scripts/spike-better-auth.mjs`、`scripts/p1-acceptance.mjs` |
| 测试 | `tests/global-setup.ts`、`tests/setup.ts`、`tests/helpers/db.ts`、`tests/integration/*.test.ts` |
| 文档 | 三份规划文档、`docs/ops.md`、`docs/verification/p1-better-auth-spike.md`、本报告 |
| 配置 | `package.json` 脚本、`.env`（secret 不提交）、`.env.example` |

## 9. 遗留风险

1. **Session token 明文**：方案 A 已接受；数据库/备份权限、加密备份、secret 管理是补偿措施。目前只有文档与本地开发约束，**P4 必须实际执行并验证**。
2. **HTTPS/Secure/TOTP 未验证**：P4 公网部署前必须完成。
3. **游客迁移没有真实游戏数据步骤**：P1 无游戏表；P2 必须追加 `GamePlayer/GameAction/Submission` 等步骤，并重跑失败/冲突测试。
4. **邀请码与 Better Auth 不是分布式事务**：采用预占/补偿；崩溃窗口通过过期对账与邮箱查重缓解，但仍需监控 PENDING 预占。
5. **管理后台 UI 未实现**：目前只有 API 与 CLI；管理员需要页面操作时再补，不影响后端验收。
6. **限流是内存实现**：单实例假设；多实例需替换。
7. **Better Auth CLI 会重写 schema**：升级/重新生成前必须审查 diff。
8. **`npm audit` 3 个 high**：Prisma CLI 的 `effect` ReDoS，构建期；不执行 `audit fix --force`。
9. **房间系统/聊天/SSE 未开始**：属于 P1 后续，不在本报告范围。

## 10. 下一步建议

1. 你审阅并确认本报告。
2. 进入 P1 房间子阶段：
   - 房间创建/房间码加入/人数限制/房主/离开/关闭；
   - 房间文字聊天（纯文本、限长限频、管理员删除）；
   - 房间 SSE（成员/状态/聊天信号）；
   - 刷新恢复、权限与集成测试。
3. 仍不进入 P2，不实现密令/群岛玩法，不 commit/push。
4. P4 前完成 HTTPS/Secure/TOTP/备份加密/数据库权限的实际验证。
