# T-039 游客昵称未保存 UI 提示

> 日期：2026-11-27
> 状态：实现完成，等待总设计师最终验收（T-038 整体）
> 范围：仅游客创建成功后的昵称保存提示 UI
> 边界：未改 API/认证/Session/权限/限流；未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404

## 1. 修改文件

- `src/components/auth/EnterForm.tsx`
  - 游客创建成功时读取现有 `{ data: { user, nameUpdated } }` 响应。
  - `nameUpdated === false`：跳转 `/rooms?notice=guest-name-unsaved`，不显示“成功进入”的正常跳转路径。
  - `nameUpdated === true` 或字段缺失：保持原有 `routeAfterSignIn()` 行为，不显示提示。
  - 登录 / 2FA 分支未改；不改变 Session、Cookie 或注册逻辑。
- `src/app/rooms/page.tsx`
  - 接收 Next 16 的 `searchParams: Promise<...>`。
  - 仅当 `notice === "guest-name-unsaved"` 时显示提示横幅；其他值不显示。
  - 提示文案：
    “游客已创建，但昵称未保存；当前使用临时昵称，不影响进入房间。”
  - 提供“知道了”链接回 `/rooms` 清除 query；不阻止继续使用房间。
  - 使用现有 `brand`/`surface`/`line` token；`role="status"`；`flex-wrap` + `break-words` 适配 375px。
- `docs/verification/t-039-guest-name-ui.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

## 2. 条件与流程

| 场景 | 行为 |
|---|---|
| 游客创建成功，`nameUpdated: false` | `router.push("/rooms?notice=guest-name-unsaved")` + `router.refresh()`；房间入口显示提示 |
| 游客创建成功，`nameUpdated: true` | 维持现有 `routeAfterSignIn()`；不显示提示 |
| 游客创建成功，响应缺少 `nameUpdated` | 维持现有行为；不显示提示 |
| 登录邮箱/密码 | 不读取游客响应字段；原逻辑不变 |
| 2FA 验证 | 原逻辑不变 |
| `/rooms?notice=其他值` | 不显示提示 |
| 点击“知道了” | 回到 `/rooms`，清除 query |

- 提示只影响 `rooms` 入口展示；不改变游客 Session 有效性、不阻止创建/加入房间。
- 未改 API 响应、认证、Session、权限或限流；`EnterForm` 只消费 T-038 已提供的字段。

## 3. 375px / 视觉

- 横幅使用 `flex flex-wrap items-start justify-between gap-3`；正文 `min-w-0 max-w-2xl break-words`；链接 `shrink-0`。
- 使用 `rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-sm text-brand`，与游局现有提示风格一致。
- 不新增全站排版、字号、触控、aria-live 或对比度调整（C 批次范围）。

## 4. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**（T-038 后端测试已并入全量）；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 未新增自动测试：本次是客户端表单分支 + 服务端 query 展示，没有 React 测试库；不为该提示写脆弱 UI 快照。实际 mock/真实失败路径由总设计师浏览器验收。

## 5. 已知边界 / 未验证

- `?notice=guest-name-unsaved` 可被手动构造；横幅只是提示，不影响鉴权或行为。
- 提示在 URL 中保留到点击“知道了”或再次导航；不是服务端一次性消费 token，属于轻量 UX 提示。
- 若游客创建成功后直接离开 `/rooms`，提示不会在其他页面显示；符合“房间入口可见”的范围。
- 未做浏览器实机 375px、mock `nameUpdated:false` 或真实失败路径验收。
- 未改 D（首页文案）、C（全站 a11y/触控/排版）、E（排版）；未改 API/认证/Session。
- 未 commit/push；未部署；play 仍 404。
