# 游局 UI P1-C3：游戏无障碍修复

> 日期：2026-11-27
> 状态：实现完成，等待 C3 验收；未进入 C4/E
> 范围：仅 `demo-quick` 对局 UI 的 alert 去重、可访问名称、触控与焦点
> 边界：未改游戏规则/API/SSE/数据库/权限/动作提交或重放逻辑、`globals.css`/`--color-danger`、首页、根级错误页、认证/房间/管理组件；未新增依赖；未部署/commit；play 仍 404

## 1. 修改文件

- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
  - 页面级 `error` 横幅：`role="alert"` + `aria-atomic="true"`，并改为 `error && !actionUncertain` 时渲染。
  - `actionUncertain` 横幅：`role="alert"` + `aria-atomic="true"`。
  - 「刷新确认」按钮 `min-h-10` → `min-h-11`。
  - 顶部「← 返回房间」链接改为 `inline-flex min-h-11 items-center`。
  - 未新增 `outline-none`；未改手牌 `aria-label`。
- `docs/verification/play-ui-p1-c3-implementation.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

`src/app/games/[gameId]/page.tsx` 无需改动。

## 2. live region 去重方案

- 出牌 catch 仍保持原有逻辑：设置 `actionUncertain=true` 和 `error="出牌结果未知…"`。
- 渲染层在 `actionUncertain` 为 true 时只显示 `actionUncertain` 横幅（带 `role="alert"`），**隐藏普通 `error` 横幅**，因此同一句“出牌结果未知…”只播报一次。
- `actionUncertain` 为 false 时，`error` 横幅才渲染，继续承载 HTTP/网络/刷新失败等其他错误。
- 手动“刷新确认”成功清除 `actionUncertain` 与 `error` 后，两个横幅都消失；不会重复播报。
- 未给每秒变化的“等待 X 出牌”/连接状态 pill 加 live region；A 批次的离线/连接问题 `role="status"` 保持原样。

## 3. 可访问名称

- 手牌按钮保留 `aria-label={\`打出 ${card} 点\`}`，未重复加覆盖文字。
- 刷新、刷新确认、返回房间入口、返回房间均为可见文字链接/按钮，无需重复 `aria-label`。
- 顶部「← 返回房间」补足触控高度，但不改变可见文字。

## 4. 触控 ≥44px

- 「刷新确认」40px → 44px（`min-h-11`）。
- 「← 返回房间」由纯文字小链接改为 `inline-flex min-h-11 items-center`，高度 ≥44px。
- 审计：
  - 手牌按钮 `min-h-24`（96px），保持不变；
  - 「刷新」`min-h-11`（44px），保持不变；
  - 「返回房间入口」已有 `min-h-11`/`leading-[44px]`，保持不变；
  - 文件中已无 `min-h-10`。
- 未做全站触控扫尾（C4/E 范围）。

## 5. 焦点

- 未新增 `outline-none`；按钮/链接继续使用全局 `:focus-visible` 2px outline + 3px offset。
- 返回房间链接改为 `inline-flex` 后可获得完整 44px 焦点区域；未改变鼠标点击行为。
- 手牌禁止态仍由 `disabled` 控制，不改焦点/点击业务。

## 6. 对比度记录（C4 再处理）

- 页面级 error / actionUncertain 横幅使用 `danger` 文字 + `danger/10` 覆盖 `canvas`，约 **4.90:1**（14px 普通文字），达到 4.5:1。
- C1 认证/管理卡片内的 4.45:1 仍存在，留 C4；本轮未改 `--color-danger`。

## 7. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 静态检查：
  - 文件中无 `min-h-10` / `outline-none`；
  - `role="alert"` 与 `aria-atomic` 存在于 error / actionUncertain；
  - 手牌 `aria-label` 保留；
  - 连接/离线 `role="status"` 未改。
- 未新增自动测试：本轮是 JSX 语义/样式属性改动，无规则/状态逻辑；不写脆弱 ARIA 快照。未启动本地 4 人房间冒烟；总设计师做真实开局/出牌/错误/结果未知的浏览器验收。

## 8. 已知边界 / 未验证

- 未做真实 4 人房间冒烟、键盘 Tab/焦点环实测或屏幕阅读器实测。
- `actionUncertain` 时普通 `error` 被隐藏属于刻意的播报去重；如果未来 catch 同时设置不同类型的错误，需要重新评估。
- 未改游戏规则、动作提交/重放、API、SSE、数据库、权限或业务文案。
- 未做 C4（全局对比度/焦点收尾）、E 排版；未改 `globals.css`/`--color-danger`、首页、根级 `error.tsx`/`not-found.tsx`、认证/房间/管理组件；未新增依赖；未部署/commit；play 仍 404。
