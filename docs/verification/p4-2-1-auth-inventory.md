# P4-2.1 认证与权限现状盘点

> 日期：2026-11-26
> 状态：**只读盘点；P4-2.3 管理员 TOTP 已在本机实现；play 仍 404；P4-1 冻结**
> 范围：现有登录、注册、游客、管理员权限、资源归属、邀请码、限流与审计
> 不包含：CSP、生产 Cookie 实测、任何生产配置修改；TOTP 实现见 `docs/verification/p4-2-3-admin-totp.md`

---

## 1. 认证机制

### 1.1 主体

- 认证由 Better Auth 统一管理：邮箱密码、Session、匿名游客插件。
- `src/platform/auth/auth.ts`：
  - `emailAndPassword` 启用；密码 10–128；
  - Session 7 天，更新间隔 1 天；
  - `role` / `status` 是 Better Auth 附加字段，`input: false`，客户端不能直接指定；
  - 内置限流：全局 30/分钟；登录 5/分钟、注册 3/分钟、匿名登录 3/分钟；
  - 匿名插件 `onLinkAccount` 调用游客迁移。
- `src/platform/auth/guards.ts`：
  - Session 从 Cookie/Headers 取；每次请求从数据库读取 `role`/`status`；
  - `status !== ACTIVE` 直接视为未登录；
  - 未知 status 按 `SUSPENDED` 处理（fail-closed）。

### 1.2 注册

- 公网直接 `POST /api/auth/sign-up/email` 被拦截为 404：
  - `src/app/api/auth/[...all]/route.ts` 只放行 Better Auth 其他端点；
  - 注册必须走平台包装端点 `/api/auth/register`。
- `/api/auth/register`：
  - 同源校验；
  - 邮箱、密码、昵称、邀请码 Zod 校验；
  - IP 10/分钟、邮箱 5/分钟限流；
  - 邀请码预占 → Better Auth 创建用户 → 消费/释放；
  - 失败时按是否已创建用户决定消费还是释放，避免邀请码超额使用。

### 1.3 游客

- `/api/auth/guest`：
  - 同源校验；
  - 每 IP 5 次/小时；
  - 调用 Better Auth 匿名登录；
  - 昵称 2–16 字；
  - 创建后尝试更新昵称，失败不回滚已创建 Session。
- 游客升级：
  - 通过 `/api/auth/register` + 邀请码完成；
  - Better Auth `onLinkAccount` 触发 `runGuestLinkMigration`；
  - 单事务迁移 `hostId`、`RoomMember`、`Game.createdById`、`GamePlayer`、`GameAction`、`ChatMessage`、`InviteRedemption`；
  - 写 `GuestLink` 和 `GUEST_LINKED` 审计；
  - 测试覆盖“游客通过邀请包装端点升级”。

### 1.4 登录与 Session

- `POST /api/auth/sign-in/email` 由 Better Auth 处理；登录限流 5/分钟。
- `GET /api/auth/me`：读取当前 Session；未登录返回 401；不强制登录。
- `POST /api/auth/logout-all`：要求登录；删除当前用户全部 Session；无额外限流。
- 封禁用户时，管理端点会删除其全部 Session；`getCurrentSession` 也会拒绝非 ACTIVE 用户。

---

## 2. 接口权限矩阵

### 2.1 无需登录

| 接口 | 说明 |
| --- | --- |
| `/api/health` | 健康检查；play/根域公网配置为 404 |
| `/api/auth/sign-in/email` | Better Auth 登录 |
| `/api/auth/guest` | 游客创建包装端点 |
| `/api/auth/register` | 邀请码注册包装端点 |
| `/api/auth/me` | 可选读取当前用户；未登录 401 |
| Better Auth 其他只读 Session 端点 | 由 Better Auth 处理；直接邮箱注册被 404 |

### 2.2 要求登录（`requireUser`，游客可用）

- `/api/rooms`（创建房间）
- `/api/rooms/[code]`（查看房间）
- `/api/rooms/[code]/join`
- `/api/rooms/[code]/leave`
- `/api/rooms/[code]/close`
- `/api/rooms/[code]/messages` GET/POST
- `/api/rooms/[code]/stream`
- `/api/rooms/[code]/start`
- `/api/games`（游戏列表）
- `/api/games/[gameId]`（快速游戏；长期游戏额外要求注册）
- `/api/games/[gameId]/actions`
- `/api/games/[gameId]/stream`（长期游戏额外要求注册）
- `/api/auth/logout-all`

