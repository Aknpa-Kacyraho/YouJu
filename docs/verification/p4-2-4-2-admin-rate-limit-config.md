# P4-2.4.2 管理端点限流与配置口径实施

> 日期：2026-11-26
> 状态：**本机实现与测试完成；报告级验收通过（2026-11-26）；未部署；play 仍 404；P4-1 冻结**
> 范围：9 个管理端点限流、`ALLOW_GUEST` / `REGISTRATION_MODE` 假配置清理
> 不包含：认证前 IP 粗限流、邀请列表分页、生产 Cookie/CSP、P4-1

---

## 1. 配置口径清理

采用方案 A：删除未实现的配置，不改变实际行为。

删除位置：

- `.env.example`
- `deploy/youju.env.example`
- `docs/decisions/p4-4-vps-deployment-plan.md`
- `ARCHITECTURE.md` 环境变量示例

新增说明：游客始终可用；公开注册关闭，注册仅接受邀请码。

未修改：

- `/api/auth/guest`
- `/api/auth/register`
- 登录页、注册页
- Better Auth 插件与认证逻辑
- 数据库

`ALLOW_GUEST` / `REGISTRATION_MODE` 不再作为可切换配置出现；旧环境中即使残留同名变量也不会生效。

---

## 2. 管理端点限流

沿用现有 `consumeRateLimit` + `apiRateLimited`，按管理员 `userId` 计数。

| 端点 | 方法 | 限制 |
| --- | --- | --- |
| `/api/admin/invites` | GET | 60 / 分钟 / 用户 |
| `/api/admin/invites` | POST | 10 / 小时 / 用户 |
| `/api/admin/invites/[id]` | GET | 120 / 分钟 / 用户 |
| `/api/admin/invites/[id]/revoke` | POST | 20 / 分钟 / 用户 |
| `/api/admin/messages/[id]/delete` | POST | 30 / 分钟 / 用户 |
| `/api/admin/users/[id]/role` | POST | 10 / 分钟 / 用户 |
| `/api/admin/users/[id]/status` | POST | 10 / 分钟 / 用户 |
| `/api/admin/users/[id]/sessions/revoke` | POST | 20 / 分钟 / 用户 |
| `/api/admin/security/revoke-all-sessions` | POST | 1 / 5 分钟 / 用户 |

同时确认：

- 18 个管理处理函数仍全部调用 `requireAdmin`。
- 所有管理 mutation 仍先执行同源校验。
- 429 响应统一为 `{ ok: false, error: { code: "RATE_LIMITED" } }`，并带 `Retry-After`。
- 限流 key 包含管理员 userId，管理员之间互不影响。
- 未登录请求在 `requireAdmin` 阶段返回 401，不进入限流计数。

---

## 3. 新增测试

`tests/integration/p4-2-4-2-admin-rate-limit.test.ts`，4/4 通过：

1. 邀请码创建第 11 次 → 429，带 `Retry-After`，错误码 `RATE_LIMITED`。
2. 管理员 A 达限后返回 429；管理员 B 仍可创建邀请码。
3. 未登录调用管理端点 → 401 `UNAUTHENTICATED`。
4. 全量撤销 Session 第一次 200；重新完成密码 + TOTP 登录后第二次 → 429。

其中第 4 项实际执行了：

- 绑定真实 TOTP；
- 第一次全量撤销删除全部 Session；
- 重新密码登录 + TOTP 验证，获得新 Session；
- 第二次调用命中同一管理员限流桶。

---

## 4. 验证结果

```text
npm run verify
34 个测试文件 / 176 项测试通过
lint / typecheck / build 通过
```

> P4-2.4.2 验收时点结果；P4-2.6 后当前为 35 个测试文件 / 179 项。

静态检查：

- 16 个管理 route 文件、18 个处理函数全部含 `requireAdmin`。
- 16 个管理 route 文件共 18 个 `consumeRateLimit` 调用，处理函数与限流调用一一对应。
- 管理 mutation 均保留 `assertSameOrigin`。

排除项（按决策不纳入本轮）：

- 认证前 IP 粗限流；
- 邀请列表分页；
- 生产 Cookie `Secure` 实测与 CSP。

---

## 5. 边界

- 未改 schema、migration 或数据库；未改认证/登录/注册逻辑。
- 未连接 VPS、未部署、未执行生产 migration。
- 未接入 P4-1；play 继续 404。
- 本机开发库 `data/youju.db` 仍未应用既有 pending migrations；如需本地开发服务器，先执行 `npm run db:migrate`。
- 未 commit / push。
