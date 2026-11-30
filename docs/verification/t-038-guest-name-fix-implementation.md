# T-038 游客昵称修复实施记录

> 日期：2026-11-27
> 状态：**实现与本地验证完成；未 commit/push、未部署、未连 VPS**
> 授权：用户批准 T-038，采用 A1 失败语义（200 + 实际名 + `nameUpdated:false`），允许有限诊断日志
> 范围：`POST /api/auth/guest` 昵称更新路径；P4-2 冻结范围的有限例外

---

## 1. 目标

修复 `POST /api/auth/guest` 的两个确定问题：

1. 昵称更新失败被 `.catch()` 吞掉，响应仍返回 200，并把 `data.user.name` 覆盖为提交昵称，客户端误以为昵称已保存。
2. `updateUser` 只传 `new Headers({ cookie })`，丢失原始请求头上下文；失败时没有重试。

不改变 Better Auth 配置、Session 生命周期、权限判断、其他认证接口、UI、schema、migration 或依赖。

---

## 2. 实现

### 2.1 `src/app/api/auth/guest/route.ts`

- 从 `signInAnonymous` 的 `Set-Cookie` 提取新 Session Cookie，复制原始 `request.headers` 后用 `headers.set("cookie", cookieHeader)` 覆盖旧 Cookie，再调用 `auth.api.updateUser`。
- `updateUser` 失败最多重试一次（`NAME_UPDATE_ATTEMPTS = 2`）；成功不新增日志。
- 成功：200，`data.user.name = 提交昵称`，`data.nameUpdated = true`。
- 两次失败：仍返回 200（Session 有效），`data.nameUpdated = false`；`data.user.name` 通过 `auth.api.getSession` 读取数据库实际昵称，读不到时回退到 `signInAnonymous` 返回的初始昵称，**绝不回退到提交昵称**。失败分支只要 `resolvedName` 有值就覆盖 signIn payload 中的名字，不因 payload 自带字符串而跳过。
- `Set-Cookie` 仍原样透传；`withApiLogging` 与限流、同源校验、Zod 校验不变。
- 无 Session Cookie 时（`Set-Cookie` 为空）：不调用 `updateUser`，返回 `nameUpdated:false` 与实际初始名，并记录一次 `missing_session_cookie` 诊断。

### 2.2 有限诊断日志

事件：`guest_name_update_failed`，只在失败时记录。允许字段：

| 字段 | 内容 |
|---|---|
| `requestId` / `route` / `method` | 请求上下文 |
| `count` | 尝试次数（0 或 2） |
| `cookiePresent` | 是否存在新 Session Cookie（boolean） |
| `cookieName` | `Set-Cookie` 的 Cookie 名称（不含值） |
| `appHost` | `APP_URL` 的 host |
| `appVersion` | `APP_VERSION` 或 `GIT_COMMIT_SHA`；未配置时省略 |
| `reason` | `update_failed` / `missing_session_cookie` |
| `errorName` / `errorCode` / `errorDigest` / `errorMessage` | `safeError`；默认 info 级别下 `errorMessage` 由 logger 丢弃 |

禁止并已验证不记录：Cookie 值/长度、原始请求头、IP、邮箱、提交昵称、Session token。

### 2.3 `src/lib/logger.ts`

- `LogFields` 新增 `cookieName?: string`、`cookiePresent?: boolean`、`appHost?: string`、`appVersion?: string`。
- 新增 `BOOLEAN_FIELDS`，允许 `cookiePresent` 进入 JSON；字符串字段加入允许列表。
- 现有字段过滤、denylist、值级脱敏行为不变。

### 2.4 验收补丁（2026-11-27）

验收发现失败分支的响应名仍来自 signIn payload：

```ts
// before
if (nameUpdated) {
  responseUser.name = body.name;
} else if (typeof responseUser.name !== "string" && resolvedName) {
  responseUser.name = resolvedName;
}
```

`responseUser.name` 来自 signIn payload 且通常是字符串，导致 `getSession` 解析出的实际 DB 名被跳过。修正为：

```ts
// after
if (nameUpdated) {
  responseUser.name = body.name;
} else if (resolvedName) {
  responseUser.name = resolvedName;
}
```

`resolvedName` 未定义时仍保留 signIn 初始名；成功分支、Set-Cookie、状态码均未变。

### 2.5 行为矩阵

