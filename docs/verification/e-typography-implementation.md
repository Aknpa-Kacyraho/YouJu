# E 排版实施（T-054）

> 日期：2026-11-27
> 状态：实现完成，等待浏览器验收；仅 E 排版，不做 E 之外重设计
> 边界：未改 site/hub/root error/notfound/globals/API/规则/SSE/权限/业务；未新增依赖；未部署/commit；play 仍 404

## 1. 改动文件

- `src/app/page.tsx`
- `src/app/enter/page.tsx`
- `src/app/register/page.tsx`
- `src/app/rooms/page.tsx`
- `src/app/admin/security/page.tsx`
- `src/app/enter/loading.tsx`
- `src/app/register/loading.tsx`
- `src/components/auth/EnterForm.tsx`
- `src/components/auth/RegisterForm.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- `src/components/rooms/RoomForms.tsx`
- `src/components/rooms/RoomLobby.tsx`
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`

未改：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`、`src/app/error.tsx`、`src/app/not-found.tsx`、`src/app/globals.css`、`--color-*` token、API/规则/SSE/权限/数据库。

## 2. 字号 / 字重

- 正文基准 15px：长说明、聊天消息、规则、已揭晓正文、表单说明/标签、主要按钮使用 `text-[15px]`。
- 保留 small 13–14px：房间返回/加载更早、chatError/startError、开局提示、Demo 公开动态/已揭晓明细、首页页脚链接等短次级/辅助信息。
- 保留 meta 11–12px：状态 pill、房间码/人数、聊天时间、座位/游客、技术码、标签。
- h1：所有游局 h1 加 `font-semibold`（600）。
- h2 / 卡片标题：加 `font-medium`（500）；无 700+。
- 手牌大号数字和计分数字移除 `font-display`，改 sans；不再用 serif 装饰游戏数值。

## 3. serif 白名单

当前 `font-display` 仅保留：

- `src/app/page.tsx` 品牌字标“游局”；
- `src/app/page.tsx` Hero h1；
- `src/app/enter/page.tsx` 页面级标语 h1；
- `src/app/register/page.tsx` 页面级标语 h1；
- `src/games/demo-quick/ui/DemoQuickBoard.tsx` 游戏名 h1。

已移除普通 serif：

- 首页两张游戏卡 h2；
- rooms 页面 h1；
- admin security 页面 h1；
- `RoomLobby` 房间 h1、错误 h1、“加入这个房间？”h2；
- `RoomForms` 创建/加入 h2；
- `DemoQuickBoard` 全部区块 h2（手牌/本轮/已揭晓/规则/公开动态/计分）；
- Demo 手牌数字、计分数值。

根级 `error.tsx`/`not-found.tsx` 仍保留原 serif；任务明确禁止改，未触碰。

## 4. 逐页结果

| 页面/组件 | 改动 |
|---|---|
| 首页 | Hero h1 600；两张卡 h2 sans 500；卡描述 15；Header CTA 44px/15；Footer `/rooms` 44px |
| `/enter` | h1 serif 600；说明 15；表单标签/错误/按钮/底部 15；loading 状态 15 |
| `/register` | h1 serif 600；说明 15；表单标签/错误/按钮/底部 15；loading 状态 15 |
| `/rooms` | h1 sans 600；说明/管理员提示/游客提示 15；“知道了”44px |
| `/admin/security` | h1 sans 600；说明/账号/返回链接 15；“返回房间”44px |
| `RoomLobby` | h1 sans 600；“加入这个房间？”sans 500；聊天/说明/按钮 15；聊天错误 14；返回/加载更早 44px/14；meta 保持 12 |
| `RoomForms` | h2 sans 500；说明/标签/按钮/错误 15；返回首页 44px；输入保持可读大小 |
| `DemoQuickBoard` | 游戏名 serif 600；区块 h2 sans 500；规则/已揭晓/状态/按钮 15；公开动态/揭晓明细 14；手牌/计分数字 sans；错误/结果未知/焦点/结算语义保持 |
| loading | 可见 loading 文案 15；骨架无 serif；未改布局 |

## 5. 未改项

- 页面 20/32 留白保持不变；未压扁卡片密度。
- 未改布局结构、颜色 token、44px 已完成控件、alert/status/焦点语义。
- 认证/管理员仅改排版 class，未改认证/权限逻辑。
- 未改根级错误页、个人站、首页 header/footer 结构。
- 未做 E 之外的重设计。

## 6. 验证

按任务要求只运行：

- `npm.cmd run lint`：**通过**
- `npm.cmd run typecheck`：**通过**

**未运行** `npm run verify`/测试/build（避免与 team/ui 并行编辑冲突）；最终全量 verify 与浏览器验收由总设计师执行。未写视觉快照测试。

静态检查：

- play 范围内 `font-display` 仅剩白名单（根级 `not-found` 除外、未改）；
- 没有新增 `outline-none`；
- 没有 `min-h-10` 独立控件（`focus-ring.ts` 注释除外）；
- 正文 15px 覆盖清单见上表；small/meta 保留。

## 7. 375 / 风险 / 未验证

- 字号增大可能让房间成员、聊天、规则、表单标签换行更多；`RoomLobby` 长房间名已 `break-words`，卡片无固定宽度溢出源；仍需 375/1440 浏览器验收。
- 认证/管理员页视觉变化需确认不影响冻结行为；只改 class。
- 根级错误页/个人站未改；如团队 UI 并行修改根错误页，以他们结果为准。
- 未运行 build；Tailwind 任意值 `text-[15px]` 需最终构建确认生成。
