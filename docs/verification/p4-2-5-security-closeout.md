# P4-2.5 安全收尾盘点

> 日期：2026-11-26
> 状态：**只读收尾盘点完成；报告级验收通过（2026-11-26）；未改代码；play 仍 404；P4-1 冻结**
> 范围：API 路由权限、敏感操作保护、TOTP/恢复码/Session/审计泄漏、剩余风险归属
> 不包含：新增功能、修复实现、生产部署、P4-1/P4-3/P4-4

---

## 1. 结论

本轮未发现可绕过平台权限直接获得管理员能力或读取完整 `Game.state` 的路径。

P4-2 的认证、授权、管理员 TOTP、SSE 权限撤销、管理端点限流与配置口径已完成本机闭环。剩余问题以低风险加固项和生产门禁为主，没有发现需要暂停朋友测试的新阻断项；P4-1/P4-4 仍是开放 play 的硬门禁。

---

## 2. 路由与权限盘点

静态扫描：**40 个 API route 文件、44 个导出处理函数**。

### 2.1 受保护路由

| 路由组 | 认证/授权 | mutation 同源 | 限流 | 结论 |
| --- | --- | --- | --- | --- |
| `/api/admin/**` | `requireAdmin`（ACTIVE + ADMIN + TOTP） | 全部 | 18/18 处理函数均有限流 | 通过 |
| 房间创建/加入/查看/聊天/开局 | `requireUser` + service 成员/房主校验 | 全部 mutation | 有（创建/加入/查看/聊天/开局） | 通过 |
| 房间关闭/离开 | `requireUser` + service 房主/成员校验 | 全部 | **无显式限流** | 低风险加固项 |
| 快速游戏列表/查看/动作/SSE | `requireUser` + 玩家/对局校验 | 动作有 | 列表/查看/动作有；SSE 用连接上限 | 通过 |
| 长期游戏历史/提交/SSE | `requireRegistered` / 玩家校验 | 提交有 | 历史/提交有；SSE 用连接上限 | 通过 |
| `/api/auth/me` | Session | — | 无（只读自身） | 通过 |
| `/api/auth/logout-all` | `requireUser` | 有 | **无显式限流** | 低风险加固项 |
| `/api/auth/guest` / `/register` | 公开，按固定产品语义 | 有 | 有 | 通过 |
| `/api/auth/[...all]` | Better Auth | Better Auth Origin/CSRF | Better Auth 内置 | 通过 |
| `/api/auth/two-factor/enable` | `requireAdminIdentity` + Better Auth | Better Auth | Better Auth `/two-factor/*` 3/10 秒 | 通过 |
| `/api/auth/two-factor/verify-*` | 2FA Cookie + Better Auth | Better Auth | Better Auth `/two-factor/*` 3/10 秒 | 通过 |
| `/api/health` | 公开 | — | 无 | 可接受（无敏感细节） |
| `/api/dev/sse` | 公开但生产环境 404 | — | 无 | P4-4 验证 NODE_ENV |

### 2.2 未发现越权

- 未登录访问平台业务 API → 401。
- 游客访问长期游戏历史/提交 → 403。
- 非房间成员聊天/SSE、非房主关闭/开局、非玩家游戏动作 → 403（现有测试覆盖）。
- 普通用户访问管理员 API → 403；未绑定 TOTP 的管理员 → 403 `TOTP_SETUP_REQUIRED`。
- Better Auth 直接 `/sign-up/email` → 404；`/two-factor/disable` 与恢复码查看端点 → 404/不可用。
- `update-user` 传入 `role/status` 不会提权；`auth.test.ts` 已覆盖。

---

## 3. 敏感操作保护

| 操作 | 权限/归属 | 同源 | 限流 | 审计 |
| --- | --- | --- | --- | --- |
| 管理员角色/状态/Session 撤销 | `requireAdmin` + 目标校验 | 有 | 有（2.4.2） | 有 |
| 全量撤销 Session | `requireAdmin` + `confirm:true` | 有 | 1 / 5 分钟 | 有 |
| 邀请码创建/撤销 | `requireAdmin` | 有 | 有（2.4.2） | 有 |
| 管理员删除聊天 | `requireAdmin` | 有 | 有（2.4.2） | 有 |
| 长期游戏锁定/预览/结算/回滚 | `requireAdmin` | 有 | 有 | 有 |
| TOTP 启用/验证 | 管理员身份 + 2FA Cookie | Better Auth | Better Auth | 启用/验证有审计 |
| TOTP CLI 重置 | 受控终端 + 管理员目标 | — | — | `ADMIN_TOTP_RESET` |
| 房间关闭/离开 | 房主/成员校验 | 有 | 无 | 无（非管理员操作） |
| 当前用户全设备登出 | 自身 Session | 有 | 无 | 无（非管理员操作） |

---

## 4. TOTP / 恢复码 / Session / 审计泄漏检查

### 4.1 通过

- `requireAdmin` 同时检查 `twoFactorEnabled` 与 `verified=true` 的 `TwoFactor` 行。
- TOTP secret 与恢复码由 Better Auth 加密存储；测试断言恢复码不以明文 JSON 存储。
- 恢复码只在绑定成功时展示一次；使用后一次性消费；不可通过 HTTP 查看旧恢复码。
- `trustDevice` 由包装端点丢弃；每次登录都验证 TOTP。
- 管理 Session 在 TOTP 启用/登录后只保留新 Session；旧 Session 失效。
- `getCurrentSession` 每次从数据库读取 `role/status`，不信任 Session payload。
- SSE 只发送信号（revision、status、messageId、计数），不发送 `Game.state` 或聊天正文。
- 邀请码列表对兑换邮箱做掩码；测试覆盖。
- API 错误不返回堆栈、SQL 或内部路径；未预期错误只记录通用事件名。
- 管理审计无公开读取 API；审计内容基本为角色/状态/计数/ID。
- 生产 `dev/sse` 返回 404；开发端点不进入生产。

