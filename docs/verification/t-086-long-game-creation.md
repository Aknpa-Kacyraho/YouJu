# T-086 长期游戏创建流程

- 日期：2026-11-28
- 类型：服务端幂等修复 + 管理 UI + 本地浏览器验收（独立 e2e 数据库）
- 结论：**通过**。创建 API 补齐 requestId 幂等；新增 `/admin/games/new`，支持类型、参与者、周期与配置；创建成功进入详情；审计只写一次。**未实现结算、回滚、批量创建或自动开始。**
- 关联：T-085 长期游戏管理；P3 创建 API

## 1. 停止条件检查结果

检查发现创建 API **没有幂等保证**：同一表单重复提交会创建多个 Game。按停止条件先修服务端，再建表单。

| 检查项 | 结果 | 处理 |
|---|---|---|
| 创建幂等 | 缺失 | 新增 `requestId`（UUID）+ 输入指纹 |
| 配置校验 | 已有 `definition.configSchema` | 补非法配置/非法类型测试 |
| 审计 | 已有 `PERSISTENT_GAME_CREATED` | 验证重放不重复审计 |

## 2. 服务端幂等

- `CreatePersistentGameInput` / `createPersistentGameSchema` 新增可选 `requestId`（UUID）。
- `requestId` 直接作为 `Game.id`，由主键保证唯一。
- 创建时把 `request: { id, hash }` 写入 `Game.config`：
  - hash = 管理员输入（gameType、参与者 userId/seat、游戏配置、cycle 覆盖）的 SHA-256；
  - 不包含 `now`/解析后的 opensAt，避免重试时间不同导致误判。
- 重放规则：
  - 同 requestId + 同管理员 + 同类型 + 同 hash → 返回原 Game，不重复创建/审计；
  - 同 requestId 但参与者、配置、管理员任一不同 → 409 `IDEMPOTENCY_CONFLICT`；
  - 并发 P2002 → 回查并返回已有 Game。
- 审计 detail 增加 `requestId`；重放不写新审计。
- 无新迁移：复用 Game 主键与既有 config JSON。

文件：

- `src/platform/persistent/create-game.ts`
- `src/platform/persistent/schemas.ts`
- `src/app/api/admin/games/route.ts`

## 3. 类型与配置接口

新增 `GET /api/admin/games/types`：

- ADMIN + TOTP + 限流。
- 从 `persistentGameDefinitions` 返回：id、名称、描述、人数、是否 internal、周期默认值、`configSchema` 的 JSON Schema（Zod `toJSONSchema`）。
- 不返回内部状态、奖励表或结算逻辑。

文件：`src/app/api/admin/games/types/route.ts`

## 4. 创建页面 `/admin/games/new`

- 守卫：未登录跳 `/enter`；非 ADMIN 404；未验证 TOTP 只显示提示。
- 游戏类型：只列服务端注册的长期游戏；显示人数范围与“内部测试类型”标记。
- 参与者：
  - 复用 `/api/admin/users` 搜索；
  - 仅显示已注册、ACTIVE 账号；
  - 按添加顺序分配座位，受 min/max 限制；
  - 可移除。
- 周期：总天数、每日提交时长（分钟）、时区。
- 游戏配置：
  - 从 JSON Schema 渲染 integer/number/boolean/string/enum；
  - 不支持的结构回退为 JSON 文本域；
  - 最终由服务端 schema 再校验。
- 提交：
  - 前端生成 `requestId`；表单编辑会更换新键；
  - 响应丢失后保持原表单重试可安全复用；
  - 成功后跳转 `/admin/games/{gameId}`；
  - 失败显示服务端原因与配置 issue，不伪造成功。
- `/admin/games` 增加“创建长期游戏”入口。

文件：

- `src/app/admin/games/new/page.tsx`
- `src/components/admin/AdminGameCreatePanel.tsx`
- `src/app/admin/games/page.tsx`（入口）

## 5. 自动化测试

新增 `tests/integration/persistent-create-idempotency.test.ts`（4 项）：

1. 同 requestId 重放：同 gameId、1 个 Game、1 条审计；config 带 request hash。
2. 不同参与者/配置/管理员复用 requestId → 409；仍 1 个 Game。
3. 并发同 requestId → 同 gameId、1 个 Game。
4. 不传 requestId 保持旧行为：两次创建两个 Game。

`persistent-create.test.ts` 扩展：

- 非法 gameType → 404；非法 config → 400。
- 路由级：同 requestId 两次 POST → 同 gameId、1 个 Game、1 条审计。
- 未验证 TOTP 管理员/游客 POST → 403。
- 原有非法参与者/座位/周期/匿名用户测试保留。

## 6. 浏览器验收（375×812）

| 步骤 | 结果 |
|---|---|
| 未登录访问 `/admin/games/new` | 重定向 `/enter` |
| 管理员绑定 TOTP 后打开创建页 | 显示类型、参与者、周期、配置 |
| 选择 4 名参与者 | “已选 4 / 4～6” |
| 配置 totalDays=2、60 分钟 | 表单有效 |
| 首次提交：服务端 200 后中断响应 | 页面显示网络异常，不显示成功 |
| 同表单再次提交 | 进入同一详情页；列表仍只有 1 局 |
| 审计 | “创建长期游戏”记录出现 |
| 详情页 | 无执行结算/回滚按钮 |
| 375px | 无横向溢出；无 <44px 按钮 |

截图：

- `docs/verification/t-086-create-form-375.png`
- `docs/verification/t-086-created-detail-375.png`

## 7. 验证与边界

- 聚焦：`persistent-create-idempotency` 4/4；`persistent-create` 5/5。
- 全量：`npm.cmd run verify` **退出码 0，61 文件 / 332 项**。
- 未新增迁移；未改生产/Caddy/DNS；未 commit/push；`play` 仍 404。
- 独立 `data/e2e-create.db`；结束后删除数据库、seed/reset 脚本与 dev 进程。

## 8. 当前限制

- 服务端目前只注册了 internal `persistent-fixture`；`ENABLE_PERSISTENT_FIXTURE=false` 的生产环境类型列表为空，页面会显示“没有可创建的长期游戏”。这是正确行为，等真实长期游戏定义接入后自动出现。
- 暂无批量创建、草稿、模板、自动开局；均不在本任务范围。
- 结算/回滚仍只走单独审查流程，创建页与详情页都不暴露。
