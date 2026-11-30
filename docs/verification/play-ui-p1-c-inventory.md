# 游局 UI P1-C 无障碍扫尾盘点

> 日期：2026-11-27
> 状态：**只读盘点，未改代码**；等待批准后分批实施。
> 范围：认证、房间、管理、游戏交互组件；不含个人站、首页视觉重设计、E 排版。
> 边界：play 仍 404；不部署、不连 VPS、不执行生产 migration、不 commit/push。

## 1. 盘点结论

C 不是纯视觉优化，主要影响实际操作与可访问性：

- 触控：多处关键按钮 40px（低于 44px）。
- 表单：聊天输入、开局下拉缺显式 label。
- 动态信息：错误、复制结果、连接状态缺少 `aria-live` / `role`。
- 对比度：危险色在 `danger/10` 背景上 **4.45:1**，低于正文 4.5:1。
- 焦点：输入框普遍 `outline-none focus:border-brand`；是否仍显示全局 `:focus-visible` 需逐项实测。

## 2. 文件与问题清单

### C1 认证 + 管理

| 文件 | 问题 |
|---|---|
| `src/components/auth/EnterForm.tsx` | 游客/邮箱模式切换 `min-h-10`（40px）；错误提示无 `role=alert`/`aria-live`；输入框 `outline-none focus:border-brand`，焦点依赖边框变色；2FA `autoFocus` 可能造成焦点跳跃 |
| `src/components/auth/RegisterForm.tsx` | 错误提示无 live region；输入框同样 `outline-none`；label 已有 |
| `src/components/admin/AdminSecurityPanel.tsx` | 错误提示（绑定/验证/复制）无 live region；输入框 `outline-none`；label 已有；多数按钮 44px |
| `src/app/enter/page.tsx`、`register/page.tsx` | 主要是标题/说明，无关键控件；检查链接触控 |
| `src/app/admin/security/page.tsx` | 返回房间链接是纯文本小链接，触控面积可能不足 |

### C2 房间

| 文件 | 问题 |
|---|---|
| `src/components/rooms/RoomForms.tsx` | 登出 `min-h-10`（40px）；错误提示无 live region；离线横幅已有 `role=status`；label 已有 |
| `src/components/rooms/RoomLobby.tsx` | 复制邀请码/离开/关闭/刷新页面/刷新确认均 `min-h-10`（40px）；开局 `select` `min-h-10`；聊天输入框缺 label（仅 placeholder）；开局下拉缺 label；`chatError`、普通 `error` 无 live region；复制“已复制”状态无 live；连接/离线提示已有 `role=status`（A 已加） |
| `src/app/rooms/page.tsx` | 管理员安全链接是文字链接；触控面积需复核 |
| `src/app/rooms/[code]/page.tsx` | 页面本身只渲染组件；无额外控件 |

### C3 游戏

| 文件 | 问题 |
|---|---|
| `src/games/demo-quick/ui/DemoQuickBoard.tsx` | 错误提示无 live region；`actionUncertain` 提示无 live；连接状态只是文字 span，无可感知状态；手牌按钮 96px、刷新 44px，触控本身足够；`aria-label` 已有“打出 X 点” |
| `src/app/games/[gameId]/page.tsx` | 只渲染组件，无额外控件 |

### C4 跨组件：对比度 / 焦点 / 键盘

| 范围 | 问题 |
|---|---|
| 错误横幅 | `text-danger` 在 `bg-danger/10`（surface 混合）上 **4.45:1**；普通文本未达 4.5:1 |
| 输入焦点 | `outline-none focus:border-brand` 多处；需确认是否仍能看到 2px 焦点环，而非只有 1px 边框变色 |
| 键盘路径 | 房间聊天、开局选择、复制/离开/关闭、管理 TOTP 表单需逐项 Tab 验证 |
| 屏幕阅读器 | 动态错误、复制结果、连接变化、出牌结果未知需可感知；消息列表是否播报需单独决定，避免刷屏 |

## 3. 不在 C 范围

- 个人站 `src/app/site/**`、`src/components/hub/**`：视觉冻结 v1。
- 游局首页 `src/app/page.tsx`：D 刚验收，视觉保持冻结；header/footer 40px 触控若要改，单独立项。
- 根级 `src/app/error.tsx` / `not-found.tsx`：同时影响个人站，不能单方面改；如要处理需协调。
- E 排版（15px/字重 500/serif/留白）。

## 4. 分批方案

### C1：认证 + 管理（先做）

文件：`EnterForm.tsx`、`RegisterForm.tsx`、`AdminSecurityPanel.tsx`、enter/register/admin 页面。

内容：

- 模式切换、返回/管理链接等关键触控 ≥44px。
- 错误提示加 `role="alert"` 或 `aria-live="assertive"`（按出现时机）。
- 输入焦点改为可见的 `focus-visible`（2px + offset），不只用边框变色。
- 2FA `autoFocus` 评估；如保留，确保焦点可见。
- 375px、Tab 路径、对比度。

### C2：房间（第二批）

文件：`RoomForms.tsx`、`RoomLobby.tsx`、rooms 页面。

内容：

- 复制/离开/关闭/刷新/刷新确认/开局 select 提到 ≥44px。
- 聊天输入、开局下拉补 `<label>` 或 `aria-label`。
- `chatError`、普通 `error`、复制结果、连接问题加 live region；避免重复播报。
- 保持 A 的 connectionIssue/T-027 行为。
- 375px、Tab 路径、对比度。

### C3：游戏（第三批）

文件：`DemoQuickBoard.tsx`。

内容：

- 错误、`actionUncertain`、连接状态加可感知 live region。
- 保持出牌按钮 `aria-label` 和 96px 触控。
- 375px、Tab 路径、对比度。

### C4：跨组件收尾（最后）

- 统一错误横幅对比度：目标普通文本 ≥4.5:1；优先组件级调整（如 `bg-canvas` + danger 边框，或更强 danger 文本），不轻易改全局 token。
- 输入焦点统一验证：`focus-visible` 2px + 3px offset。
- 全量键盘路径与屏幕阅读器抽查；375px。
- 不改 E 排版。

## 5. 每批验收标准

- 关键交互控件 ≥44×44px；列出改动前后的具体控件。
- 所有输入有 label/`aria-label`；模式切换有 `aria-pressed`（如适用）。
- 错误/连接/复制/出牌结果有合理 live region，不重复播报。
- 焦点态可见，不能只靠 `outline-none` + 边框变色。
- 危险色普通文本实测 ≥4.5:1；给出计算或工具结果。
- 375px 无横向溢出；Tab 全路径可操作；`prefers-reduced-motion` 不回归。
- 不改 API、权限、业务逻辑；全量 `verify`。

## 6. 实施顺序与并行

**C1 → C2 → C3 → C4**，全部 `team/play` 串行。

- C1/C2/C3 文件基本不重叠；但都涉及焦点/错误模式，串行可保持一致性。
- C4 依赖前三批，最后做全量抽查。
- 不改个人站/首页/根级错误页。
- 每批完成后暂停报告，验收通过再下一批。

## 7. 待确认

1. 是否接受 C1→C2→C3→C4 的分批？
2. C4 的对比度修复是否允许改 `globals.css` 的 `--color-danger`，还是只允许组件级调整？建议先组件级，避免影响个人站/全局。
3. 首页 header/footer 40px 触控是否单独立项，还是保持 D 冻结？
4. 根级 `error.tsx` / `not-found.tsx` 是否纳入后续独立任务（需个人站协调）？
