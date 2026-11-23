# P1 Better Auth Spike 报告

> 日期：2026-11-23
> 结论：**Spike 通过，等待负责人审阅后再开始正式认证实现。**
> 环境：Windows / Node.js 26.7.0 / npm 11.19.0
> 方式：实际启动 Next.js 16 开发服务器，用真实 HTTP 请求测试，并直接检查 SQLite 数据；未仅依据文档判断。

---

## 1. 版本与安装

| 组件 | 版本 |
| --- | --- |
| Next.js | 16.4.6 |
| React / React DOM | 19.3.1 |
| Prisma / @prisma/client | 7.10.1 |
| @prisma/adapter-better-sqlite3 | 7.10.1 |
| Better Auth | 1.7.27 |
| Prisma CLI 生成器 | `prisma-client`，输出 `src/generated/prisma` |
| 测试数据库 | `data/youju.db`（SQLite WAL） |

- `better-auth@1.7.27` 已作为精确版本写入 `package.json`。
- CLI 通过 `npx auth@1.7.27 generate ...` 调用，未把 `latest` 写入项目。
- 新增依赖只来自 Better Auth 本体及其传递依赖；未引入大型 UI/认证框架。

## 2. Schema 生成与迁移

Better Auth CLI 生成并写入：

- `User`（映射 `user`）：`isAnonymous`、`role`、`status` 扩展字段。
- `Session`（映射 `session`）。
- `Account`（映射 `account`）：邮箱密码哈希在 `password`。
- `Verification`（映射 `verification`）。

迁移：

```text
prisma/migrations/
  20261123094446_init/                 # P0 SystemCheck
  20261123100643_add_better_auth/      # Better Auth 四表 + 扩展字段
```

审查结果：

- `SystemCheck` 未被删除，P0 数据保留。
- 生成字段 `role String? @default("PLAYER")`、`status String? @default("ACTIVE")`（可空但有默认值）。
- `email` 唯一；`session.token` 唯一；外键 `session.userId` / `account.userId` 级联删除。
- CLI 会重写 `prisma/schema.prisma`；后续每次升级/重新生成都必须审查 diff，不能盲目接受。
- 迁移与 `prisma generate` 均成功，`npm run build` 通过。

## 3. 运行时配置

`src/platform/auth/auth.ts`：

- `baseURL` = `APP_URL`（本地 `http://localhost:3000`）。
- `secret` = `BETTER_AUTH_SECRET`（本地随机生成，只在 `.env`，不提交）。
- `prismaAdapter(prisma, { provider: "sqlite" })`。
- `emailAndPassword`：启用，密码 10～128，`requireEmailVerification: false`（Spike）。
- `session`：30 天过期，24 小时刷新。
- `anonymous()`：游客登录。
- `nextCookies()`：最后一个插件。
- `user.additionalFields`：`role` / `status`，`input: false`，默认 `PLAYER` / `ACTIVE`。
- `rateLimit`：启用，60 秒窗口；自定义 `/sign-in/email` 5 次、`/sign-up/email` 3 次、`/sign-in/anonymous` 3 次。
- `trustedOrigins`：仅 `APP_URL`。

挂载：

```text
src/app/api/auth/[...all]/route.ts  →  toNextJsHandler(auth)
```

## 4. 实际测试结果

测试脚本：`scripts/spike-better-auth.mjs`（可复用的 HTTP 冒烟脚本）。

### 4.1 初始阶段：28/28 通过

| 检查 | 结果 |
| --- | --- |
| `/api/health` | 200 |
| 非法 Origin | 403 `INVALID_ORIGIN` |
| 邮箱密码注册 | 200 |
| Session Cookie 设置 | `better-auth.session_token` |
| Cookie HttpOnly | 通过 |
| Cookie SameSite=Lax | 通过 |
| Cookie Path=/ | 通过 |
| Cookie Max-Age | 通过 |
| Cookie Secure（HTTP 本地） | 未出现；需 P4 HTTPS 验证 |
| 注册后 `get-session` | 200，用户正确 |
| `role` 默认值 | `PLAYER` |
| `status` 默认值 | `ACTIVE` |
| 密码存储 | 非明文，长度 161 |
| Session 落库 | 通过 |
| 客户端伪造 `role/status`（update-user） | 400，数据库仍为 `PLAYER/ACTIVE` |
| 登出 | 200，旧 Session 失效 |
| 再次登录 | 200 |
| 错误密码 | 401 |
| 游客登录 | 200，`isAnonymous=true` |
| 游客昵称 | 设置成功 |
| 游客升级注册 | 200，Session 变为注册用户 |
| `onLinkAccount` | 执行，写入审计行 |
| 匿名用户链接后清理 | 匿名用户被删除 |
| Session 重启持久化 | 通过（见下） |

### 4.2 进程重启阶段：4/4 通过

- 保存登录 Cookie。
- 停止 Next 进程并重新启动。
- 用旧 Cookie 调用 `/api/auth/get-session`：**200，返回原用户**。
- 重启后重新登录：200。
- 连续错误登录：`401,401,401,401,429`，限流生效。

### 4.3 生产构建与角色注入

- `npm run build` 成功，`/api/auth/[...all]` 被识别为动态路由。
- `npm start` 下无 Cookie 调用 `/api/auth/get-session` 返回 200 `null`，`/api/health` 返回 200。
- 额外测试：注册请求体直接携带 `role: "ADMIN"`、`status: "SUSPENDED"`。
  - 注册返回 200（Better Auth 忽略未授权扩展字段）。
  - 数据库实际存储 `role=PLAYER`、`status=ACTIVE`。
  - 结论：`input: false` 生效；客户端不能通过注册或 update-user 提权。

