# P4-2.4.1 管理端点限流与配置口径盘点

> 日期：2026-11-26
> 状态：**只读盘点完成；盘点时点未改代码；后续 2.4.2 已按本盘点实施（见 `docs/verification/p4-2-4-2-admin-rate-limit-config.md`）；play 仍 404；P4-1 冻结**
> 范围：`/api/admin/**` 限流覆盖、`ALLOW_GUEST` / `REGISTRATION_MODE` 定义与实际行为
> 不包含：限流实现、配置开关实现、生产部署、P4-1

---

## 1. 盘点方法

- 静态扫描 `src/app/api/admin/**/route.ts`、`src/platform/rate-limit/limiter.ts`。
- 搜索全部 `ALLOW_GUEST` / `REGISTRATION_MODE` 读取位置。
- 检查认证包装端点、Better Auth catch-all、登录/注册 UI 与相关测试。
- 未运行会改变数据的命令；未连接 VPS。

---

## 2. 管理端点限流覆盖

### 2.1 总览

- `/api/admin/**` 共 **16 个 route 文件 / 18 个处理函数**。
- 18 个处理函数全部调用 `requireAdmin`（现要求 ACTIVE + ADMIN + TOTP）。
- **9 个处理函数有 rate limit**（全部是长期游戏管理），**9 个没有**。
- 所有 mutation 都有 `assertSameOrigin`；GET 不需要。
- 现有管理限流均按 **管理员 userId** 计数，不按 IP；单进程内存桶。
- 管理端点没有专门的 429/`Retry-After` 测试。

### 2.2 已有限流