| 场景 | HTTP | `nameUpdated` | `data.user.name` | 新增日志 |
|---|---|---|---|---|
| 更新成功 | 200 | `true` | 提交昵称 | 无 |
| 第一次失败、重试成功 | 200 | `true` | 提交昵称 | 无 |
| 两次失败 | 200 | `false` | DB 实际名（或 signIn 初始名） | `guest_name_update_failed` |
| `Set-Cookie` 缺失 | 200 | `false` | signIn 返回初始名 | `guest_name_update_failed`（`count:0`） |
| 已有有效匿名 Session | 400 | n/a | n/a | Better Auth 原有拒绝，未改 |

---

## 3. 调用方兼容

grep `api/auth/guest` 共 19 处（scripts/tests）。调用方只依赖：

- HTTP 200 / Set-Cookie（多数 acceptance/SSE 脚本）；
- `response.ok`（`EnterForm`）；
- `/api/auth/get-session` 或 `/api/auth/me` 读取用户（`p1-acceptance.mjs`）。

没有调用方依赖响应中不存在 `nameUpdated`，也没有调用方依赖失败时被覆盖的昵称。新增字段向后兼容；`EnterForm` 与页面未改。

---

## 4. 测试

### 新增 `tests/integration/guest-name-update.test.ts`（8 项）

1. 成功：`nameUpdated:true`、响应/DB/`/me` 三处昵称一致。
2. 两次失败：200、调用 2 次、`nameUpdated:false`、响应与 DB 实际名一致、`/me` 一致、日志字段与脱敏断言。
3. 两次失败且 `getSession` 返回与 signIn payload 不同的实际名：响应 `data.user.name` 必须为 `db-actual-name`，不等于提交昵称，也不等于 signIn 初始名；Set-Cookie 与 signIn 响应完全一致。
4. 第一次失败后重试成功：200、调用 2 次、`nameUpdated:true`、无失败日志。
5. 已有有效匿名 Session：再次 guest 返回 400，用户数不变（Better Auth 原有行为）。
6. 携带失效 Cookie：成功创建新游客并更新昵称。
7. `Set-Cookie` 缺失：`nameUpdated:false`、`count:0`、`cookiePresent:false`、`missing_session_cookie`。
8. 两个并发 guest：互不影响，各自昵称正确。

测试使用唯一 `x-forwarded-for` + `TRUST_PROXY=true` 隔离限流桶；未放宽任何现有断言。

### 调整

- `tests/integration/p4-3-p0-request-id.test.ts`：由“单次失败”改为“连续两次失败”，断言 `nameUpdated:false`、调用 2 次、`count/cookiePresent/cookieName/appHost/reason` 与昵称脱敏。
- `tests/unit/logger.test.ts`：新增诊断字段/boolean 通过测试，以及原始 `cookie`/`setCookie`/`cookieValue` 仍被过滤的测试。

### 结果

- 定向：`guest-name-update` 8/8；相关三文件 17/17（补丁前）。
- 全量：`npm.cmd run verify` 通过，**51 个测试文件 / 273 项**，lint、typecheck、build 全部通过，`standalone_prepared`。
- 基线对比：本轮新增 1 个测试文件、10 项测试（8 + 2），与 273 项一致。

---

## 5. 风险与未验证

- **未在真实失败环境复现/验证**：T-037 的 `Unauthorized` 具体环境触发因子仍未钉死；本轮是防御性修复（原始请求头 + 重试）与 200 语义修正。
- `getSession` 也失败时回退到 `signInAnonymous` 返回的初始名；极端并发/账号升级下该值可能不是最新 DB 名，但不会把提交昵称伪装成已生效。
- `appVersion` 依赖部署注入 `APP_VERSION` 或 `GIT_COMMIT_SHA`；当前未配置，日志中省略该字段。
- 已有有效匿名 Session 再次 `POST /api/auth/guest` 仍返回 400（Better Auth anonymous 插件行为），本轮未改；客户端应先 `/me` 判断，或由 T-039 处理提示。
- 未做生产浏览器复测、未部署、未连 VPS。
- P4-2 冻结范围：本次为已批准的有限例外，已跑全量回归；最终重新验收状态由总设计师确认。

---

## 6. 边界

- 未 commit/push、未部署、未连 VPS、未执行生产 migration。
- 未改 `src/games/**`、`src/app/**` 页面 UI、`prisma/schema.prisma`、migration、依赖、`EnterForm`、`BOARD.md`。
- 未读取/回显 `.env`、密钥、生产 Cookie 或真实用户数据。
- 测试锁使用后已删除；未覆盖他人锁。