### 4.4 质量检查

- `npm run lint`：通过。
- `npm run typecheck`：通过。
- `npm run test`：3 个测试文件 / 8 个测试通过。
- `npm run build`：通过。
- `npm run verify`：通过。

## 5. 发现的问题与风险

### 5.1 Session token 在数据库中是明文（需决策）

- Cookie 值由 `token.signature` 组成；数据库 `session.token` 存的是 token 本身（与 Cookie 的 token 部分一致）。
- 这意味着：如果数据库文件或备份泄露，攻击者可能直接使用 token 恢复会话（签名部分仍需匹配，但风险高于哈希存储）。
- Better Auth 默认行为；Spike 未发现内置“只存哈希”开关。Better Auth 1.7 目前只对 verification identifier 提供 `storeIdentifier: "hashed"`，session token 哈希仍是社区需求（讨论 #12050），不是 1.7.27 的可用配置。
- Cookie 是签名值（`token.signature`），因此**仅拿到数据库 token 而没有 `BETTER_AUTH_SECRET` 时不能直接伪造 Cookie**；但数据库与 secret 同时泄露时，会话可被接管。
- 建议在正式 P1 前选择：
  1. **接受并补偿（推荐用于个人单实例）**：数据库文件权限、备份加密/离线、缩短会话到 7 天、secret 独立管理、泄露应急预案；
  2. 评估自定义 session adapter 做哈希（会与 Better Auth 内部查找逻辑耦合，升级风险高，不推荐）；
  3. 若不能接受补偿，按 ARCHITECTURE §7.9 回退自建会话层。
- **这是开始正式认证前需要你确认的安全决策。**

### 5.2 Cookie Secure 未在本地验证

- 本地 `http://localhost` 下 Cookie 没有 `Secure`，符合预期。
- HttpOnly、SameSite=Lax、Path、Max-Age 已验证。
- P4 正式 HTTPS 部署时必须验证 `Secure`；不建议为了本地测试强行开启。

### 5.3 `role`/`status` 是可空字段

- CLI 生成 `String?`，默认值生效。
- 正式实现建议：
  - 要么改为非空并保留默认值；
  - 要么所有读取处统一 `role ?? "PLAYER"`、`status ?? "ACTIVE"`。
- 不能直接假设数据库永远有值。

### 5.4 游客升级的数据迁移尚未实现

- Spike 的 `onLinkAccount` 只写了审计行，证明回调可执行。
- 正式 P1 必须实现 `GamePlayer` / `GameAction` / `Submission` 等外键的事务迁移，并处理唯一约束冲突。
- 失败必须抛错，保留匿名用户；不能静默丢数据。

### 5.5 其他

- 邀请码尚未接入注册流程；Spike 只验证了 Better Auth 注册可用。
- 邮件验证暂关闭（`requireEmailVerification: false`）；邀请码是当前的主要准入控制。
- Better Auth 的限流在内存中，单实例假设；多实例演进时需替换。
- `npm audit` 仍有 Prisma CLI 的 `effect` ReDoS（构建期）；Better Auth 未新增高危项。
- CLI 重写 schema 的行为需要纳入升级检查清单。

## 6. 变更文件

| 文件 | 变更 |
| --- | --- |
| `package.json` / `package-lock.json` | 新增 `better-auth@1.7.27` |
| `prisma/schema.prisma` | Better Auth 生成的四表 + `isAnonymous`/`role`/`status` |
| `prisma/migrations/20261123100643_add_better_auth/` | 新迁移 |
| `src/platform/auth/auth.ts` | Better Auth 配置、Prisma adapter、anonymous、限流、扩展字段 |
| `src/app/api/auth/[...all]/route.ts` | Better Auth Route Handler |
| `src/platform/db/client.ts` | 改为相对导入生成 Client，供 CLI/Next 共用 |
| `scripts/spike-better-auth.mjs` | 可复用 HTTP Spike 脚本 |
| `.env` | 本地 `BETTER_AUTH_SECRET`（不提交） |
| 文档 | 三份规划文档更新 + 本报告 |

未提交 git commit，未推送。

## 7. 结论与下一步建议

**Spike 通过。** Better Auth 1.7.27 在当前 Next 16 / React 19 / Prisma 7 / SQLite 环境下可以实际运行；注册/登录/登出、Session 持久化、Cookie 属性、游客、游客升级、Origin/CSRF、限流、schema 生成/迁移均通过。

建议下一步（等待你确认）：

1. 先决定 Session token 明文存储的处理方式（接受补偿 / 自定义哈希 / 回退）。
2. 正式 P1 认证：
   - 邀请码表与管理端点（生成/撤销/次数）；
   - 注册包装端点：事务内校验并占用邀请码 → 调用 Better Auth；
   - `role`/`status` 归一化与非空策略；
   - `requireUser` / `requireRegistered` / `requireAdmin`；
   - 管理员初始化 CLI；
   - 游客升级的数据迁移。
3. 权限系统测试通过后，再做房间和房间聊天。
4. 不进入 P2，不实现密令/群岛完整玩法。

## 8. 可复现命令

```powershell
# 启动开发服务器
npm.cmd run dev

# 初始阶段（另开终端）
node scripts/spike-better-auth.mjs initial

# 停止并重启服务器后
node scripts/spike-better-auth.mjs after-restart

# 清理测试数据
node scripts/spike-better-auth.mjs cleanup

# 完整质量检查
npm.cmd run verify
```

> Spike 脚本会读写开发数据库；正式 P1 应改为独立测试数据库，并在 CI 中隔离。
