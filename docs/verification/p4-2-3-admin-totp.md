# P4-2.3 管理员 TOTP 实现与验收

> 日期：2026-11-26
> 状态：**本机实现与测试通过（2.3.1–2.3.6）；报告级验收通过（2026-11-26）；未部署；play 仍 404；P4-1 冻结**
> 范围：Better Auth two-factor 插件、管理员服务端强制校验、登录二次验证 UI、安全页、恢复码、CLI 重置与审计
> 不包含：生产部署、VPS、生产管理员真实绑定、P4-2.4、P4-1

---

## 1. 实施内容

### 2.3.1 插件、Schema 与 migration

- 启用 Better Auth 1.7.27 内置 `twoFactor` 插件：
  - `issuer: "游局 YouJu"`；
  - `skipVerificationOnEnable: false`；
  - 恢复码 `storeBackupCodes: "encrypted"`；
  - 账户级失败锁定：10 次失败 / 15 分钟。
- 新增 `User.twoFactorEnabled` 与 `TwoFactor` 表。
- 新增独立 migration：`prisma/migrations/20261126120000_p4_2_3_admin_totp/`。
- 在临时数据库上 `prisma migrate deploy` 验证 9 个 migration 全部可应用。
- `/two-factor/disable` 在 HTTP 层关闭（404），避免网页端绕过 CLI 重置流程。

### 2.3.2 服务端强制校验

- `requireAdminIdentity(headers)`：
  - 要求已登录且 `status=ACTIVE`；
  - 要求 `role=ADMIN`；
  - **允许尚未绑定 TOTP**；
  - 只用于 `/admin/security` 首次绑定。
- `requireAdmin(headers)`：
  - 在 `requireAdminIdentity` 基础上要求 `twoFactorEnabled=true`；
  - 同时要求数据库存在 `verified=true` 的 `TwoFactor` 行；
  - 不满足时返回 403 `TOTP_SETUP_REQUIRED`。
- 已启用 TOTP 的密码登录由插件删除临时 Session 并返回 `twoFactorRedirect`；验证成功前没有可用 Session。

### 2.3.3 登录二次验证

- `EnterForm` 支持：
  - `twoFactorRedirect` 后输入 6 位 TOTP；
  - 切换恢复码；
  - 失败提示、返回登录。
- 未绑定 TOTP 的管理员登录后读取 `/api/auth/me`，跳转 `/admin/security`。
- 包装 `/api/auth/two-factor/verify-totp` 与 `/verify-backup-code`：
  - 丢弃 `trustDevice`，即使客户端伪造该字段也不会签发信任设备 Cookie；
  - 管理员验证成功后只保留新 Session，撤销该管理员其他 Session；
  - 写 `ADMIN_TOTP_ENABLED` / `ADMIN_TOTP_VERIFIED` 审计；
  - 响应统一 `Cache-Control: no-store`。

### 2.3.4 管理员安全页

- 新增 `/admin/security`：
  - 独立服务端检查：登录 + ACTIVE + ADMIN，允许未绑定 TOTP；
  - 普通用户访问返回 404；
  - 未登录跳转 `/enter`；
  - 页面 `noindex`。
- 首次绑定：
  - 需要当前密码；
  - 展示 `otpauth://` URI 与 Base32 secret，支持手动输入；
  - 不引入二维码依赖；
  - 恢复码只展示一次；
  - 不写 localStorage、日志或审计；
  - 输入 6 位验证码完成绑定。
- `/rooms` 为管理员增加安全页入口。

### 2.3.5 CLI 重置与审计

- 新增 `npm run admin:reset-2fa -- <admin-email>`。
- 必须在受控终端执行；不提供公开 HTTP 重置入口。
- 事务内：
  - 清除目标管理员 `TwoFactor` 行；
  - `twoFactorEnabled=false`；
  - 删除该管理员全部 Session；
  - 写 `ADMIN_TOTP_RESET` 审计。
- 不输出 secret、恢复码或 Session token。
- 拒绝不存在的账号和非管理员账号。

### 2.3.6 测试与回归

新增 `tests/integration/p4-2-3-admin-totp.test.ts`，6/6 通过（P4-2.6 增补 1 项 TOTP 辅助端点测试，当前 7/7）：

