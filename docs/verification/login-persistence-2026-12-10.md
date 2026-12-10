# 登录持久化修复（2026-12-10）

## 问题

用户反馈“记住登录就没记住过，每次都要重新登录”。

排查结果：

- Better Auth 的 session 只配置了 7 天（`expiresIn: 7 天`），超过 7 天必然重新登录。
- 登录表单只提交 `email/password`，没有显式提交 `rememberMe`；默认虽然会持久化，但用户无法选择，也无法判断当前设备是否会被记住。
- 如果浏览器里残留 `dont_remember` Cookie，异步登录/游客登录可能继续使用会话级 Cookie。

## 修复

- `src/platform/auth/auth.ts`：session 有效期从 7 天改为 30 天，`updateAge` 仍为 1 天；活跃用户会持续续期。
- `src/components/auth/EnterForm.tsx`：
  - 邮箱登录增加“在此设备上记住登录 30 天”复选框，默认勾选。
  - 登录请求显式发送 `rememberMe`。
  - 取消勾选时仍可选择只保留浏览器会话，不强制记住。
- 没有修改数据库 schema、Cookie 名称或认证流程。

## 验证

- `auth.api.signUpEmail` / `signInEmail({ rememberMe: true })` 的 `Set-Cookie`：
  - `Max-Age=2592000`（30 天）
  - `HttpOnly; SameSite=Lax`
- `rememberMe: false` 时返回会话级 Cookie，并写入 `dont_remember`，符合预期。
- `tests/integration/auth.test.ts`：session 过期时间 30 天。
- `tests/integration/auth-endpoint.test.ts`：登录 Set-Cookie 包含 `Max-Age=2592000`。
- `npm.cmd run verify`：89 files / 516 tests passed。

## 注意

- 已有 7 天旧 Session 的用户需要再登录一次，之后才会拿到 30 天 Cookie。
- 如果用户之前取消过“记住我”，旧的 `dont_remember` Cookie 会在下一次显式 `rememberMe: true` 登录时被清除。
- 本轮未部署生产；部署后需要真实浏览器关闭再打开做一次持久化烟测。
