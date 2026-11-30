# P1-AUTH 认证端点与邀请码绕过专项审计

> 日期：2026-11-24
> 状态：**专项审计通过，风险已修复（2026-11-24）；未 commit/push**
> 范围：Better Auth 通用端点、邀请码注册、登录、游客升级、Session

---

## 1. 结论

确认存在真实绕过路径：

- 修复前直接调用 `POST /api/auth/sign-up/email` 返回 **200**，并创建用户。
- `/api/auth/register` 的邀请码约束可被该通用端点绕过。
- 修复后同一请求返回 **404**，用户未创建。

修复是最小路由层限制，没有关闭 Better Auth handler，也没有修改登录、Session、游客升级或邀请码服务。

---

## 2. 复现记录

修复前新增测试：

```text
tests/integration/auth-endpoint.test.ts
→ direct Better Auth sign-up
实际 status: 200
期望 status: 404
```

随后修复路由，同一测试通过。

修复后直接注册测试：

```text
POST /api/auth/sign-up/email → 404
user count for email → 0
```

---

## 3. 根因

`src/app/api/auth/[...all]/route.ts` 直接把 Better Auth 的全部 HTTP 端点暴露给公网：

```ts
export const { GET, POST } = toNextJsHandler(auth);
```

平台自己的 `/api/auth/register` 会先校验邀请码，再调用内部 `auth.api.signUpEmail`；但 Better Auth 自带的 `/api/auth/sign-up/email` 也可以直接创建邮箱用户，绕过了包装端点。

---

## 4. 修复方案

修改 `src/app/api/auth/[...all]/route.ts`：

- 保留 `toNextJsHandler(auth)` 的 GET/POST 能力。
- POST 在进入 Better Auth handler 前，拦截路径：
  - `/api/auth/sign-up/email`
  - 末尾带 `/` 的等价路径
- 返回 404，不创建用户。
- 其他 Better Auth 端点（登录、Session、游客匿名、logout 等）继续走原 handler。
- 不关闭整个 handler。
- `/api/auth/register` 内部仍直接调用 `auth.api.signUpEmail`，因此邀请码注册、游客升级不受影响。

修复文件：

```text
src/app/api/auth/[...all]/route.ts
```

---

## 5. 验收测试

新增 5 项测试：

| 测试 | 结果 |
| --- | --- |
| 直接 `/api/auth/sign-up/email` 被拒绝，无用户 | 通过 |
| 邀请码包装注册成功，邀请码被消费 | 通过 |
| 登录流程：注册后邮箱密码登录成功，Session 存在 | 通过 |
| 游客通过邀请码包装升级，GuestLink 写入 | 通过 |
| 无效邀请码 / 错误 Origin 不创建用户 | 通过 |
| 注册限流在邀请码校验前生效 | 通过 |

已有测试继续覆盖：

- 游客匿名进入。
- 邀请码并发兑换、撤销、过期、次数。
- 游客升级外键迁移。
- Session 7 天、撤销全部 Session。
- 角色/状态服务端校验。
- Origin/CSRF、注册限流。

完整测试：

```text
Test Files  25 passed (25)
Tests       111 passed (111)
npm run verify 通过
```

---

## 6. 影响评估

- 没有新用户能通过 Better Auth 通用邮箱注册端点直接创建。
- 已有用户登录不受影响。
- 游客匿名进入不受影响。
- 游客升级仍通过邀请码包装端点。
- 邀请码预占/消费/释放逻辑未修改。
- 没有 Schema migration。
- P2-B 游戏规则未修改。

---

## 7. 残余风险

1. 未来升级 Better Auth 或新增注册类端点时，需要重新审计 `[...all]` 暴露面。
2. 服务端内部 `auth.api.signUpEmail` 仍可创建用户；这是包装端点所需，不能被外部 HTTP 直接调用。
3. 历史 spike 脚本 `scripts/spike-better-auth.mjs` 曾直接调用该端点；它不是生产脚本，修复后若执行会被 404 拒绝。
4. 建议在 P4 前增加认证端点清单/启动自检，防止新端点再次绕过注册策略。
5. 未 commit，未 push。

---

## 8. 审查请求

请确认：

1. 路由级 404 是否作为邀请码绕过的最终修复。
2. 是否需要在 P4 增加 Better Auth 暴露端点清单检查。
3. 是否批准先完成 P1-AUTH 验收，再进入 P3-3 结算设计。
