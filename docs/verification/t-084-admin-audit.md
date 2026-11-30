# T-084 管理员审计日志

- 日期：2026-11-28
- 类型：平台 API + 本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。新增只读审计日志 API 与 `/admin/audit` 页面；管理台可查看邀请码、用户、长期游戏与结算操作；筛选、详情、分页正常。
- 关联：T-080/T-082 管理台；既有 `writeAdminAudit` 写入点

## 1. 背景

平台已在高风险操作中写入 `AdminAuditLog`，但此前没有任何读取入口。管理员无法确认邀请码、用户状态、角色、长期游戏与结算操作的历史，属于运维/审计缺口。

## 2. 平台层

### 新增 `GET /api/admin/audit`

- `requireAdmin`：ADMIN + ACTIVE + TOTP 已验证。
- 限流：每管理员 60 次/分钟。
- Query：`limit`（1–100，默认 50）、`cursor`、`action`（`A-Z_`）。
- 复合 cursor（`createdAt + id`），按 `createdAt DESC, id DESC`，相同时间不重复/遗漏。
- 返回：`id / action / targetType / targetId / detail / createdAt / actor{id,name,email}`。
- 只读；不提供删除或修改。

文件：

- `src/platform/audit/list.ts`
- `src/platform/audit/schemas.ts`
- `src/app/api/admin/audit/route.ts`

## 3. 页面

`/admin/audit`：

- 守卫与其它管理页一致；未验证 TOTP 只显示提示。
- 操作类型筛选：全部 / 创建邀请码 / 撤销邀请码 / 修改用户角色 / 修改用户状态 / 撤销用户会话 / 聊天删除 / 长期游戏 / 暂停/恢复/锁定/预览/结算/回滚 / TOTP / 游客绑定。
- 每条记录：中文动作名、时间、操作者（昵称 + 邮箱）、目标类型与 ID。
- `详情` 折叠展示原始 JSON（如 `maxUses`、角色变更 from/to）。
- `加载更多` cursor 分页。
- 管理台新增“审计日志”卡片；用户页增加审计入口。

文件：

- `src/app/admin/audit/page.tsx`
- `src/components/admin/AdminAuditPanel.tsx`
- `src/app/admin/page.tsx`、`src/app/admin/users/page.tsx`（导航）

## 4. 自动化测试

`tests/integration/admin-audit.test.ts`（2 项）：

1. 未登录 401；普通玩家 403；未验证 TOTP 的 ADMIN 403。
2. 5 条相同 `createdAt` 审计 + 1 条不同动作：
   - `limit=2` 逐页读取 6 条，无重复/遗漏；
   - 字段精确断言，含 actor 邮箱；不出现 token；
   - `action=INVITE_CREATED` 只返回 1 条；
   - 非法 cursor 400；非法 action 格式 400。

## 5. 浏览器验收（375×812）

| 步骤 | 结果 |
|---|---|
| 管理员绑定 TOTP → 创建邀请码 | 产生 `INVITE_CREATED` 审计 |
| `/admin` → 审计日志 | 2 条：创建邀请码、启用 TOTP |
| 动作名/操作者/目标 | 中文“创建邀请码”、管理员邮箱、`InviteCode` 正确 |
| 展开详情 | 含 `maxUses` |
| 筛选 `USER_STATUS_CHANGED` | 空态“没有匹配的审计记录。” |
| 重置 | 恢复列表 |
| 375px | `scrollWidth 360 / innerWidth 375`；无 <44px 按钮 |

截图：`docs/verification/t-084-admin-audit-375.png`

## 6. 验证与边界

- 聚焦测试：`admin-audit.test.ts` **2/2**。
- 全量：`npm.cmd run verify` **退出码 0，60 文件 / 327 项**。
- 独立 `data/e2e-audit.db`；结束后删除数据库、seed 脚本与 dev 进程。
- 无迁移、无生产变更、无 commit/push；`play` 仍 404。

## 7. 残留

- 审计日志暂无按操作者/目标/时间范围筛选；当前按动作筛选已足够最小运维。
- 详情 JSON 可能包含内部 ID；仅 ADMIN + TOTP 可见。
- 审计写入仍依赖各业务事务；没有独立的“审计失败”告警。