1. 未绑定管理员只能通过安全身份检查，管理 API 返回 403；普通用户和未登录用户不能开始绑定。
2. 绑定 TOTP：恢复码加密存储、旧 Session 全部撤销、新 Session 可访问管理 API。
3. 每次登录都要求 TOTP；`trustDevice=true` 被丢弃；恢复码一次性消费。
4. CLI 服务重置：清除 TOTP、全部 Session、写审计；重置后可重新走首次绑定路径。
5. 只有 `twoFactorEnabled` 字段、没有 verified 行时仍拒绝管理 API；伪造普通用户的字段也无效。
6. `disable` 与恢复码查看端点不在公开 HTTP API 中。

更新既有管理测试夹具：`tests/helpers/admin.ts` 的 `grantAdminWithTotp()` 为不测试绑定流程的用例准备“已验证 TOTP”的管理员。

全量回归：

```text
npm run verify
33 个测试文件 / 172 项测试通过
lint / typecheck / build 通过
```

> P4-2.3 验收时点结果；当前全量（含 P4-2.4.2/P4-2.6）为 35 个测试文件 / 179 项。

---

## 2. 四项补充验收要求

| 要求 | 结果 | 证据 |
| --- | --- | --- |
| 首位管理员可通过受限安全页完成首次绑定，普通用户不能进入绑定流程 | 通过 | `requireAdminIdentity` + `/admin/security` 页面 guard；enable 包装端点 403；浏览器实测 |
| 启用 TOTP 后旧 Session 全部失效，未完成二次验证不能获得管理权限 | 通过 | 绑定后 Session 仅保留 1 个；旧 Cookie 访问管理 API 401；2FA 登录前无 Session |
| 恢复码只展示一次、一次性消费、不写日志/审计/localStorage、插件加密存储 | 通过 | 插件 `storeBackupCodes: "encrypted"`；复用恢复码 401；审计断言不含恢复码 |
| CLI 重置指定管理员、清除 TOTP 与全部 Session、写审计、不输出 secret | 通过 | 服务级测试 + CLI；`ADMIN_TOTP_RESET` 审计 |

---

## 3. 本机 HTTP 与 UI 验证

使用 standalone 与临时测试数据库（验证后已删除）：

- `POST /api/auth/two-factor/disable` → 404。
- `POST /api/auth/two-factor/verify-totp` 无 2FA Cookie → 401，由包装端点处理。
- `POST /api/auth/two-factor/enable` 未登录 → 401。
- `GET /admin/security` 未登录 → 307 到 `/enter`。
- Playwright 375×812：
  - 未绑定管理员登录后自动进入 `/admin/security`；
  - 密码 + TOTP 密钥 + 恢复码 + 验证码完成绑定；
  - 登出后再次登录进入 6 位验证码步骤；
  - 验证成功进入 `/rooms`，管理员安全入口可见；
  - 控制台错误 0。

验证使用临时数据库与测试专用管理员，未写入开发库或生产库；临时文件已清理。

---

## 4. 边界与未验证

- 未连接 VPS、未部署、未执行生产 migration。
- 本机开发库 `data/youju.db` 仍有 pending migrations（含本轮）；本轮未改动开发库，使用临时库验证。运行开发服务器前需执行 `npm run db:migrate`。
- 生产管理员尚未真实绑定 TOTP；上线前必须在生产完成一次绑定与登录验证。
- 未验证生产 HTTPS Cookie `Secure`、CSP、管理端点限流（P4-2.4）。
- `BETTER_AUTH_SECRET` 轮换会使既有 TOTP secret/恢复码不可解密；轮换后必须用 CLI 清除并重新绑定。
- 未接入 P4-1；play 未开放。
- 未 commit / push。

---

## 5. 运维命令

```powershell
# 首位管理员：创建后登录并在 /admin/security 绑定 TOTP
npm.cmd run admin:create -- <email> "<display-name>"

# 验证器/恢复码丢失：清除 TOTP 与全部 Session
npm.cmd run admin:reset-2fa -- <email>
```

重置后管理员可用密码登录，并重新进入 `/admin/security` 绑定。
