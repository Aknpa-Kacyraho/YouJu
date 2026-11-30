# P4-2.3 管理员 TOTP 设计与实现记录

> 日期：2026-11-26
> 状态：**本机实现与测试完成（2.3.1–2.3.6）；报告级验收通过（2026-11-26）；未部署；play 仍 404；P4-1 冻结**
> 范围：管理员 TOTP、恢复码、登录二次验证、服务端权限限制、重置与审计
> 不包含：生产部署、VPS、真实管理员账号操作、P4-1
> 实现与验收：`docs/verification/p4-2-3-admin-totp.md`

---

## 1. 现状检查

### 1.1 可用能力

- `better-auth` 版本 **1.7.27**，已内置 `two-factor` 插件：
  - TOTP、备用恢复码、信任设备、账户级失败锁定；
  - 端点：`/two-factor/enable`、`/two-factor/verify-totp`、`/two-factor/verify-backup-code`、`/two-factor/disable`、`/two-factor/generate-backup-codes`；
  - 插件 schema：`user.twoFactorEnabled` + `twoFactor` 表。
- 当前项目**没有启用**该插件；`src/platform/auth/auth.ts` 目前只注册 `anonymous` 和 `nextCookies`。
- 当前数据库**没有** `twoFactorEnabled` 字段或 `twoFactor` 表。
- 当前没有 TOTP 代码或测试；`grep` 未发现实现。
- 当前管理员创建：
  - `scripts/create-admin.ts` 创建用户、设 `role=ADMIN`，清除 CLI 产生的 Session；
  - 没有 TOTP 注册步骤。
- 当前管理员权限：
  - `requireAdmin` 只检查数据库 `role=ADMIN` 和 `status=ACTIVE`；
  - 没有 `twoFactorEnabled` 检查。
- 当前登录 UI：
  - `EnterForm` 调用 `/api/auth/sign-in/email`，成功后直接 `/rooms`；
  - 不处理 `twoFactorRedirect`，没有验证码输入步骤。
- 当前没有管理员 UI；只有 `/enter`、`/register`、`/rooms` 等页面。
- 当前没有二维码库依赖；TOTP `otpauth://` URI 可由插件返回。

### 1.2 插件行为（1.7.27）

- 用户启用 2FA 后，密码登录不会直接创建可用 Session：
  - 插件删除刚创建的 Session；
  - 返回 `twoFactorRedirect: true`；
  - 写入短期 two-factor cookie；
  - 验证 TOTP/恢复码后才创建 Session。
- 未完成二次验证时**没有可用 Session**，因此不能访问任何受保护 API。
- 管理员若尚未启用 TOTP，则仍可通过密码获得普通 Session；必须由平台额外限制。
- 插件默认对 `/two-factor/*` 限流 3 次/10 秒；默认账户锁定 10 次失败/15 分钟。

---

## 2. 设计决策

### 2.1 采用内置插件，不自研 TOTP

使用：

```ts
import { twoFactor } from "better-auth/plugins";

twoFactor({
  issuer: "游局 YouJu",
  skipVerificationOnEnable: false,
  // 不启用信任设备：管理员每次登录都必须输入 TOTP
})
```

不引入自定义 TOTP 库、不自己实现 HMAC/时间窗口、不保存明文 secret。

### 2.2 Schema 变更

新增到 `prisma/schema.prisma`：

```prisma
model User {
  // 现有字段...
  twoFactorEnabled Boolean @default(false)
  twoFactors       TwoFactor[]
}

model TwoFactor {
  id                      String    @id
  secret                  String
  backupCodes             String
  userId                  String
  user                    User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  verified                Boolean   @default(true)
  failedVerificationCount Int       @default(0)
  lockedUntil             DateTime?

  @@index([secret])
  @@index([userId])
  @@map("twoFactor")
}
```

迁移要求：

- `twoFactorEnabled` 可空/有默认值，现有用户自动 `false`；
- 新增表，不修改现有认证表字段；
- 已生成独立 migration 并审查 SQL；本机未 commit / push。
- 不用 `prisma db push` 改真实库。

### 2.3 服务端强制限制

#### 管理员未启用 TOTP

`requireAdmin` 增加：

```ts
if (current.user.role !== ROLE.ADMIN) throw FORBIDDEN;
if (!current.user.twoFactorEnabled) {
  throw new AppError("TOTP_SETUP_REQUIRED", 403, "管理员必须先启用 TOTP");
}
```

- 管理 API 全部拒绝，直到 TOTP 启用；
- 普通 `/rooms` 等非管理页面仍可访问；
- 管理员通过 `/admin/security` 页面完成绑定（该页面只要求登录 + `role=ADMIN`，不要求已完成 TOTP）。

#### 已启用 TOTP 的登录

- Better Auth 插件在密码登录后删除 Session；
- 未通过 TOTP/恢复码前**没有 Session**；
- 因而不存在“半登录管理员 Session 可访问管理 API”的漏洞；
- 验证成功后才创建 Session，`requireAdmin` 再检查 `role + twoFactorEnabled`；实际实现还要求存在 `verified=true` 的 `TwoFactor` 行，避免只依赖布尔字段。

#### 管理员尚未启用 TOTP 的引导风险

- 管理员用密码登录后可以进入 `/admin/security` 绑定 TOTP；
- 如果密码在此之前已泄露，攻击者可能抢先绑定自己的 TOTP；
- 缓解：上线前立即完成绑定；play 仍关闭；不在公开环境保留“仅密码管理员”状态；
- 可选加固：一次性 bootstrap token 或 CLI 绑定；本轮先记录，实施时再决定。

