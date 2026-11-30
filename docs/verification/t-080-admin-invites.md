# T-080 管理台入口 + 邀请码页面

- 日期：2026-11-28
- 类型：本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。新增 `/admin` 管理台入口与 `/admin/invites` 邀请码页面；创建、复制、撤销、刷新持久化全部通过；修复创建接口返回结构不一致导致的客户端崩溃。
- 关联：P1 验收遗留“管理后台 UI 未实现”；T-078/T-079 管理员与反馈链路

## 1. 背景

平台已有完整的邀请码、用户、长期游戏管理 API，但管理后台只有 `/admin/security` 与 `/admin/feedback`。管理员无法在网页里创建注册邀请码，只能直接调用 API，属于上线前的基础功能缺口。

本次先补最小闭环：管理台入口 + 邀请码创建/列表/撤销。用户管理与长期游戏管理仍需后续页面。

## 2. 新增页面

| 路径 | 内容 |
|---|---|
| `/admin` | 管理台入口：二次验证、邀请码、玩家反馈三张卡；未完成 TOTP 时锁定需验证的入口 |
| `/admin/invites` | 邀请码创建表单、列表、复制、撤销、兑换记录；未验证 TOTP 时显示验证提示 |

页面守卫与反馈页一致：未登录跳 `/enter`；非 ADMIN 返回 404；未完成 TOTP 只显示提示，不渲染操作面板。

组件：

- `src/app/admin/page.tsx`
- `src/app/admin/invites/page.tsx`
- `src/components/admin/AdminInvitesPanel.tsx`

导航补充：`/admin/security`、`/admin/feedback` 增加“返回管理台”；安全页在已验证时增加“邀请码”入口。

## 3. 浏览器验收（375×812）

| 步骤 | 结果 |
|---|---|
| 未登录访问 `/admin/invites` | 重定向 `/enter` |
| 未绑定 TOTP 的管理员访问 | 显示“需要 TOTP 二次验证”，不渲染表单 |
| 真实页面绑定 TOTP 后打开 `/admin` | 三张卡：二次验证 / 邀请码 / 玩家反馈 |
| 进入邀请码页并创建（2 次、备注） | 200；显示 12 位邀请码与“已创建” |
| 刷新列表 | 邀请码仍在；状态“可用”；剩余 2 / 2 |
| 撤销并确认 | 状态变“已撤销”，撤销按钮消失 |
| 再次刷新 | 仍为“已撤销”，状态持久化 |
| 375px 度量 | `scrollWidth 360 / innerWidth 375`（滚动条占位，无横向溢出）；无 <44px 按钮 |

截图：`docs/verification/t-080-admin-invites-375.png`

## 4. 发现并修复的缺陷

**现象**：创建邀请码 POST 返回 200 且数据库已写入，但页面跳到全局错误页。

**原因**：`POST /api/admin/invites` 返回 `createInvite` 的原始记录，缺少 `remaining` 与 `redemptions`；客户端把新记录插入列表后读取 `redemptions.length` 崩溃。

**修复**：

- 路由创建后改为返回 `getInvite(invite.id)`，与 GET 列表使用同一摘要结构（含 `remaining`、脱敏兑换记录）。
- 客户端对 `redemptions` 增加运行时兜底。
- 新增集成测试：创建响应必须包含 12 位 code、`maxUses`、`remaining` 与空 `redemptions` 数组。

## 5. 验证

- 聚焦：`invites.test.ts` + `p4-2-4-2-admin-rate-limit.test.ts` 共 **10/10** 通过。
- 全量：`npm.cmd run verify` **退出码 0**，**57 文件 / 320 项**。
- 构建：standalone 构建与 postbuild 成功。

## 6. 边界与残留

- 只使用独立 `data/e2e-admin-invite.db`；结束后删除数据库、seed 脚本与开发进程。
- 未改生产、Caddy、DNS、数据库迁移；未 commit/push；`play` 仍 404。
- 兑换记录邮箱在服务端脱敏后返回；页面只显示脱敏值。
- 撤销使用浏览器原生确认框；后续如做统一管理台，可替换为页内确认。
- 尚未实现：用户列表/角色/封禁页面、长期游戏管理页面、聊天消息删除页面。这些 API 已存在，但需要单独任务。
