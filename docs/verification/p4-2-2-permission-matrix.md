# P4-2.2 资源归属与权限测试矩阵

> 日期：2026-11-26
> 状态：**矩阵与权限边界复核完成；SSE 权限撤销已修复（P4-2.2.1）；管理员 TOTP 已实现（P4-2.3）；管理端点限流已补齐（P4-2.4.2）；安全加固完成（P4-2.6）；最终回归通过、P4-2 认证与权限范围冻结（P4-2.7）；全量 179/179**
> 范围：未登录、游客、注册用户、房主/成员、玩家/非玩家、管理员、封禁用户
> 依据：`docs/verification/p4-2-1-auth-inventory.md`

---

## 1. 测试矩阵

| # | 身份 | 场景 | 预期 | 现有覆盖 | 结论 |
| --- | --- | --- | --- | --- | --- |
| 1 | 未登录 | 访问受保护 HTTP 接口 | 401 | `auth.test.ts` guard + 新增路由级测试 | 已覆盖（本机补测） |
| 2 | 游客 | 创建/查看/加入房间、快速游戏 | 允许 | `rooms-api.test.ts`、`game-api.test.ts` | 已覆盖 |
| 3 | 游客 | 长期游戏查看/提交/历史/SSE | 拒绝 | `auth.test.ts`、`p3-2-5-security.test.ts` | 已覆盖 |
| 4 | 注册用户 | 访问他人房间/游戏资源 | 拒绝或隐藏 | `rooms-api.test.ts`、`p3-2-5-security.test.ts` | 已覆盖 |
| 5 | 非房主成员 | 关闭房间、开始游戏 | 403 | `rooms.test.ts`、`game-api.test.ts` | 已覆盖 |
| 6 | 非房间成员 | 聊天读取/发送、SSE | 403 | `rooms-api.test.ts` | 已覆盖 |
| 7 | 非玩家 | 快速游戏查看 | 403 | `game-api.test.ts` | 已覆盖 |
| 8 | 非玩家 | 快速游戏动作 | 403 | 新增 `p4-2-2-permission-matrix.test.ts` | 已覆盖（本机补测） |
| 9 | 普通用户 | 访问管理员接口 | 403 | `auth.test.ts`、`p3-2-5-security.test.ts` | 已覆盖 |
| 10 | 被封禁用户 | 旧 Session 访问接口 | 401/立即失效 | guard + 新增 Session 删除/审计/路由级测试 | 已覆盖（本机补测） |
| 11 | 管理员 | 正常管理操作并审计 | 200 + `AdminAuditLog` | 新增封禁 + 审计断言 | 已覆盖（本机补测） |
| 12 | 任意 | 篡改 URL 中 userId/roomId/gameId | 拒绝或隐藏 | `game-api.test.ts`、`p3-2-5-security.test.ts` | 已覆盖 |
| 13 | 成员 | 建立 SSE 后离开/被撤销权限 | 连接应失效 | P4-2.2.1 已修复 + 5 项补测 | 已覆盖（本机） |
| 14 | 房主 | 转移后旧房主关闭/开局 | 403 | rooms service + 新增路由级旧权限测试 | 已覆盖（本机补测） |
| 15 | 玩家 | 重复 actionId | 幂等，不重复结算 | `game-api.test.ts` | 已覆盖 |
| 16 | 游客 | 升级后房间/游戏/聊天归属 | 迁移到新用户 | `guest-migration.test.ts`、`auth-endpoint.test.ts` | 已覆盖（服务层 + 链接） |
| 17 | 管理员 | 管理端点限流 | 合理限制 | P4-2.4.2 已补齐 9 个缺口 + 4 项限流测试 | 已覆盖（本机） |
| 18 | 生产 | Cookie 属性 / TOTP / CSP | 符合 P4-2 门槛 | TOTP 已实现（P4-2.3）；Cookie/CSP 未测 | Cookie/CSP 待后续生产验收 |

---

## 2. 现有测试资产

- `tests/integration/auth-endpoint.test.ts`：直接注册拦截、邀请码包装、游客升级、错误 Origin/邀请码、注册限流。
- `tests/integration/auth.test.ts`：Session 7 天、角色/状态从数据库读取、游客注册限制、未登录 guard、封禁 guard、`logout-all`、客户端不能自提权。
- `tests/integration/rooms.test.ts`：房间生命周期、满员并发、房主转移、关闭、离开、非成员投影。
- `tests/integration/rooms-api.test.ts`：游客创建房间、伪造 hostId 被忽略、非成员聊天/SSE 拒绝、聊天限流。
- `tests/integration/game-api.test.ts`：游戏列表、房主开局、非房主 403、视图投影、伪造 actor、幂等 action、SSE。
- `tests/integration/p3-2-5-security.test.ts`：参与者/管理员/游客矩阵、管理员视图分离、长期游戏提交越权、时间边界、SSE 不发布失败提交。
- `tests/integration/guest-migration.test.ts`：游客升级事务迁移与回滚。
- `tests/integration/invites.test.ts`：邀请预占/消费/并发/过期/撤销/掩码。
- `tests/integration/room-hub.test.ts`：房间 SSE 隔离与连接计数。

