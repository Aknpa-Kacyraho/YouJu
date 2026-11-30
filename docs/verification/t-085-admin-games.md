# T-085 长期游戏管理 UI（第一阶段）

- 日期：2026-11-28
- 类型：管理 UI + 本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。新增长期游戏列表/详情，支持暂停、恢复、锁定与结算预览；**未实现、未暴露结算与回滚**。
- 关联：T-080/T-082/T-084 管理台；P3 长期游戏 API

## 1. 范围与安全边界

本阶段只做可逆/只读操作：

| 操作 | 是否提供 | 说明 |
|---|---|---|
| 列表 / 详情 | 是 | 只读 |
| 暂停 | 是 | OPEN 或 LOCKED 可暂停 |
| 恢复 | 是 | PAUSED 恢复原状态 |
| 锁定 | 是 | 仅 OPEN；锁定后玩家不能提交 |
| 结算预览 | 是 | 仅 LOCKED；只写 previewHash 与审计，不改变游戏结果 |
| 执行结算 | **否** | 不出现在 UI，不提供按钮/请求 |
| 回滚 | **否** | 同上 |

页面明确提示：结算、回滚等不可逆操作需单独授权与流程。

## 2. 页面

### `/admin/games`

- 守卫：ADMIN + TOTP。
- 列表：游戏名、gameType、状态、参与人数、当前日与日状态、创建时间。
- `/admin/games/{gameId}` 详情入口。
- cursor 分页；空态说明本页不提供创建表单。

### `/admin/games/{gameId}`

- 游戏信息：名称、类型、状态、人数、创建时间、提交进度。
- 当前 GameDay：天数、状态、开放/截止时间、暂停来源。
- 操作按钮按状态出现：
  - OPEN：暂停、锁定
  - LOCKED：暂停、生成结算预览
  - PAUSED：恢复
  - SETTLING/SETTLED：无操作
- 锁定/暂停有确认框。
- 预览结果：天数、提交人数、revision、previewHash、预览数据折叠。
- 页面底部注明不提供执行结算。

文件：

- `src/app/admin/games/page.tsx`
- `src/app/admin/games/[gameId]/page.tsx`
- `src/components/admin/AdminGamesPanel.tsx`
- `src/components/admin/AdminGameDetailPanel.tsx`

## 3. 名称补全

管理列表/详情此前只显示内部 `gameType`。新增 `persistentGameName()`：

- 已注册的长期游戏取 `meta.name`；
- 旧数据或未注册类型回退到 `gameType`。

`listAdminGames` 与 `getAdminGameView` 增加 `gameName` 字段，管理端显示中文名。测试补充断言。

## 4. 浏览器验收（375×812）

使用独立 e2e 库 + `ENABLE_PERSISTENT_FIXTURE=true` 创建 4 人 `persistent-fixture`：

| 步骤 | 结果 |
|---|---|
| 管理员绑定 TOTP → 管理台 → 长期游戏 | 列表 1 条，显示中文名 |
| 进入详情 | 第 1 天，状态“提交中” |
| 按钮检查 | 无“执行结算”、无“回滚” |
| 暂停 | 状态变“已暂停”，出现“恢复” |
| 恢复 | 回到“提交中” |
| 锁定 | 状态“已锁定”，出现“生成结算预览” |
| 预览 | 返回 previewHash/提交 0/4/revision 0；无执行结算按钮 |
| 审计日志 | 暂停、恢复、锁定、预览四类记录均出现 |
| 375px | 无横向溢出；无 <44px 按钮 |

截图：`docs/verification/t-085-admin-games-375.png`

## 5. 验证

- 聚焦：`persistent-create.test.ts` + `persistent-day.test.ts` **9/9**（含 gameName 断言）。
- 全量：`npm.cmd run verify` **退出码 0，60 文件 / 327 项**。
- 未新增迁移、未改 API 契约（仅追加 `gameName` 字段）。
- 独立 `data/e2e-games.db`；结束后删除数据库、seed/reset 脚本与 dev 进程。
- 未改生产/Caddy/DNS；未 commit/push；`play` 仍 404。

## 6. 残留 / 下一步

- 结算与回滚仍需单独设计：权限二次确认、previewHash/settleAttemptId、状态机、审计、不可逆影响说明、失败恢复。本任务未触碰。
- 暂无“创建长期游戏”表单；现有创建 API 仅管理员可调用。
- 列表无按状态/游戏类型筛选；当前数据量小。
- 预览数据直接展示 JSON，后续可做可读报表。
