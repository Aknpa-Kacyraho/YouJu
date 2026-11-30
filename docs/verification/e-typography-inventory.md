# E 排版盘点（游局，只读）

> 日期：2026-11-27
> 状态：只读盘点，**未实施 E**
> 依据：`docs/design/DESIGN-SYSTEM.md`（2026-11-27 更新）、`docs/decisions/e-typography-and-touch-spec.md`
> 范围：`src/app/**` 游局页面、`src/components/auth|rooms|admin/**`、`src/games/demo-quick/ui/**`；不含个人站 `src/app/site/**`、`src/components/hub/**`
> 边界：本文件不改代码；未改字号/字体/间距/token/业务

## 0. 结论

- **页面留白已合规**：游局页面使用 `px-5`（20px）与 `sm:px-8`（32px），符合新规范的 20/32，不需要按 18/24 改。
- **焦点已收敛**：T-049 已把 `FOCUS_RING` 收敛到 `src/components/focus-ring.ts`；E 不需要再处理重复。
- **44px 主体已补**：C1–C4/T-048 已覆盖主要独立控件；剩余零散独立链接见下表。
- E 的主要工作量是：**正文 14→15、普通 UI 标题去 serif、h1 600/h2 500 字重、少量 small/meta 判定**。

## 1. 正文 15px 清单（P1 为主）

| 文件 / 位置 | 当前 | 目标 | 优先级 | 风险 / 说明 | 建议批次 |
|---|---|---|---|---|---|
| `src/app/page.tsx` 游戏卡描述（约 55、74 行） | `text-sm` 14px | 15px | P1 | 卡片高度/换行变化 | E1 |
| `src/app/enter/page.tsx` 22 行 | `text-sm` 14px | 15px | P1 | 认证页冻结，需要批准 | E1 |
| `src/app/register/page.tsx` 22 行 | `text-sm` 14px | 15px | P1 | 同上 | E1 |
| `src/app/rooms/page.tsx` 24、28 行 | `text-sm` 14px | 15px | P1 | 头部高度 | E1 |
| `src/app/admin/security/page.tsx` 33、37、44 行 | `text-sm` 14px | 15px | P1 | 管理员页冻结 | E1/E3 |
| `RoomLobby.tsx` 聊天消息 955 行、说明 910/914/916/918 行 | `text-sm` 14px | 15px | P1 | 长文本换行、聊天高度 | E2 |
| `RoomLobby.tsx` 加入/开始区说明约 1045/1065/1086/1101 行 | `text-xs` 12px 或 `text-sm` | 长说明 15px；短辅助可 14px | P1/P2 | 需逐句判断是否 short | E2 |
| `RoomForms.tsx` 卡片说明 158/199 行、label 163/175/204 行 | `text-sm` 14px | 15px | P1 | 表单高度/间距 | E2 |
| `EnterForm.tsx` 标签 172/187/210/225/237 行、底部 279 行 | `text-sm` 14px | 15px | P1 | 认证页冻结 | E1/E3 |
| `RegisterForm.tsx` 标签 54/66/78/92 行、底部 122 行 | `text-sm` 14px | 15px | P1 | 认证页冻结 | E1/E3 |
| `AdminSecurityPanel.tsx` 说明 54/60/153 行、步骤 213/239 行 | `text-sm` 14px | 15px | P1 | 管理员页冻结 | E1/E3 |
| `DemoQuickBoard.tsx` 说明/规则 522/660 行、已揭晓正文 636 行 | `text-sm` 14px | 15px | P1 | 对局信息密度/高度 | E2 |
| `DemoQuickBoard.tsx` 公开动态 671 行 | `text-xs` 12px | 长日志建议 14px（small 上限） | P2 | 日志较多；是否算 meta 需确认 | E2 |
| 错误/提示文本：`chatError`/`startError` 等 `text-xs` | 12px | 关键错误建议 14px；普通 short 可保留 | P2 | 错误可读性 | E2 |

> small/meta 例外：11–12px 只用于日期、状态、技术栈、短标签；不作为长正文或关键错误。

## 2. serif / font-display 边界

允许的展示性用途：首页 Hero、进入/注册页页面级标语、游戏名、品牌字标。

