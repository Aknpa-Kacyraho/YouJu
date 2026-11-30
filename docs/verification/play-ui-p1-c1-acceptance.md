# 游局 UI P1-C1 认证与管理无障碍验收

> 日期：2026-11-27
> 结论：**C1 通过；C2/C3/C4 未做。**
> 边界：仅认证 + 管理；未改 API/认证/权限/业务；未改 globals.css 危险色、首页、根级错误页；未部署、未 commit；play 仍 404。

## 1. 修改文件

- `src/components/auth/EnterForm.tsx`
- `src/components/auth/RegisterForm.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- 对应 enter/register/admin 页面无需改动

## 2. 无障碍改动

- **label**：三个组件所有文本输入均为包裹式 `<label>`；未用 placeholder 代替 label。
- **错误**：所有错误横幅 `role="alert"` + `aria-atomic="true"`，仅在错误非空时渲染。
- **动态提示**：
  - EnterForm 模式切换外层 `role="group" aria-label="登录方式"`，两个按钮 `aria-pressed`。
  - Admin 复制成功：按钮“已复制” + 单一 `role="status" aria-live="polite" aria-atomic` sr-only 播报；复制失败走 alert，无第二个 live region。
- **触控**：EnterForm 模式切换 `min-h-10` → `min-h-11`（44px）；Register/Admin 审计后关键控件均 ≥44px。
- **焦点**：移除三个组件输入框的 `outline-none`（9 处），让全局 `:focus-visible` 2px + 3px offset 生效；保留 `focus:border-brand` 作为附加反馈。

## 3. 测试

`npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

未新增自动测试：项目无 React 测试库，不为 ARIA 属性写脆弱快照；浏览器实测由总设计师完成。

## 4. 浏览器验收（375px）

- 模式按钮：44px；`aria-pressed` 随模式切换正确。
- 键盘 Tab：模式按钮、输入、提交、链接均可聚焦；焦点环 2px + 3px offset。
  - 输入框焦点环为品牌金 `rgb(201,164,106)`。
  - 非激活模式按钮焦点环为当前文字色（`rgb(139,154,171)`），仍为 2px/3px 清晰可见；颜色统一留给 C4。
- 错误提示：模拟登录 401，页面仅 1 个 `[role=alert]`，文本正确，`aria-atomic=true`。
- 375px 无横向溢出。

## 5. 对比度

- `danger` 文字在 `danger/10` 覆盖 `surface` 上 **4.45:1**，本轮不修 token，留给 C4。
- 同前景在 `danger/10` 覆盖 `canvas` 上 4.90:1；`surface` 上 4.94:1；`canvas` 上 5.36:1。

## 6. 未验证 / 已知边界

- Admin 页面需要管理员 TOTP，未做真实浏览器键盘/播报验收；代码审查通过。
- 屏幕阅读器实际播报未用真实 SR 测试；只验证了角色/属性与单条 alert。
- 非激活模式按钮焦点环颜色与品牌金不一致，C4 统一。
- 未做 C2 房间、C3 游戏、C4 对比度/焦点收尾；未做 E 排版。

## 7. 结论

C1 通过。C2（房间）待批准。