### 2.3 要求注册用户（`requireRegistered`）

- `/api/games/[gameId]/submissions` POST/GET
- `/api/games/[gameId]/history`
- 长期游戏 `GET /api/games/[gameId]` / `stream`：先 `requireUser`，再显式拒绝 `isAnonymous`。

### 2.4 要求管理员（`requireAdmin`）

- `/api/admin/games` 及所有长期游戏 Day 操作（lock/pause/preview/resume/rollback/settle）
- `/api/admin/invites` GET/POST、详情、撤销
- `/api/admin/messages/[id]/delete`
- `/api/admin/users/[id]/role`、`status`、`sessions/revoke`
- `/api/admin/security/revoke-all-sessions`
- 全部管理路由均先经过 `requireAdmin`；role/status 从数据库读取。

---

## 3. 管理员权限与审计

- `requireAdmin`：`requireUser` + 数据库 `role === ADMIN`。
- `role`/`status` 是 `input: false` 的附加字段，客户端不能通过 Better Auth 自助修改。
- 管理员角色变更：
  - 不能移除最后一个管理员；
  - 不能移除自己的管理员角色；
  - 事务内更新并写 `USER_ROLE_CHANGED` 审计。
- 管理员封禁/状态变更：
  - 不能封禁自己；
  - 非 ACTIVE 时删除目标用户全部 Session；
  - 写 `USER_STATUS_CHANGED` 审计。
- Session 撤销：
  - 管理员撤销目标用户 Session，写 `USER_SESSIONS_REVOKED`；
  - 全量撤销写 `ALL_SESSIONS_REVOKED`。
- 邀请码创建/撤销、人审删除聊天、游客迁移、长期游戏锁定/预览/结算/回滚等均写 `AdminAuditLog`。
- **TOTP（P4-2.1 时点）**：源码中无 `totp` / `two-factor` / `2fa` 实现；管理员仅密码 + Session。P4-2.3 已用 Better Auth 内置插件补齐，详见 `docs/verification/p4-2-3-admin-totp.md`。

---

## 4. 资源归属校验

### 4.1 房间

- 创建：登录用户成为 `hostId`，同时创建 `RoomMember(seat=0)`。
- 查看：`getRoomView` 按 viewer 投影；非成员看不到成员列表，`hostId=null`，`isHost=false`。
- 加入：登录用户凭房间码；仅 `LOBBY` 可加入；满员/进行中/已结束/已关闭拒绝；最小空座位分配。
- 离开：成员才能离开；房主离开后转移给最早加入的剩余成员；无人时关闭房间；`IN_GAME`/`FINISHED` 拒绝离开。
- 关闭：仅 `hostId` 可关闭；`IN_GAME` 拒绝；已关闭幂等。
- 开始游戏：仅 `hostId`；只支持 quick 模式；事务内再次校验 host；房间 `gameId` 唯一约束兜底。
- 聊天：`requireRoomMember`；`CLOSED`/`FINISHED` 拒绝发送；长度 ≤500；已删除消息正文返回空。
- 房间 SSE：`requireRoomMember`；每用户 2、每房间 50、全局 500 连接上限；只发版本/信号。

### 4.2 对局

- 快速游戏查看：`getGameView` 断言当前用户是该局 `GamePlayer`。
- 快速游戏动作：`applyGameAction` 事务内断言 actor 是 `GamePlayer`；`actionId` 幂等；同 `actionId` 不同 actor/type 返回 409。
- 快速游戏 SSE：`getGameAccess` 断言当前用户是玩家；只发版本/信号，不发视图内容。
- 长期游戏：
  - `getPersistentPlayerView` 断言 `GamePlayer`；非参与者统一 404，避免枚举；
  - `submitPersistent` 断言 `GamePlayer`；
  - `getOwnSubmissionHistory` 只返回自己的提交；
  - 长期游戏入口/SSE 要求注册用户。
