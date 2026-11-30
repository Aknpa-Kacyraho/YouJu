# 游局 UI P1-C4：无障碍一次性收尾

> 日期：2026-11-27
> 状态：实现完成，等待 C4 验收；未进入 E
> 范围：C1/C2/C3 组件级危险色、焦点统一、游戏结算/揭晓播报
> 边界：未改 `globals.css`/`--color-danger`、首页、根级错误页、个人站、业务/规则/API/SSE/权限；未新增依赖；未部署/commit；play 仍 404

## 1. 修改文件

- `src/components/auth/EnterForm.tsx`
- `src/components/auth/RegisterForm.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- `src/components/rooms/RoomForms.tsx`
- `src/components/rooms/RoomLobby.tsx`
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
- `docs/verification/play-ui-p1-c4-implementation.md`（本文件）
- `docs/team/play/STATUS.md`、`MEMORY.md`

对应 page 文件无需改动。

## 2. 危险色对比度（组件级）

- 将错误/结果未知横幅统一从 `bg-danger/10` 改为 `bg-danger/5`，保留 `text-danger` 与 `border-danger/30`；未改全局 token。
- 涉及：
  - EnterForm 错误横幅
  - RegisterForm 错误横幅
  - AdminSecurityPanel 两处错误横幅
  - RoomForms 错误横幅
  - RoomLobby 页面 error 与 `uncertainWrite` 横幅
  - DemoQuickBoard error 与 `actionUncertain` 横幅
- 未改 RoomLobby「关闭房间」按钮的 `bg-danger/10`（不是错误/不确定提示，保持按钮视觉）。

### 实际浏览器测量

在本机 standalone（`http://localhost:3210`）用 Playwright 在登录页触发错误横幅（本地服务停止后显示“网络异常”，同一错误横幅样式）并读取 computed style：

```text
前景色: rgb(224, 91, 91)          # e05b5b
横幅背景 computed: oklab(0.642172 0.153603 0.0652013 / 0.05)
最近不透明父背景: rgb(17, 24, 33) # 111821 surface
用 Canvas 合成后的实际背景: rgb(27, 27, 36)
对比度: 4.734:1
```

- 4.734:1 高于普通文字 4.5:1，留有余量；此前 `bg-danger/10` 为 4.45:1。
- C2/C3 使用同一 `danger/5` class；在 canvas 上按相同 computed alpha 合成为 `rgb(21, 18, 23)`，对比度约 **5.14:1**；在 surface 上同 C1。
- 未修改 `--color-danger`，也没有把文字改成与页面其他 danger 文案不一致的颜色。

## 3. 焦点统一

- 统一组件级焦点类：
  ```text
  focus-visible:outline focus-visible:outline-2
  focus-visible:outline-offset-[3px] focus-visible:outline-brand
  ```
- 对带 transition 的控件，把 `transition-colors` 换成不含 `outline-color` 的显式 transition 列表；手牌用显式 `CONTROL_TRANSITION`，同样排除 `outline-color`。
- 已应用：
  - C1：EnterForm 模式按钮/提交；RegisterForm 提交；AdminSecurityPanel 提交/复制/summary。
  - C2：RoomForms 创建/加入/登出；RoomLobby 返回、复制、离开、关闭、刷新页面、刷新确认、聊天输入、发送、加载更早、开局 select、开始、进入/查看结果。
  - C3：DemoQuickBoard 返回房间、刷新、刷新确认、手牌、返回房间入口。
- 输入框没有 transition；继续使用全局 `:focus-visible`，已有 C1 实测品牌金。
- 没有新增 `outline-none`；没有改变鼠标点击行为。

### 实际浏览器焦点测量

Playwright 在 `/enter` 用 Tab 逐项读取 activeElement computed style：

| 焦点目标 | outline color | width | offset | :focus-visible |
|---|---|---|---|---|
| 游客进入（激活态） | `rgb(201, 164, 106)` | 2px | 3px | true |
| 邮箱登录（非激活态） | `rgb(201, 164, 106)` | 2px | 3px | true |
| 昵称输入 | `rgb(201, 164, 106)` | 2px | 3px | true |
| 以游客身份进入（提交） | `rgb(201, 164, 106)` | 2px | 3px | true |
| 注册账号链接 | `rgb(201, 164, 106)` | 2px | 3px | true |

- 非激活模式按钮不再是灰蓝；焦点环立即为品牌金。
- C2/C3 控件使用同一 FOCUS_RING/排除 outline-color 的 transition；真实 4 人局与房间控件的浏览器复验由总设计师完成。

## 4. 游戏结算 / 已揭晓

- “对局结束”横幅加 `role="status"` + `aria-atomic="true"`；结算结果在出现时可由屏幕阅读器感知。
- “已揭晓”增加一个 `sr-only` 的 `role="status"` / `aria-live="polite"` / `aria-atomic` 摘要，只播报最新一轮：
  - 例：“第 2 轮已揭晓：座位 3（玩家名）以 5 点获胜。”
- 摘要仅在 `!gameFinished` 时渲染；对局结束后由结算横幅负责播报，避免同一最终结果双播报。
- 未给“等待 X 出牌”、计分、状态 pill 加 live region；标题层级保持 h1（对局名）→ h2（手牌/本轮出牌/已揭晓/规则/公开动态/计分）。
- 未改规则、结算文案含义、列表结构或状态。

## 5. 回归静态检查

- `src/components/**` 与 `src/games/demo-quick/ui/**`：无 `min-h-10`、无 `outline-none`（C1-C3 范围内）。
- 错误横幅均有 `role="alert"`；RoomLobby/RoomForms/Admin 的复制/离线 status 保持单一。
- RoomLobby 聊天输入 `aria-label="聊天消息"`、select `aria-label="选择快速游戏"`；手牌 `aria-label` 保留。
- 未改 API/权限/规则/SSE；未改 `globals.css`/`--color-danger`、首页、根级错误页、个人站。

## 6. 验证

- `npm.cmd run verify`：
  - lint 通过；
  - typecheck 通过；
  - **51 个测试文件 / 273 项通过**；
  - Next.js 16 production build 通过。
- 测试前创建 `docs/team/locks/test.lock`，结束后已删除。
- 浏览器测量仅用于 C1 焦点与 C1 错误横幅 computed style；本地 standalone 已停止，未留下运行进程。
- 未新增自动测试：本轮是 class/语义调整，无规则逻辑；不写脆弱 ARIA 快照。

## 7. 已知边界 / 未验证

- C2/C3 的真实房间/4 人局键盘焦点、屏幕阅读器、375/1440 需总设计师最终浏览器验收。
- 最新揭晓 live 摘要在带既有 `revealed` 数据首次加载时可能被部分屏幕阅读器读出；这是可接受的“当前最新一轮”提示，未做更复杂的首帧抑制。
- `bg-danger/5` 在 surface 上 4.734:1，余量约 0.23；如未来 token 调整需复测。
- 未做 E 排版；未改 `globals.css`/`--color-danger`、首页、根级错误页、个人站；未部署/commit；play 仍 404。