| 文件 / 位置 | 当前 | 目标 | 优先级 | 风险 | 批次 |
|---|---|---|---|---|---|
| `src/app/page.tsx` 品牌“游局”13 行 | `font-display` + 600 | 保留（品牌字标） | — | 无 | 保留 |
| `src/app/page.tsx` Hero h1 31 行 | `font-display` 4xl/6xl | 保留 serif；补 `font-semibold`（h1 600） | P1 | 字重变化影响换行 | E1 |
| `src/app/page.tsx` 游戏卡 h2 54/73 行 | `font-display` 2xl | **sans + 500** | P1 | 卡片视觉变化 | E1 |
| `src/app/enter/page.tsx` h1 17 行 | `font-display` 4xl/5xl | 保留 serif；补 600 | P1 | 认证页冻结 | E1 |
| `src/app/register/page.tsx` h1 17 行 | 同上 | 同上 | P1 | 同上 | E1 |
| `src/app/rooms/page.tsx` h1 23 行 | `font-display` 4xl | **sans + 600** | P1 | 普通页面标题气质变化 | E1 |
| `src/app/admin/security/page.tsx` h1 30 行 | `font-display` 3xl/4xl | **sans + 600** | P1 | 管理员页 | E1/E3 |
| `RoomLobby.tsx` h1 781 行 | `font-display` 3xl | **sans + 600** | P1 | 房间标题 | E2 |
| `RoomLobby.tsx` “加入这个房间？” h2 909 行 | `font-display` 2xl | **sans + 500** | P1 | 加入区 | E2 |
| `RoomLobby.tsx` “房间不可用” h1 698 行 | `font-display` | **sans + 600** | P2 | 错误页 | E2 |
| `RoomForms.tsx` h2 157/198 行 | `font-display` 2xl | **sans + 500** | P1 | 表单卡片 | E2 |
| `DemoQuickBoard.tsx` 游戏名 h1 434 行 | `font-display` 3xl/4xl | 保留 serif；补 600 | P1 | 游戏品牌 | E2 |
| `DemoQuickBoard.tsx` h2：手牌/本轮/已揭晓/规则/公开动态/计分 | `font-display` 2xl | **sans + 500** | P1 | 区块标题整体变化 | E2 |
| `DemoQuickBoard.tsx` 手牌数值 `font-display text-4xl` 542 行 | serif 数字 | 建议 sans 或明确保留为游戏展示数字 | P2 | 展示性数字是否属于“游戏名”需确认 | E2 |
| `src/app/error.tsx` / `not-found.tsx` h1 | `font-display` | **sans + 600**（根级共享，需批准） | P2 | 个人站错误态已由 site/error 覆盖；根级仍兜底 | E3 |
| loading 页面标题/说明 | 骨架；少量 text-sm | 不需要 serif；文字可按 small/body 统一 | P2 | 非 E 核心 | E3 |

## 3. 标题字重

| 范围 | 当前 | 目标 | 优先级 | 批次 |
|---|---|---|---|---|
| 所有 h1（首页/enter/register/rooms/admin/房间/对局/根错误） | 多数 400；首页字标 600 | **600** | P1 | E1/E2/E3 |
| 所有 h2 / 卡片标题 | 多数 400；少数 text-sm 已有 font-medium | **500** | P1 | E1/E2 |
| 正文 | 400 | 400 | — | 保持 |
| 不使用 700+ | 当前无 700+ | 保持 | — | — |

## 4. 44px 独立控件残余

| 位置 | 当前 | 目标 | 优先级 | 说明 |
|---|---|---|---|---|
| 首页 Header “进入房间” | `min-h-10` 40px | 44px | P1 | `src/app/page.tsx` 22 行 |
| 首页 Footer `/rooms` 链接 | 文本链接 | 44px 或确认行内例外 | P2 | 它是页脚独立导航，不是正文行内 |
| `rooms/page.tsx` 管理员安全链接 | 行内文本 | 行内例外，可保留；需保证可点区 | P2 | 与正文同段，属行内导航 |
| `rooms/page.tsx` 游客提示“知道了” | 行内文本 | 独立操作链接建议 44px | P2 | T-039 提示 |
| `RoomForms` “返回首页” | 行内文本 | 独立导航建议 44px | P2 | 身份条内 |
| `AdminSecurityPanel`/页面“返回房间” | 行内文本 | 独立导航建议 44px | P2 | 管理员页 |
| `EnterForm` “注册账号”、`RegisterForm` “返回登录” | 行内文本 | 行内例外可保留 | P2 | 与正文同句 |
| `RoomLobby` 返回/加载更早 | 已由 T-048 补 44px | 已完成 | — | 无需 E |
| `DemoQuickBoard` 返回/刷新/手牌/确认 | 已 44px/96px | 已完成 | — | 无需 E |

## 5. 间距 / 容器 / 圆角

| 项 | 当前 | 目标 | 结论 |
|---|---|---|---|
| 页面左右留白 | `px-5`（20）/`sm:px-8`（32） | 保留 20/32 | **已合规，不改** |
| 页面最大宽度 | `max-w-6xl` 1152px | 1152 | 合规 |
| 卡片圆角 | `rounded-xl`/`rounded-2xl`（12/16） | 12–16 | 合规 |
| 间距层级 | 4px 基准，8/12/16/24/32 混用 | 按 shell/区块/卡片/表单分层 | P2 可整理，不建议机械替换 |
| 移动正文 | 大量 14px | 15px | P1 见第 1 节 |

## 6. 建议实施分批

1. **E1 页面壳层/标题**：首页、enter、register、rooms、admin 的 h1/h2 字重与 serif 边界、正文 15px、首页 CTA 44px。认证页需 P4-2 冻结批准。
2. **E2 房间/对局内容**：RoomLobby/RoomForms/Demo 的长正文 15px、普通区块标题 sans + 500、聊天/规则高度与 375 回归；手牌数值是否保留 serif 需总设计师决策。
3. **E3 共享/残余**：根级 error/not-found、loading 文案、页脚/管理员/行内链接 44px 例外清单；需单独批准共享文件。

## 7. 风险 / 未验证

- 未实施 E；未用浏览器复验 375/1440。字号/字重变化会影响行高、卡片高度和换行，需逐页截图回归。
- 认证/管理员范围已冻结，E 字体改动需明确批准；
- 根级 `error.tsx`/`not-found.tsx` 为共享文件，需总设计师批准；个人站错误态由 `site/error.tsx` 覆盖，不在本盘点范围。
- E 不改变业务、API、规则、SSE、权限；不新增依赖。
