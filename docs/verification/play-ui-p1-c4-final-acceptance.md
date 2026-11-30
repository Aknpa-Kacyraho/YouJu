# 游局 P1 无障碍收尾最终验收（C1～C4）

> 日期：2026-11-27
> 结论：**C4 通过；C1～C4 全部完成，游局 P1 无障碍收尾结束。**
> 边界：未改 `globals.css` / 全局 `--color-danger`、首页 Header/Footer、根级错误页、个人站；未改认证/房间/游戏业务、规则、API、SSE、权限；未部署、未连 VPS、未执行生产 migration、未 commit/push；play 仍 404。

## 1. 实际改动与文件

| 文件 | 改动 |
|---|---|
| `src/components/auth/EnterForm.tsx` | 错误横幅 `bg-danger/10` → `bg-danger/5`；统一 `FOCUS_RING`；transition 排除 `outline-color` |
| `src/components/auth/RegisterForm.tsx` | 同上 |
| `src/components/admin/AdminSecurityPanel.tsx` | 同上；复制成功保留单一 `role=status` |
| `src/components/rooms/RoomForms.tsx` | 错误横幅 `bg-danger/5`；统一焦点类 |
| `src/components/rooms/RoomLobby.tsx` | 错误/不确定横幅 `bg-danger/5`；主要操作统一焦点类 |
| `src/games/demo-quick/ui/DemoQuickBoard.tsx` | 错误/不确定横幅 `bg-danger/5`；手牌/刷新/确认/返回统一品牌金焦点；结算 `role=status`；最新揭晓 sr-only live 摘要 |

未修改：`src/app/globals.css`、`--color-danger`、首页、根级 `error.tsx`/`not-found.tsx`、个人站、API/规则/SSE/权限。

## 2. 对比度实测（实际渲染背景）

采样方式：375px 截图 + `System.Drawing` 取横幅内非文字像素；文本色 `rgb(224,91,91)`。

| 页面 / 元素 | 实际背景 | 对比度 |
|---|---|---|
| C1 登录错误横幅（surface 卡片） | `rgb(27,28,36)` | **4.698:1** |
| C2 房间错误横幅（canvas + 渐变） | `rgb(28,25,27)` | **4.83:1** |
| C2 聊天错误文字（surface 卡片） | `rgb(17,24,33)` | **4.945:1** |
| C3 出牌结果未知横幅（canvas） | `rgb(28,25,27)` | **4.83:1** |

- 全部 ≥ 4.5:1；C1 由 4.45 提升到 4.698。
- RegisterForm 使用与 EnterForm 相同的 `bg-danger/5` + `text-danger`，未单独像素取样。
- “关闭房间”按钮仍为 `bg-danger/10`（本轮未改，非错误/不确定横幅）；按 canvas 合成约 4.90:1，未单独取样。

## 3. 焦点统一

所有实测均为 `outline: 2px solid rgb(201,164,106)`、`outline-offset: 3px`、`:focus-visible=true`；焦点出现即品牌金，250ms 后仍为品牌金。

| 页面 | 实测控件 |
|---|---|
| C1 EnterForm | 游客模式、邮箱模式、昵称输入、提交 |
| C1 RegisterForm | 昵称、邮箱、密码、邀请码、注册按钮、返回登录 |
| C2 RoomLobby | 返回房间、复制、离开、关闭、聊天输入 |
| C2 RoomForms | 登出、房间名、人数、创建、邀请码、加入 |
| C3 DemoQuickBoard | 返回房间、刷新、手牌、刷新确认 |

- 手牌焦点已从浅灰统一为品牌金。
- 未新增 `outline-none`；未改变鼠标点击行为。
- Admin 页面需管理员 TOTP，未做真实浏览器焦点验收；静态检查通过。

## 4. C1～C4 回归

| 批次 | 结果 |
|---|---|
| C1 认证/管理 | 登录、注册错误均为单条 `role=alert` + `aria-atomic`；焦点品牌金；375/1440 无溢出 |
| C2 房间 | 聊天 `aria-label`、复制单一 `role=status`、聊天/房间错误单条 alert、主要按钮 44px；375/1440 无溢出 |
| C3 游戏 | 真实 4 人局；手牌 96px + `aria-label`；错误/结果未知各单条 alert；刷新确认 44px；375/1440 无溢出 |
| C4 结算/揭晓 | 第 1/2 轮揭晓有 sr-only live 摘要；结算横幅 `role=status` + `aria-atomic`；3 条已揭晓记录；结算时不再重复播报最新轮 |

真实对局：4 人，3 轮全部完成。第 1 轮座位 1 以 12 点获胜；第 2 轮座位 2 以 10 点获胜；最终 C4玩家二 2 胜获胜。结算后无 alert，标题层级 h1 → h2 正常。

## 5. 测试与截图

- `npm run verify`：**51 文件 / 273 项**，退出码 0（含 build + standalone）。
- 375/1440 关键页面：登录、注册、房间、游戏；均无横向溢出。

截图：

- `play-ui-c4-c1-error-375.png` / `-1440.png`
- `play-ui-c4-register-error-375.png` / `-1440.png`
- `play-ui-c4-c2-chat-error-375.png`
- `play-ui-c4-c2-banner-375.png`
- `play-ui-c4-c2-1440.png`
- `play-ui-c4-c3-uncertain-375.png`
- `play-ui-c4-c3-finished-375.png` / `-1440.png`

## 6. 尚未解决 / 真实限制

1. **结算页“本轮出牌 0/4 人已出、全部等待”**：对局结束后该区块仍显示 0/4，和“已揭晓 3 轮”并存，视觉与屏幕阅读器都会觉得矛盾。属既有展示问题，本轮未改；建议作为后续产品 UI 小项修复（结算时隐藏或改为“对局已结束”）。
2. **Admin 安全页**：需要管理员 TOTP，未做真实浏览器焦点/播报验收；静态检查通过。
3. **真实屏幕阅读器**：只验证角色/属性、单条 alert/status 与焦点，未用 NVDA/VoiceOver 实测播报。
4. **最新揭晓摘要**：为避免结算重复播报，结算时隐藏最新轮 live 摘要；最后一轮细节需在“已揭晓”列表中导航读取，结算横幅只播报总冠军。
5. **关闭房间按钮**：仍为 `bg-danger/10`，未单独像素取样；按 canvas 合成约 4.90:1。
6. 未做 E 排版；未改首页/根级错误页/个人站。

## 7. 结论

C4 通过。C1～C4 无障碍收尾完成，可以转向产品体验工作。E 排版仍未批准。
