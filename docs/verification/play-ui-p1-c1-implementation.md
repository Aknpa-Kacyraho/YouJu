# 游局 UI P1-C1：认证 + 管理无障碍修复

> 日期：2026-11-27
> 状态：实现完成，等待 C1 验收；未进入 C2/C3/C4/E
> 范围：认证表单与管理员安全面板的 label、错误播报、动态提示、触控与焦点
> 边界：未改 API/认证/权限/业务、`globals.css`/`--color-danger`、首页、根级错误页；未新增依赖；未部署/commit；play 仍 404

## 1. 修改文件

- `src/components/auth/EnterForm.tsx`
- `src/components/auth/RegisterForm.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- `docs/verification/play-ui-p1-c1-implementation.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

对应页面 `src/app/enter/page.tsx`、`src/app/register/page.tsx`、`src/app/admin/security/page.tsx` 无需改动。

## 2. label

- 三个组件中的所有文本输入均继续使用包裹式 `<label>`：
  - EnterForm：昵称、邮箱、密码、2FA 验证码。
  - RegisterForm：昵称、邮箱、密码、邀请码。
  - AdminSecurityPanel：当前密码、6 位验证码。
- 没有把 placeholder 当作可访问 label；placeholder 仅作为辅助示例保留。
- 没有新增 `htmlFor`/`id` 的必要：现有包裹 label 已提供可访问名称，避免重复/冲突。

## 3. 错误提示 / 动态提示

- 错误横幅统一使用 `role="alert"` + `aria-atomic="true"`：
  - EnterForm 一处；
  - RegisterForm 一处；
  - AdminSecurityPanel 首次绑定与验证码两处。
- 错误元素只在 `error` 非空时渲染；同一错误在输入/重渲染时 DOM 文本不变，不会因每次输入重复播报。
- pending 文案（“处理中…/注册中…/验证中…”）没有加 live region，避免持续变化时反复播报。
- EnterForm 模式切换：
  - 按钮增加 `aria-pressed`；
  - 外层增加 `role="group"` + `aria-label="登录方式"`。
- AdminSecurityPanel 复制状态：
  - 保留按钮文字“已复制”作为视觉反馈；
  - 在“完成绑定”视图增加一个 `role="status"` + `aria-live="polite"` + `aria-atomic="true"` 的 `sr-only` 状态，播报“密钥已复制”/“恢复码已复制”；
  - 只有这一处 live region，避免与按钮文字/错误 alert 重复播报。
- 复制失败仍走 `error` 的 `role="alert"`，不新增第二个 live region。

## 4. 触控目标

- EnterForm 模式切换按钮 `min-h-10`（40px）→ `min-h-11`（44px）。
- 审计结果：
  - RegisterForm 所有输入/主按钮已是 `min-h-11`；
  - AdminSecurityPanel 所有输入、复制按钮、主按钮已是 `min-h-11`；
  - 对应页面没有 40px 主操作控件；内联文字链接不属于本轮“关键控件”范围。
- 未做 C 批次的全站触控扫尾。

## 5. 焦点

- 移除三个组件中所有输入框的 `outline-none`（共 9 处）：
  - EnterForm 4 处；
  - RegisterForm 4 处；
  - AdminSecurityPanel 2 处。
- 保留 `focus:border-brand` 作为附加颜色反馈；现在全局 `:focus-visible` 的 2px 品牌色 outline + 3px offset 可以正常生效。
- 未改动按钮/链接的焦点样式；它们本来没有 `outline-none`，继续使用全局焦点环。
- 未使用鼠标点击时强制 outline；保持 `:focus-visible` 的键盘语义。

## 6. 对比度测量（记录现状，不在本轮修复）

按当前 token 与 `danger/10` 背景混合计算：

| 背景 | 对比度 |
|---|---|
| `danger` 文字在 `danger/10` 覆盖 `surface`（认证/管理卡片内错误横幅） | **4.45:1** |
| `danger` 文字在 `danger/10` 覆盖 `canvas` | 4.90:1 |
| `danger` 文字在 `surface` | 4.94:1 |
| `danger` 文字在 `canvas` | 5.36:1 |

- 认证表单、管理员安全面板的错误横幅位于 `bg-surface` 卡片内，当前为 14px 普通文字，4.45:1 **略低于 4.5:1**。
- 按授权本轮不改 `--color-danger` 或全站对比度 token；记录并留给 C4 统一处理。
- 本轮没有通过调低字号/加粗来规避对比度问题。

## 7. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 未新增自动测试：本次是 JSX 语义/样式属性改动，项目没有 React 测试库；不为 ARIA 属性写脆弱快照。键盘 Tab/焦点环、屏幕阅读器播报、375/1440 由总设计师浏览器复验。
- 静态检查：三个组件已无 `outline-none`/`min-h-10`；所有输入均有包裹 label；错误均有 `role="alert"`；模式按钮均有 `aria-pressed`。

## 8. 已知边界 / 未验证

- 未做真实浏览器 Tab 顺序、焦点环截图或屏幕阅读器实测；需要总设计师复验。
- 错误横幅在 surface 卡片内的 4.45:1 对比度仍未修复，留 C4。
- AdminSecurityPanel 的复制失败 visually 仍显示在验证码表单附近的共享错误区；屏幕阅读器会通过 `role="alert"` 播报，但视觉定位不是本轮重点。
- 未改认证/权限/表单提交行为；未改 `globals.css`、`--color-danger`、首页、根级 `error.tsx`/`not-found.tsx`。
- 未做 C2/C3/C4、E（排版）；未新增依赖；未部署/commit；play 仍 404。
