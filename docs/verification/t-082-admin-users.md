# T-082 管理员用户管理

- 日期：2026-11-28
- 类型：平台 API + 本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。新增管理员用户列表 API、`/admin/users` 页面、管理台入口；搜索、筛选、角色调整、封禁/恢复、撤销会话全部可用；当前账号不可自操作。
- 关联：T-080 管理台/邀请码；PROJECT_PLAN 管理后台最小集

## 1. 平台层

### 新增 `GET /api/admin/users`

- `requireAdmin`：必须 ADMIN + ACTIVE + TOTP 已验证。
- 限流：每管理员 60 次/分钟。
- Query：`limit`（1–100，默认 50）、`cursor`、`q`（昵称/邮箱包含）、`role`、`status`。
- 复合 cursor（`createdAt + id`）按 `createdAt DESC, id DESC`，相同时间分页不重复、不遗漏。
- 仅返回：`id / email / name / role / status / isAnonymous / twoFactorEnabled / createdAt / sessionCount`。
- 不返回密码、Session token、Account 关联、游戏状态或审计内容。

文件：

- `src/platform/auth/admin-users.ts`
- `src/app/api/admin/users/route.ts`
- `src/platform/auth/schemas.ts`（`adminUserListQuerySchema`）

## 2. 页面

- `/admin/users`：守卫与邀请码页一致；未登录跳 `/enter`，非 ADMIN 404，未验证 TOTP 只显示提示。
- 搜索昵称/邮箱；角色筛选（全部/玩家/管理员）；状态筛选（全部/正常/已封禁）。
- 用户卡片：昵称、邮箱、角色/状态/游客/2FA/会话数、注册时间。
- 操作（均需确认）：
  - 设为管理员 / 降为玩家
  - 封禁 / 恢复
  - 撤销全部会话
- 当前账号只显示“当前账号”，不渲染任何操作按钮；角色/状态/会话操作仍走安全页。
- 管理台 `/admin` 新增“用户”卡片；邀请码页增加用户入口。

文件：

- `src/app/admin/users/page.tsx`
- `src/components/admin/AdminUsersPanel.tsx`
- `src/app/admin/page.tsx`、`src/app/admin/invites/page.tsx`（导航）

## 3. 自动化测试

新增 `tests/integration/admin-users-list.test.ts`（3 项）：

1. 未登录 401；普通玩家 403；未验证 TOTP 的 ADMIN 403。
2. 列表安全字段精确断言；search 邮箱/昵称；role/status 筛选；不出现 token/password。
3. 5 个相同 `createdAt` 用户 + 管理员本人，limit=2 逐页读取：6 条无重复、无遗漏；非法 cursor 400。

## 4. 浏览器验收（375×812）

| 步骤 | 结果 |
|---|---|
| 管理员绑定 TOTP → `/admin` → 用户 | 3 张用户卡 |
| 当前账号卡 | 有“当前账号”，操作按钮 0 个 |
| 搜索“玩家甲” | 1 条 |
| 重置 | 3 条 |
| 状态筛选“已封禁” | 1 条（E2E 玩家乙） |
| 设为管理员 → 降为玩家 | 按钮与徽章正确切换 |
| 撤销会话 | 会话数变 0 |
| 封禁 → 恢复 | 状态徽章与按钮正确切换 |
| 375px 度量 | `scrollWidth 360 / innerWidth 375`；无 <44px 按钮 |

截图：`docs/verification/t-082-admin-users-375.png`

## 5. 验证与边界

- 聚焦测试：`admin-users-list.test.ts` **3/3**。
- 全量：`npm.cmd run verify` **退出码 0，59 文件 / 325 项**（含 T-083）。
- 独立 `data/e2e-users.db`；结束后删除数据库、seed 脚本与 dev 进程。
- 未改生产/Caddy/DNS/迁移；未 commit/push；`play` 仍 404。

## 6. 残留

- 管理员列表尚无“创建时间范围/最后登录”筛选；当前足够日常运营。
- 封禁会删除 Session 并断开 SSE，但不会移除房间成员或结束对局；这是既有平台语义，未在本次改动。
- 长期游戏管理页面仍未实现（API 已存在）。