| 端点 | 方法 | 限制 |
| --- | --- | --- |
| `/api/admin/games` | GET | 60 / 分钟 / 用户 |
| `/api/admin/games` | POST | 5 / 小时 / 用户 |
| `/api/admin/games/[gameId]` | GET | 120 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/lock` | POST | 20 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/pause` | POST | 20 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/preview` | POST | 20 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/resume` | POST | 20 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/settle` | POST | 10 / 分钟 / 用户 / 游戏 |
| `.../days/[dayNumber]/rollback` | POST | 5 / 分钟 / 用户 / 游戏 |

均已使用 `consumeRateLimit` + `apiRateLimited`，返回 429 与 `Retry-After`。

### 2.3 无限流

| 端点 | 方法 | 操作 | 备注 |
| --- | --- | --- | --- |
| `/api/admin/invites` | GET | 列出全部邀请码与最近兑换 | 无分页，查询量随邀请码增长 |
| `/api/admin/invites` | POST | 创建邀请码 | 可被脚本连续调用 |
| `/api/admin/invites/[id]` | GET | 查看单个邀请码 | 读取 |
| `/api/admin/invites/[id]/revoke` | POST | 撤销邀请码 | 可连续调用 |
| `/api/admin/messages/[id]/delete` | POST | 删除聊天消息 | 可批量循环 |
| `/api/admin/security/revoke-all-sessions` | POST | 全量撤销 Session | 仅要求 `confirm:true`，无冷却 |
| `/api/admin/users/[id]/role` | POST | 修改角色 | 有最后管理员/自我降级保护，但无限流 |
| `/api/admin/users/[id]/status` | POST | 封禁/恢复 | 有自我封禁保护，但无限流 |
| `/api/admin/users/[id]/sessions/revoke` | POST | 撤销目标用户全部 Session | 可连续调用 |

### 2.4 残余风险

- 管理限流在 `requireAdmin` 之后执行；未登录请求仍会先做 Session/用户数据库查询，缺少认证前的 IP 级保护。
- `revoke-all-sessions` 是最危险的端点，但没有冷却；虽然有确认字段。
- 邀请列表没有分页，限流只能降低频率，不能限制单次响应体。
- `consumeRateLimit` 是进程内 Map；重启清零、单实例假设成立，但多实例部署会失效（当前架构明确单实例）。
- 桶数量超过 10,000 时才清理过期项；管理端点 key 数量有限，风险低。
- 未找到管理端点 429 测试；现有 429 测试集中在注册、聊天等玩家路径。
- 玩家/IP 限流依赖 `getClientIp`；`TRUST_PROXY=false` 时所有请求共享 `local` 桶。生产部署模板已设 `TRUST_PROXY=true`；管理限流按 userId，不受此影响。

---

## 3. `ALLOW_GUEST` 现状

### 3.1 定义位置（盘点时点；2.4.2 已删除）

- `.env.example:9`：`ALLOW_GUEST="true"`
- `deploy/youju.env.example:31`：`ALLOW_GUEST=true`
- `docs/decisions/p4-4-vps-deployment-plan.md:291`：`ALLOW_GUEST=true`

### 3.2 代码读取

- `grep` `src/`、`scripts/`、`tests/`：**没有任何读取**。
- 修改该值不会改变行为。

### 3.3 实际行为

- `/api/auth/guest` 始终创建匿名用户（5 次/小时/IP）。
- Better Auth `anonymous` 插件始终启用；catch-all 只拦截 `/sign-up/email`，**直接 `/api/auth/sign-in/anonymous` 仍可用**（Better Auth 限流 3/分钟）。
- `/enter` 始终显示“游客进入”并默认选中；`EnterForm` 无 `allowGuest` 参数。
- `/register` 文案、`RoomForms` 文案都假设游客可用。
- 现有大量测试直接使用 `auth.api.signInAnonymous()`。

### 3.4 若实现关闭

最小正确实现至少要同时处理：

1. `/api/auth/guest` 返回 403；
2. 直接 `/api/auth/sign-in/anonymous` 也要关闭（静态包装或条件注册插件）；
3. 登录页隐藏/禁用游客入口并调整文案；
4. 明确已有匿名 Session 是继续有效还是失效；
5. 测试覆盖关闭状态，且未设置时默认保持当前行为（true）。

---

## 4. `REGISTRATION_MODE` 现状

### 4.1 定义位置（盘点时点；2.4.2 已删除）

- `.env.example:10`：`REGISTRATION_MODE="invite"`，注释 `open | invite | closed`
- `deploy/youju.env.example:32`：`REGISTRATION_MODE=invite`
- `docs/decisions/p4-4-vps-deployment-plan.md:292`：`REGISTRATION_MODE=invite`

### 4.2 代码读取

- `grep`：**没有任何读取**。
- 三个取值 `open` / `invite` / `closed` 都没有对应分支。

### 4.3 实际行为

- `/api/auth/register` 始终走邀请码：
  - `registerSchema` 强制 `inviteCode`（4–32 字符）；
  - `reserveInvite` / `consumeInvite` 执行预占与消费；
  - 限流 10/分钟/IP + 5/分钟/邮箱。
- Better Auth 直接 `/sign-up/email` 始终 404。
- `/register` 页面固定为邀请制；`RegisterForm` 始终显示邀请码输入框。
- 测试固定为邀请制；没有 open/closed 测试。

### 4.4 若实现三态

需要明确并实现：

- `open`：包装端点无需邀请码；`registerSchema` 邀请码可选；UI 邀请码可选；直接 `/sign-up/email` 是否仍禁止？
- `invite`：当前行为。
- `closed`：`/api/auth/register` 返回 403/404；UI 隐藏注册入口；已有账号登录不受影响。
- 未设置时的默认值（建议 `invite` 保持现状）。
- 公开注册面增加后的限流、滥用与账号清理策略。

---

## 5. 最小修改建议

### 5.1 配置口径：建议先移除假配置（方案 A，已采纳）

当前实际行为正好是：

- 游客始终可用；
- 注册始终邀请制。

在“小范围朋友测试”的目标下，最小且零行为风险的方案是：

- 从 `.env.example`、`deploy/youju.env.example`、`docs/decisions/p4-4-vps-deployment-plan.md` 删除 `ALLOW_GUEST` 与 `REGISTRATION_MODE`；
- 在文档中明确固定行为：游客始终可用、注册仅邀请制；
- 保留 `LOG_LEVEL` 的同类问题记录（本轮不处理）。

优点：不增加公开注册面、不改登录/注册逻辑、不需要新测试。
缺点：运维不能通过 env 关闭游客或切换注册模式。

如果确实需要运维开关，再单独做方案 B（实现三态/游客开关 + UI + 安全测试），不建议在 2.4.1 顺手实现。

### 5.2 管理端点限流：建议补齐 9 个缺口（已采纳）

沿用现有 `consumeRateLimit` + `apiRateLimited`，不引入新依赖：

| 端点 | 建议限制 |
| --- | --- |
| `/api/admin/invites` GET | 60 / 分钟 / 用户 |
| `/api/admin/invites` POST | 10 / 小时 / 用户 |
| `/api/admin/invites/[id]` GET | 120 / 分钟 / 用户 |
| `/api/admin/invites/[id]/revoke` POST | 20 / 分钟 / 用户 |
| `/api/admin/messages/[id]/delete` POST | 30 / 分钟 / 用户 |
| `/api/admin/users/[id]/role` POST | 10 / 分钟 / 用户 |
| `/api/admin/users/[id]/status` POST | 10 / 分钟 / 用户 |
| `/api/admin/users/[id]/sessions/revoke` POST | 20 / 分钟 / 用户 |
| `/api/admin/security/revoke-all-sessions` POST | 1 / 5 分钟 / 用户 |

可选加固（不作为本轮必须）：

- 管理路由认证前的 IP 级粗限流；
- 邀请列表分页；
- 管理限流 key 常量集中化。

### 5.3 测试最小集

- 9 个端点中至少覆盖：
  - 邀请创建达到上限 → 429 + `Retry-After`；
  - 全量撤销 Session 第二次立即调用 → 429；
  - 普通管理员 A 达限不影响管理员 B；
  - 未登录调用仍为 401（限流不泄露权限状态）。
- 现有 172 项测试（当前 179 项）必须保持通过。

---

## 6. 已确认（2026-11-26）

1. 配置口径采用 **方案 A**：删除 `ALLOW_GUEST` / `REGISTRATION_MODE` 假配置，固定为“游客可用、注册仅邀请制”。
2. 9 个管理端点按上表补齐限流，沿用 `consumeRateLimit` + `apiRateLimited`；`revoke-all-sessions` 为 1 次 / 5 分钟。
3. “认证前 IP 粗限流”和“邀请列表分页”排除在 P4-2.4 本轮之外。

实施与测试结果见 `docs/verification/p4-2-4-2-admin-rate-limit-config.md`。

---

## 7. 边界

- 本文为盘点时点记录；2.4.2 的代码/测试/文档改动见 `docs/verification/p4-2-4-2-admin-rate-limit-config.md`；
- 未连接 VPS、未部署、未开放 play、未接入 P4-1；
- 未 commit / push。