### 4.2 低风险加固项

1. **管理审计中的管理员邮箱明文**
   - `ADMIN_TOTP_RESET` 审计 detail 含目标邮箱；
   - `admin:create` 的 `ADMIN_BOOTSTRAPPED` / `ADMIN_ROLE_ENSURED` detail 含邮箱。
   - 无审计读取 API，影响限于数据库/备份访问；建议改为 targetId + 掩码邮箱，或明确记录为受控 PII。

2. **TOTP 辅助端点未包装**
   - `/two-factor/get-totp-uri` 与 `/two-factor/generate-backup-codes` 仍由 Better Auth 处理；
   - 需要有效 Session + 密码，未发现提权；
   - 未由平台包装统一设置 `Cache-Control: no-store`（原始 Better Auth 响应）；需核实或加包装；
   - 未写管理员审计；
   - 建议后续包装或明确接受。

3. **三个已认证 mutation 无显式限流**
   - `/api/auth/logout-all`（仅自身）；
   - `/api/rooms/[code]/close`、`/leave`（房主/成员校验）。
   - 影响低，但可补齐与其他 mutation 一致的小限流。

4. **健康检查公开**
   - `/api/health` 暴露版本、uptime、DB 延迟；无敏感细节。
   - 是否只允许 Caddy/内网访问，由 P4-4 决定。

### 4.3 P4-2.6 处理结果

- 已从 TOTP 重置与管理端创建审计中移除邮箱明文，保留 `targetId`。
- 已为 `get-totp-uri` / `generate-backup-codes` 增加管理员包装与 `no-store`，不重复写敏感审计。
- 已为 `logout-all`、房间 `close`、房间 `leave` 增加小限流。
- 健康检查访问限制与 Session token 数据库明文维持原决策，不在 P4-2.6 扩大处理。

---

## 5. 剩余风险归属

| 风险/缺口 | 归属 | 说明 |
| --- | --- | --- |
| 生产备份、独立恢复、备份加密/异地副本 | P4-1 | 继续冻结；开放 play 硬门禁 |
| 生产管理员真实绑定 TOTP | P4-1/P4-4 上线验收 | 代码已实现，生产未绑定 |
| 生产 HTTPS Cookie `Secure` 实测 | P4-4 | 代码未显式覆盖 Better Auth 默认值 |
| CSP / 安全响应头 | P4-4（或后续安全项） | 当前未实现 |
| play 反代、SSE 经 Caddy 不缓冲、重启恢复 | P4-4 | play 继续 404 |
| 结构化日志、告警、失败可见性 | P4-3 | `LOG_LEVEL` 仍未读取；当前为事件名 `console.error` |
| 健康检查是否对外 | P4-4 | 当前公开；无敏感细节 |
| `TRUST_PROXY` / X-Forwarded-For 只信 Caddy | P4-4 | 生产模板已设 true，需网络隔离验证 |
| 认证前 IP 粗限流 | 已排除 | 本轮只保护已认证管理员操作 |
| 邀请列表分页 | 已排除 | 当前规模接受；数量增长后处理 |
| 管理审计邮箱明文 / TOTP 辅助端点审计 | P4-2.6 已处理 | 审计邮箱已移除；TOTP 辅助端点已包装 no-store；未重复写敏感审计 |
| Session token 数据库明文 | 接受风险 | 依赖 DB 权限、加密备份与全量撤销；P4-1 负责备份 |
| `ALLOW_GUEST` / `REGISTRATION_MODE` | 已解决 | 已从配置示例移除，固定行为 |
| `LOG_LEVEL` 未读取 | P4-3 | 仍存在于 `.env.example`，改值不生效 |

---

## 6. 验证与测试依据

- 全量回归（P4-2.5 盘点时点）：**34 个测试文件 / 176 项通过**；lint、typecheck、build 通过。P4-2.6 后当前为 35 个文件 / 179 项。
- 权限：`p4-2-2-permission-matrix.test.ts`、`p3-2-5-security.test.ts`、`auth.test.ts`。
- SSE：`p4-2-2-1-sse-revocation.test.ts`、`room-hub.test.ts`。
- TOTP：`p4-2-3-admin-totp.test.ts`。
- 限流：`p4-2-4-2-admin-rate-limit.test.ts`。
- 投影泄漏：`engine.test.ts`、`game-api.test.ts`、`persistent-*`、`demo-quick.test.ts`。
- 邀请邮箱掩码：`invites.test.ts`。
- Host 路由：`host-routing.test.ts`。

本轮未新增测试（只读盘点）；上述测试结果为最近一次全量回归。

---

## 7. 建议的后续顺序

1. 报告级验收本盘点；
2. 若接受低风险项，进入 P4-3 或 P4-4 准备；
3. 低风险加固可作为 P4-2.6（小改动）：
   - 审计邮箱掩码；
   - TOTP 辅助端点统一 `no-store` + 审计；
   - logout-all / 房间 close / leave 小限流；
4. P4-1 继续冻结；play 不开放。

---

## 8. 边界

- 本轮只读；未改代码、schema、migration、env 或数据库；
- 未连接 VPS、未部署、未开放 play、未接入 P4-1；
- 未 commit / push。