- 管理员长期游戏视图走独立 `getAdminGameView`，不复用玩家投影；安全测试覆盖管理员/参与者视图分离。

---

## 5. 邀请码规则

- 服务端生成 12 位 Crockford Base32 风格码；规范化时转大写并去除非字母数字；输入 schema 4–32 字符。
- `maxUses` 1–100；可设置过期时间（必须晚于当前）；可撤销；`note` ≤200。
- 预占：
  - 事务内条件更新 `usedCount < maxUses` 且未撤销/未过期；
  - 写 `PENDING` `InviteRedemption`，TTL 15 分钟。
- 消费/释放：
  - 用户创建成功后 `CONSUMED`；
  - 注册失败且用户未创建时 `RELEASED` 并回减 `usedCount`；
  - 过期预占会释放；若邮箱已有用户则按消费处理，避免超额。
- 直接 Better Auth 邮箱注册被 404；注册必须走 `/api/auth/register` + 邀请码。
- 创建/撤销邀请码仅管理员，写审计。
- 注册速率：IP 10/分钟、邮箱 5/分钟；游客 5/小时/IP。

---

## 6. 现有控制与测试

- 同源校验：`assertSameOrigin` 使用 `APP_URL` + `TRUSTED_ORIGINS`；包装端点、房间/游戏 mutation、管理 mutation 使用。
- 限流：
  - 游客 5/小时/IP；
  - 注册 10/分钟/IP + 5/分钟/邮箱；
  - 房间创建 5/小时/IP + 5/小时/用户；
  - 房间查看 60/分钟/IP；
  - 加入 30/分钟/IP + 20/分钟/用户；
  - 聊天读 120/分钟/用户/房间；发 5/10 秒；
  - 游戏列表/查看 60/分钟；动作 30/10 秒；提交 10/10 秒；历史 60/分钟；
  - SSE 连接上限：用户 2、房间/对局 50–100、全局 500。
- 测试覆盖：`auth-endpoint.test.ts`（直接注册拦截、邀请包装、游客升级、错误 Origin/邀请码、注册限流）、`guest-migration.test.ts`、`invites.test.ts`、`p3-2-5-security.test.ts`（参与者/管理员/游客矩阵、投影泄漏、时间边界、SSE 不发布失败提交）。
- P4-2.1 时点未覆盖：TOTP、生产 Cookie 属性、CSP、部分管理端点限流。TOTP 已由 P4-2.3 补充；其余仍在 P4-2.4。

---

## 7. 与 P4-2 范围的差距

| 项 | 现状 | P4-2 动作 |
| --- | --- | --- |
| 管理员 TOTP | P4-2.3 已本机实现并报告级验收通过（插件 + 服务端强制 + 恢复码 + CLI 重置） | 生产管理员绑定与验收 |
| `ALLOW_GUEST` | P4-2.4.2 已从配置示例移除；游客固定可用，不作为开关 | 无（固定行为） |
| `REGISTRATION_MODE` | P4-2.4.2 已从配置示例移除；注册固定邀请制，不作为开关 | 无（固定行为） |
| 生产 Cookie 属性 | 未显式配置/未实测 | 后续生产验收实测 `Secure/HttpOnly/SameSite` |
| CSP | 未实现 | P4-2 按范围至少 Report-Only |
| 管理端点限流 | P4-2.4.2 已补齐 9 个原缺口；18 个处理函数均有限流 | 已有 429 测试覆盖代表性端点 |
| 房间码访问 | 登录用户凭 8 位码加入，游客允许 | 朋友测试前决定是否仅注册/邀请 |
| Secret 轮换 | 有 `BETTER_AUTH_SECRET`，未见轮换演练 | P4-2 文档 + 一次演练 |

---

## 8. 建议的下一小步

P4-2.2 先做“资源归属与权限测试矩阵复核”，重点：

- 非成员看房间是否只得到公开投影；
- 非玩家查看/动作/SSE 是否被拒绝；
- 非管理员访问所有 admin 路由是否被拒绝；
- 被封禁用户立即失效；
- 游客与注册用户的边界是否符合朋友测试目标；
- 邀请码并发/过期/撤销是否仍幂等。

本文件只记录盘点结果，不改代码、不改配置、不连接 VPS；play 继续 404，P4-1 继续冻结。