### 2.4 登录 UI

`EnterForm` 增加两步：

1. 邮箱 + 密码提交；
2. 若响应 `twoFactorRedirect: true`：
   - 显示 TOTP 六位码输入；
   - 提供“使用恢复码”切换；
   - 调 `/api/auth/two-factor/verify-totp` 或 `/verify-backup-code`；
   - 成功后 `/rooms`；
   - 失败显示通用错误，不泄露账户是否存在。

管理员未启用 TOTP 时，登录成功后：

- 客户端读取 `/api/auth/me`（需返回 `role`、`twoFactorEnabled`）；
- 若 `role=ADMIN && !twoFactorEnabled`，跳转 `/admin/security`；
- 其他用户 `/rooms`。

不提供“信任此设备”选项；管理员每次登录都必须 TOTP。

### 2.5 管理员安全页

新增最小页面：

```text
/admin/security
```

- Server Component：要求当前 Session 且 `role=ADMIN`；
- 未启用：显示“启用 TOTP”表单，要求当前密码；
- 调 `/api/auth/two-factor/enable`；
- 展示：
  - `otpauth://` URI（可复制到支持手动输入的认证器）；
  - 恢复码列表（只显示一次）；
  - 六位验证码输入，调 `/verify-totp` 完成绑定；
- 已启用：显示状态、恢复码已生成、重置入口说明；
- 初始不引入二维码依赖；如后续需要 QR，再单独批准小型依赖；
- 恢复码不写 localStorage、不写日志、不回传服务器；用户自行离线保存。

### 2.6 重置与恢复

- 管理员丢失 TOTP 时，不使用公开“重置”接口；
- 新增本地/VPS CLI：

```text
npm run admin:reset-2fa -- <email>
```

行为：

1. `twoFactorEnabled=false`；
2. 删除该用户 `TwoFactor` 行；
3. 删除该用户全部 Session；
4. 写 `ADMIN_TOTP_RESET` 审计；
5. 不输出 secret/恢复码。

管理员重新登录后进入 `/admin/security` 重新绑定。

### 2.7 审计

已实现动作：

- `ADMIN_TOTP_ENABLED`
- `ADMIN_TOTP_VERIFIED`
- `ADMIN_TOTP_RESET`

`ADMIN_TOTP_DISABLED` 未使用：`/two-factor/disable` 已在 HTTP 层关闭，重置只走 CLI。

实现方式：

- `verify-totp` / `verify-backup-code` 包装端点在成功后写 `ENABLED` / `VERIFIED`；
- CLI 服务写 `RESET`；
- `detail` 只含方法与计数，不含 secret、URI、恢复码。

---

## 3. 测试计划

### 3.1 管理员 guard

- 管理员未启用 TOTP：登录成功，但管理 API 返回 403 `TOTP_SETUP_REQUIRED`；
- 管理员启用 TOTP：管理 API 200；
- 普通用户即使伪造 `twoFactorEnabled=true` 仍 403；
- 封禁管理员：TOTP 登录被拒绝（status 检查）。

### 3.2 启用/绑定

- `enableTwoFactor` 返回 `totpURI` + 恢复码；
- 绑定前 `twoFactorEnabled=false`；
- 正确 TOTP 完成绑定后 `twoFactorEnabled=true`；
- 错误 TOTP 不启用；
- 恢复码只返回一次。

### 3.3 登录二次验证

- 启用后密码登录返回 `twoFactorRedirect`，无可用 Session；
- 未验证前访问管理 API 401/无 Session；
- 正确 TOTP 创建 Session，管理 API 200；
- 错误 TOTP 拒绝并记录失败；
- 恢复码一次性消费，重复使用失败；
- 连续失败触发插件账户锁定（默认阈值）。

### 3.4 重置与审计

- CLI 重置后 `twoFactorEnabled=false`、`TwoFactor` 行删除、Session 清除、审计写入；
- 重置后可重新绑定；
- 审计无 secret/恢复码。

### 3.5 测试基础设施

- TOTP 测试码可由 `otpauth://` URI 中的 secret 通过 `@better-auth/utils/otp` 生成；
- 现有管理员测试夹具需要设置 `twoFactorEnabled=true`，否则严格 `requireAdmin` 会按设计拒绝；
- 不把真实 TOTP secret/恢复码写入测试证据或日志。

---

## 4. 实施顺序

1. 添加 schema + migration；
2. 启用插件、更新 `CurrentUser` / `requireAdmin`；
3. 更新登录 UI + 管理员安全页；
4. 更新现有管理员测试夹具；
5. 本机完整测试；
6. 上线前由管理员完成生产 TOTP 绑定；
7. 绑定完成后再开放 play。

本机 1–5 已完成；6–7 未开始（play 仍 404）。

---

## 5. 已确认的决策（2026-11-26）

1. 管理员未绑定 TOTP 时只能进入安全页，管理 API 返回 403。
2. 初始不引入二维码库，只显示 `otpauth://` URI / secret + 恢复码。
3. 重置使用 CLI，不提供公开重置入口；`/two-factor/disable` 在 HTTP 层 404。
4. 禁用信任设备，管理员每次登录都验证 TOTP；包装端点丢弃 `trustDevice`。
5. 普通用户暂不提供 TOTP 设置 UI；`/two-factor/enable` 仅允许 ADMIN。

---

## 6. 边界

- 本设计稿对应的本机实现与测试已完成，详见 `docs/verification/p4-2-3-admin-totp.md`；
- 未连接 VPS、未部署、未开放 play、未接入 P4-1；
- 未 commit / push。
