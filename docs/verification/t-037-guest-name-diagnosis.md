# T-037 游客昵称更新 Unauthorized 只读诊断

> 日期：2026-11-27
> 状态：**诊断完成；未改代码、测试、数据库、migration、生产配置；未 commit/push**
> 范围：`POST /api/auth/guest` 内 `auth.api.updateUser` 的 `APIError: Unauthorized`
> 结论分层：**代码级来源已确认；具体环境触发因子未能在本机复现，需要失败环境的 Cookie/实例信息才能最终钉死。**

---

## 1. 复现步骤与证据

### 1.1 代码路径

`src/app/api/auth/guest/route.ts` 40-101：

1. `auth.api.signInAnonymous({ headers: request.headers, asResponse: true })`。
2. 从 `signInResponse.headers.getSetCookie()` 取 `Set-Cookie`。
3. 只取每条 cookie 的第一个 `name=value`，拼成 `cookieHeader`。
4. `auth.api.updateUser({ body: { name }, headers: new Headers({ cookie: cookieHeader }) })`。
5. `.catch()` 只记录 `guest_name_update_failed`，响应仍返回 200，并手动把 `user.name` 覆盖为提交昵称。

### 1.2 本机复现（未改代码）

使用 `.tmp/t037/diag.db` 专用临时库 + 独立进程，验证了：

- tsx 直接调用 `auth.api.signInAnonymous` → `auth.api.updateUser`：成功；
- standalone HTTP（`APP_URL=http://127.0.0.1:3100`）：guest 200，DB 昵称更新；
- standalone HTTPS 配置（`APP_URL=https://play.kacyraho.site`，本地 HTTP 请求）：guest 200，DB 昵称更新；
- `next dev`（`APP_URL=http://127.0.0.1:3102`）：guest 200，DB 昵称更新；
- 带旧 guest Cookie 再创建游客：guest 200，新昵称更新；
- 2 个并发 guest（限流允许的范围内）：均成功，昵称更新；
- 服务端日志无 `guest_name_update_failed`；`/api/auth/me` 使用新 Cookie 正常。

观察到：

- HTTP 下 `Set-Cookie` 一条：`better-auth.session_token`；
- HTTPS 配置下一条：`__Secure-better-auth.session_token`；
- 属性包含 `Max-Age/Path/HttpOnly/SameSite`（HTTPS 另有 `Secure`）；
- cookie value 长度为 79-81 字符；脚本/日志未输出 value。

**结论：当前仓库代码在受控本机环境没有复现该 Unauthorized。** 因此不能把浏览器现象归因于一个当前代码必现的分支；需要失败环境的部署版本、`APP_URL`/secret 是否一致、实际 Set-Cookie 名称/长度（不输出值）等证据。

---

## 2. 代码级来源

`auth.api.updateUser` 使用 Better Auth `updateUser` endpoint 的 `sessionMiddleware`：

- `node_modules/better-auth/dist/api/routes/update-user.mjs` 14-50：`use: [sessionMiddleware]`；
- `session.mjs` 295-301：`getSessionFromCtx(ctx)` 没有 session 时抛出 `APIError UNAUTHORIZED` / `"Unauthorized"`。

所以日志里的 Unauthorized **不是**：

- Origin/CSRF 拒绝：`updateUser` 没有 `originCheck`；本机 cookie-only 调用也成功；
- 密码/验证码/TOTP 拒绝；
- 账号封禁（封禁会在 `getCurrentSession` 处返回 401，且 /me 不会正常）；
- API 形状/请求体错误（会 400）。

它是 **`sessionMiddleware` 按传入的 cookie 找不到可用 Session**。

---

## 3. Session 状态与 Cookie 差异

本机证据：

- `signInAnonymous` 返回 200 时，User 与 Session 均已写入临时库；
- `Set-Cookie` 只有一条 session cookie；
- 只带 `cookieHeader` 调 `auth.api.updateUser` 成功；
- 带 `cookieHeader` + Origin 也成功。

与浏览器完整 Cookie 的差异：

| 项 | guest route 当前传给 updateUser | 浏览器正常请求 |
|---|---|---|
| Cookie | 只含新 `Set-Cookie` 的 `name=value` 拼接 | 该域名/路径下所有 Cookie；可能含旧 cookie/其他 cookie |
| Origin/Host/User-Agent | 不传 | 浏览器自动带 |
| Cookie 值编码 | 使用 `getSetCookie()` 原始值 | 浏览器发送其保存值 |

本机证明“只带 cookie、无 Origin”**不是必然失败条件**；但在失败环境里，以下任一项都可能让 `sessionMiddleware` 拿不到 session：

