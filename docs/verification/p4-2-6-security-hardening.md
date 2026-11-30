# P4-2.6 安全小范围加固

> 日期：2026-11-26
> 状态：**本机实现与测试完成；报告级验收通过（2026-11-26）；未部署；play 仍 404；P4-1 冻结**
> 范围：审计邮箱、TOTP 辅助端点、logout-all / room close / room leave 限流
> 不包含：健康检查访问限制、Session token 数据库明文、P4-1/P4-3/P4-4

---

## 1. 审计邮箱清理

- `ADMIN_TOTP_RESET` 审计不再写入目标管理员邮箱，只保留 `targetId` 与计数。
- `admin:create` 的 `ADMIN_BOOTSTRAPPED` / `ADMIN_ROLE_ENSURED` 审计不再写入邮箱，只保留 `targetId`。
- 审计记录仍可通过 `targetId` 关联用户。
- 未新增敏感操作审计数据。

测试：`p4-2-3-admin-totp.test.ts` 的 TOTP 重置用例新增断言，审计详情不包含管理员邮箱。

---

## 2. TOTP 辅助端点

新增两个平台包装端点：

- `POST /api/auth/two-factor/get-totp-uri`
- `POST /api/auth/two-factor/generate-backup-codes`

行为：

- 先执行 `requireAdmin`（ACTIVE + ADMIN + 已验证 TOTP）；
- 再交给 Better Auth 处理；
- 响应统一设置 `Cache-Control: no-store`；
- 不额外写审计，避免重复记录敏感操作数据；
- Better Auth 仍要求有效 Session 与密码（`get-totp-uri` / `generate-backup-codes` 的原始行为）。

测试：绑定真实 TOTP 后调用两个端点，均返回 200 且 `Cache-Control: no-store`；未登录返回 401；错误密码返回 400；普通用户返回 403。

---

## 3. 玩家 mutation 限流

沿用 `consumeRateLimit` + `apiRateLimited`，按用户计数：

| 端点 | 限制 |
| --- | --- |
| `POST /api/auth/logout-all` | 10 / 分钟 / 用户 |
| `POST /api/rooms/[code]/close` | 10 / 分钟 / 用户 |
| `POST /api/rooms/[code]/leave` | 20 / 分钟 / 用户 |

说明：

- `logout-all` 成功后会删除当前 Session，同一 Cookie 的后续请求通常先得到 401；该限流主要覆盖多 Session/并发窗口，属于防御性限制。
- 房间 close/leave 仍保留房主/成员校验与同源校验，限流不替代授权。

新增测试：`tests/integration/p4-2-6-room-level-rate-limit.test.ts`，2/2 通过：

1. 房主连续关闭房间第 11 次 → 429 + `Retry-After`。
2. 成员连续离开房间第 21 次 → 429 + `Retry-After`。

---

## 4. 全量验证

```text
npm run verify
35 个测试文件 / 179 项测试通过
lint / typecheck / build 通过
```

静态检查：

- 18 个管理处理函数仍全部经过 `requireAdmin`，18 个管理限流调用未变。
- 新增两个 TOTP 包装端点均调用 `requireAdmin`。
- 三个新增玩家限流均在同源校验之后、业务操作之前执行。

---

## 5. 边界与未处理

- 未改 schema、migration 或数据库。
- `/api/health` 的公开访问未改，留给 P4-4。
- Session token 数据库明文继续按已接受风险记录，不在本轮扩大处理。
- P4-1 冻结；play 继续 404。
- 未连接 VPS、未部署、未执行生产 migration。
- 未 commit / push。
