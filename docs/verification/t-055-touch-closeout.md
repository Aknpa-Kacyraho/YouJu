# T-055 独立控件 44px 收尾

> 日期：2026-11-27
> 状态：实现完成，等待浏览器验收
> 边界：仅触控/独立链接尺寸；未改布局风格/业务/API/规则/SSE/权限；未部署/commit

## 1. 本轮补足

| 位置 | 改动 |
|---|---|
| `src/app/page.tsx` Header “进入房间” | `min-h-10` → `min-h-11`（44px） |
| `src/app/page.tsx` Footer `/rooms` | `inline-flex min-h-11 items-center` |
| `src/app/rooms/page.tsx` 游客昵称提示“知道了” | `inline-flex min-h-11 items-center` |
| `src/app/admin/security/page.tsx` “返回房间” | `inline-flex min-h-11 items-center` |
| `src/components/rooms/RoomForms.tsx` “返回首页” | `inline-flex min-h-11 items-center` |
| `src/components/admin/AdminSecurityPanel.tsx` “查看完整 otpauth URI” summary | `inline-flex min-h-11 items-center` |
| `RoomLobby` 返回/加载更早 | T-048 已 44px；本轮保持 |
| `DemoQuickBoard` 返回/刷新/刷新确认/返回房间入口 | C3/C4 已 44px；本轮保持 |

- 首页 CTA 和 44px 独立链接不改视觉结构，只加 min-height/inline-flex；不改变颜色、圆角、布局层级。

## 2. 行内链接例外

以下保持行内链接，不强行 44px（按 E 规范）：

- `EnterForm` “注册账号”；
- `RegisterForm` “返回登录”；
- `rooms/page.tsx` 管理员安全链接（与正文同段）；
- 房间邀请码/正文中说明文字。

它们不是关键操作的唯一入口，且有清晰可点区域；不为数字撑大正文。

## 3. 静态检查

- play 范围内已无 `min-h-10`（仅 `focus-ring.ts` 注释提及）；
- 无新增 `outline-none`；
- 已完成的 RoomLobby 返回/加载更早、DemoQuickBoard 控件保持；
- `FOCUS_RING` 为共享常量，焦点语义未变。

## 4. 验证

按任务要求只运行：

- `npm.cmd run lint`：通过；
- `npm.cmd run typecheck`：通过。

未运行 verify/test/build（避免与 team/ui 并行编辑冲突）；375/1440 与真实键盘验收由总设计师完成。

## 5. 未验证 / 风险

- 首页 Header/Footer 的 44px 最小高度可能让极紧凑布局略增高；未改变视觉风格。
- 行内链接例外需要后续浏览器确认可点区；不在本轮强制 44px。
- 未改业务/API/规则/SSE/权限；未 commit/deploy。