1. `Set-Cookie` 运行时/代理层差异，导致拼接值不是当前 auth 实例能验证的签名/前缀；
2. 失败请求与新 Session 不是同一时刻/同一实例（陈旧部署、重复 guest 请求、旧进程/旧 secret）；
3. 进程/模块存在两个 auth 实例或不同 `APP_URL`/secret（理论可能；当前单实例代码不成立）；
4. Session 写入可见性竞态（本机未复现；`signInAnonymous` await 后正常应已提交）。

**最可能的排查方向**：先确认失败环境是同一部署版本/同一 `BETTER_AUTH_SECRET`/同一 `APP_URL`，并记录 `Set-Cookie` 的 cookie 名称与长度（不记录值），以及 updateUser 使用的 cookie 名称是否与 auth 实例预期前缀一致。

---

## 4. 200 与实际结果不一致

这是**确定的代码问题**，与 Unauthorized 的具体触发无关：

- 更新失败被 `.catch()` 吞掉；
- 响应仍为 200，且手动把 `user.name` 覆盖为提交昵称；
- 客户端看到 200 会认为昵称已生效；后续 `/api/auth/me` 从数据库读到的仍是默认名；
- 页面最终显示默认名（`CookieProbe`）正是这个结果。

所以当前行为对客户端**有误导性**：HTTP 成功 ≠ 昵称更新成功。

---

## 5. 最小修复候选（未实施）

### 方案 A（推荐）：保留原始请求上下文 + 校验更新结果

1. 复制原始 `request.headers`，把 `cookie` 替换为新的 `cookieHeader`：
   ```ts
   const updateHeaders = new Headers(request.headers);
   updateHeaders.set("cookie", cookieHeader);
   await auth.api.updateUser({ body: { name }, headers: updateHeaders });
   ```
2. 不再无条件吞错：`updateUser` 抛错时最多重试一次；仍失败则记录日志并返回明确失败（建议 503 `GUEST_NAME_UPDATE_FAILED`，复用现有错误 envelope），或至少返回**实际**的默认用户名而不是覆盖成提交昵称。
3. 成功后再返回提交昵称；最好用更新后的 Session/用户或 `getSession` 读取实际结果。

影响面：只改 guest route 的请求头构造与错误处理；不新增 API 字段、不改权限/限流/审计。失败状态从 200 变为 503 会改变客户端路径，需要 UI 有重试/提示。

### 方案 B（更贴近浏览器）：用 `auth.handler` 发起一次内部 update-user 请求

- 用 `cookieHeader` + 原始 `Origin`/Host 构造 `Request` 到 `${APP_URL}/api/auth/update-user`，调用 `auth.handler`；
- 检查 status 后再返回；
- 优点：走与浏览器完全相同的 HTTP handler/中间件；
- 缺点：多一次内部请求，仍依赖 cookieHeader；失败处理同 A。

### 不建议

- 继续吞错并返回 200（当前行为）；
- 只改客户端重试而不修服务端 200 语义；
- 为这个问题改 Better Auth 全局配置/关闭 session 校验。

---

## 6. 回归测试清单（修复时）

- guest 200 后 DB `User.name` 等于提交昵称，`/api/auth/me` 返回同一昵称；
- 带旧 Cookie 重复创建 guest，昵称仍正确；
- 2 个并发 guest 不互相覆盖/不产生 Unauthorized；
- 非法昵称 400、限流 429 不变；
- `updateUser` 失败时不再返回误导性 200（若采用 503/实际名策略需对应测试）；
- 现有 auth/guest/rate-limit 测试 + 全量 `npm run verify`；
- 生产环境用真实浏览器复测 Set-Cookie/`/me`（P4-4 或独立授权）。

---

## 7. 与 P4-2 冻结范围的关系

- 该修复触及 **认证/游客 Session/昵称写入**，属于 P4-2 冻结范围；
- 需要先报告理由、获批准，并重新验收：
  - guest 创建、Session Cookie 属性、昵称更新、`/me`；
  - 认证路由包装/限流；
  - 管理员/普通用户 Session 行为不变；
  - 全量 P4-2 回归；
- 不应把本诊断当作修复授权；P4-2 当前仍冻结。

---

## 8. 边界

- 未改认证代码/测试/DB/migration/生产配置；
- 未 commit/push、未部署、未连 VPS、未执行 production migration；
- 临时 `.tmp/t037` 已清理；未读 `.env`/密钥；未使用真实用户数据；
- 本机复现未出现 Unauthorized，因此“具体触发因子”仍需失败环境证据确认。