---

## 3. 本轮补测结果

只补缺口，不改业务实现。新增 `tests/integration/p4-2-2-permission-matrix.test.ts`，4/4 通过：

1. 未登录访问代表性受保护路由：房间创建/查看、游戏列表、管理员游戏列表 → 401。
2. 管理员封禁用户后：旧 Session 立即失效、Session 被删除、写 `USER_STATUS_CHANGED` 审计。
3. 房主转移后：旧房主关闭房间 403；新房主关闭 200。
4. 非玩家对快速游戏发起动作 → 403。

全量回归：`npm run verify` 通过；35 个测试文件 / 179 项测试；lint、typecheck、build 通过。P4-2.2.1 的 5 项 SSE 测试见 `p4-2-2-1-sse-revocation.md`；P4-2.3 的 7 项 TOTP 测试见 `p4-2-3-admin-totp.md`；P4-2.4.2 的 4 项限流测试与 P4-2.6 的 2 项房间限流测试见对应验收文档。

未补：Cookie 生产属性、CSP；认证前 IP 粗限流和邀请列表分页按决策排除在 P4-2.4 本轮之外。

---

## 4. SSE 权限变化：已修复（P4-2.2.1）

- 房间/对局 listener 增加 active 标记与 close 回调；`publish` 跳过非 active。
- 离房只撤销该房间连接；关房清理整房；封禁撤销该用户全部房间/对局连接。
- 重连仍重新执行身份、成员/玩家校验。
- 详见 `docs/verification/p4-2-2-1-sse-revocation.md`。

---

## 5. 管理员 TOTP：已实现（P4-2.3）

- Better Auth `twoFactor` 插件；管理员必须绑定 TOTP 才能访问管理 API。
- `requireAdmin` 同时校验 `twoFactorEnabled` 与 `verified=true` 的 `TwoFactor` 行。
- 未绑定管理员只能访问 `/admin/security`；普通用户不可进入绑定流程。
- 每次登录都要求 TOTP；`trustDevice` 被服务端丢弃。
- 恢复码加密存储、只展示一次、一次性消费。
- CLI 重置：`npm run admin:reset-2fa -- <email>`，写 `ADMIN_TOTP_RESET` 审计。
- 详见 `docs/verification/p4-2-3-admin-totp.md`。

---

## 6. 管理端点限流：已补齐（P4-2.4.2）

- 18 个管理处理函数全部要求 `requireAdmin`（ACTIVE + ADMIN + TOTP）。
- 原 9 个无限流处理函数已全部接入 `consumeRateLimit`：
  - 邀请列表/创建/详情/撤销；
  - 消息删除；
  - 全量 Session 撤销（1 次 / 5 分钟）；
  - 用户角色、状态、Session 撤销。
- 统一 429 + `Retry-After`；按管理员 userId 隔离。
- 新增 4 项测试：邀请创建 429、管理员隔离、未登录 401、全量撤销第二次 429。
- 详见 `docs/verification/p4-2-4-2-admin-rate-limit-config.md`。

---

## 7. P4-2.5 安全收尾

- 全路由权限、敏感操作、TOTP/Session/审计泄漏只读盘点完成。
- 未发现可绕过平台权限的主路径；剩余低风险加固项与 P4-1/P4-3/P4-4 归属见 `docs/verification/p4-2-5-security-closeout.md`。

---

## 8. P4-2.6 安全小范围加固

- 审计邮箱从 TOTP 重置与管理端创建审计中移除，保留 targetId。
- TOTP `get-totp-uri` / `generate-backup-codes` 增加管理员包装与 `no-store`。
- `logout-all`、房间 `close`、房间 `leave` 增加小限流。
- 详见 `docs/verification/p4-2-6-security-hardening.md`。

---

## 9. P4-2.7 最终回归与冻结

- 全量 35/179 与重点 7 文件/31 项回归通过；42/46 路由复核。
- migration 无差异；测试库最新，开发库未迁移。
- P4-2 认证与权限范围冻结，详见 `docs/verification/p4-2-final-acceptance.md`。

---

## 10. 边界

- 未改代码/配置/数据库 schema。
- 未连接 VPS、未开放 play、未接入 P4-1。
- 未 commit/push。
