# play 长期记忆（游局 UI）

> 只写长期有效的事实、决策、坑；过程流水写 `STATUS.md`。
> 最后更新：2026-11-28（T-073：2p《共谋》正式 Web UI）

## 现有页面

- `/`：游局首页（`src/app/page.tsx`），品牌金、状态卡片、进入房间入口。
- `/enter`：游客/登录入口，`EnterForm`。
- `/rooms`：房间入口，`RoomForms`。
- `/rooms/[code]`：房间内页面，`RoomLobby`。
- `/games/[gameId]`：游戏页，`DemoQuickBoard`（`src/games/demo-quick/ui/`）。
- `/register`：邀请制注册，`RegisterForm`。
- `/admin/security`：管理员 TOTP 绑定，`AdminSecurityPanel`。
- 生产 `play.kacyraho.site` 全路径 404，未开放。

## 现有组件

- `src/components/auth/EnterForm.tsx`、`RegisterForm.tsx`
- `src/components/rooms/RoomForms.tsx`、`RoomLobby.tsx`
- `src/components/admin/AdminSecurityPanel.tsx`
- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
- SSE 客户端纯函数：`src/components/rooms/room-sse-sync.ts`、`src/games/demo-quick/ui/game-sse-sync.ts`
- 连接与写反馈：`src/components/rooms/use-network-status.ts`、`connection-feedback.ts`、`write-request.ts`
- 动态路由 loading：`src/app/enter/loading.tsx`、`register/loading.tsx`、`rooms/loading.tsx`、`rooms/[code]/loading.tsx`、`games/[gameId]/loading.tsx`、`admin/security/loading.tsx`
- 测试：`tests/unit/sse-client-sync.test.ts`（12 项）

## 游局 tokens（`src/app/globals.css`）

```text
canvas #0a0e13   surface #111821   surface-raised #17212c
line #243140     ink #e6edf3       ink-muted #8b9aab
brand #c9a46a    cipher #c2544d    islands #3fa6a0
danger #e05b5b   success #4fae86
```

- 字体：系统 sans + Noto Sans SC；display 用 Noto Serif SC。
- 布局：`max-w-6xl`，桌面 `px-8 py-10`，移动 `px-5`。
- 圆角：`rounded-xl` / `rounded-2xl` / `rounded-full`。

## 重要约束

- 认证/权限 UI 已按 P4-2 验收冻结；改 TOTP/登录/注册 UI 前先报告。
- 管理员未绑定 TOTP 时只能访问 `/admin/security`。
- 游戏页不在客户端判断规则；可执行操作以服务端返回为准。`availableActions` 契约在 `ARCHITECTURE.md` 5.2，当前 `demo-quick` 未实现，临时用 `turnSeat + pendingCard` 推导（见 `docs/decisions/p4-available-actions.md`）。
- API 统一 `{ ok, data/error }`；错误只显示通用信息。
- play 未开放：不要改 Host 路由、Caddy、Compose、部署配置。
- 与个人站共享 `src/app/globals.css` 基础层；不要在其中加入个人站专属星云样式。
- SSE 客户端约定（T-024）：`onopen`/`ready` 必须重新拉取房间+消息或对局投影，不能只改连接文案；room `version` / game `revision` 只接受不降低的快照；消息 `deleted` 是单调状态，旧响应不能复活；EventSource 非 200 会 `CLOSED` 且不再自动重连，只有网络错误走 reestablish。
- SSE 错误探测：EventSource 不暴露状态码；`onerror` 且 `readyState === EventSource.CLOSED` 时用普通 GET 探测 401/403/429。SSE 端点自身 429 时探测 GET 可能 200，只能提示“可能是连接数上限”，无法精确识别。
- 服务端仍待办：Session 撤销/过期不断 SSE、建连 TOCTOU 属于方案 B，未在 T-024 修；不要误认为客户端对账解决了权限撤销。
- P1-A 连接约定：`useNetworkStatus` 用 `navigator.onLine` + `online`/`offline`；离线关闭 SSE，恢复后重开并 `onopen`/`ready` 对账；离线不得归为 401/403/429。
- P1-A 写约定：`fetchWrite` 15 秒超时；所有写操作失败/超时都视为“结果未知”，不自动重连重发；用 `uncertainWrite` / `actionUncertain` 禁用写，用户手动“刷新确认”只做 GET 对账。只有幂等 GET/SSE 允许自动恢复。
- P1-A T-027：`connectionIssue` 与普通 `error` 分开；成功 `reconcileRoom`/`reconcile` 不能清空 429/不可用说明；只有新 SSE 连接成功、终止或页面重载才清空。`nextConnectionIssue(..., "reconcile-success")` 保留现状。
- A 验收补丁：`RoomLobby` 的 `rate-limited`/`unavailable` 横幅带“刷新页面”按钮（仅 `window.location.reload()`，离线禁用，`forbidden`/`closed` 不显示）；不自动重试写操作。
- P1-B loading 约定：只在动态 segment 放 `loading.tsx`（enter/register/rooms/rooms\[code\]/games\[gameId\]/admin/security）；Server Component、无数据请求、无持续动画、使用游局 token；不要给静态首页或个人站加无意义 loading。
- loading 不改变鉴权/重定向/404/403/error；它只是 segment 的 Suspense fallback，重定向或 404 仍由原 page 决定。`/rooms/[code]`、`/games/[gameId]` 仍保留页面组件自身的加载态。
- T-039 游客昵称提示：`POST /api/auth/guest` 成功响应含 `data.nameUpdated`；UI 只在 `=== false` 时跳 `/rooms?notice=guest-name-unsaved`，`true`/缺失保持原跳转；`/rooms` 用 Next 16 的 `searchParams: Promise` 精确匹配该值显示提示，附“知道了”回 `/rooms`。不改 Session/权限，不阻止继续使用。
- 首页（T-019）：玩家向文案，不显示 P1/P2/P3 阶段、`计划中`、迁移/SSE 冒烟等技术状态；快速游戏写“可体验/示例牌局”，长期游戏写“开发中，暂未开放”。首页只保留 `/rooms` 导航，不放 `/api/health`、`/api/dev/sse` 开发入口。
- C1 无障碍约定：输入保留包裹式 label；错误用单个 `role="alert"` + `aria-atomic`，pending 文本不加 live；模式切换按钮加 `aria-pressed`；复制成功用一个 `role="status"`/`aria-live="polite"` 隐藏播报；输入移除 `outline-none`，依赖全局 `:focus-visible` 2px outline + 3px offset；关键控件 ≥44px。
- C1 对比度现状：`danger` 在 `danger/10` 覆盖 `surface` 卡片内约 4.45:1（14px 普通文字），低于 4.5；按授权未改 `--color-danger`，留 C4。
- C2 房间无障碍约定：聊天输入 `aria-label="聊天消息"`、开局 select `aria-label="选择快速游戏"`；`error`/`chatError`/`startError` 各一个 `role="alert"`；复制成功只有单一 `role="status"`/`aria-live="polite"` 隐藏播报，复制失败走 error alert；RoomForms 输入与 RoomLobby 聊天/select 移除 `outline-none`；rooms 关键控件 ≥44px。
- C2 对比度：RoomForms/RoomLobby 页面 error 在 `danger/10` 覆盖 canvas 为 4.90:1；chatError/startError 在 surface 为 4.94:1；均通过 4.5。C1 的 4.45 仍留 C4。
- C3 游戏无障碍约定：`DemoQuickBoard` 的 error 与 actionUncertain 各用 `role="alert"` + `aria-atomic`，但 actionUncertain 时隐藏普通 error，保证“出牌结果未知”只播报一次；刷新确认与返回房间 ≥44px；手牌 aria-label 保留；不为等待文案/连接 pill 加 live。
- C4 收尾：错误/结果未知横幅统一 `bg-danger/5`（不改 token），surface 实际合成对比度 4.734:1；焦点统一 `focus-visible:outline-2 + offset-[3px] + outline-brand`，并让相关 transition 排除 outline-color；手牌显式品牌金焦点。结算横幅 role=status，最新一轮揭晓用 `!gameFinished` 的 sr-only polite 摘要，避免与结算双播报。
- T-044 结束态：`DemoQuickBoard` 在 `gameFinished` 时隐藏“本轮出牌”，避免 `playedSeats=[]/turnSeat=null` 显示 0/4 和全部等待；结算横幅使用 `gameFinished`，无 winner 时兜底“对局已结束/结果以已揭晓与计分为准”。FINISHED 房间只读、房主可关闭、结果入口存在；非房主 FINISHED 不能 leave 是 API 业务限制。
- T-045 已知 P1：RoomLobby 的 `/api/games` 失败被静默当成“暂无可用的快速游戏”，房主无法区分空态/网络失败且无页面内重试。P2 清单见 `docs/verification/play-experience-audit.md`。
- T-047：RoomLobby 游戏列表有 `idle/loading/ready/error`；失败显示专用 alert + 44px 重试，只有成功且列表为空才显示“暂无可用的快速游戏”。
- T-048：房间 h1 `min-w-0`/`break-words`；人数超上限单独文案；返回/加载更早 44px。
- T-049：焦点环统一从 `src/components/focus-ring.ts` 导入 `FOCUS_RING`；不要在组件重复硬编码。
- T-050 对比度基线：danger/5 on surface 4.734:1、on canvas 5.144:1；success/15 on surface-raised 4.700:1；danger/10 关闭按钮 on canvas 4.897:1。改 token/背景/字重需复测。
- T-053 E 盘点：`docs/verification/e-typography-inventory.md`；20/32 留白已合规，焦点已收敛；主要待办正文 14→15、去普通标题 serif、h1 600/h2 500、残余独立链接 44px。
- T-054 E 实施：游局长正文/表单/聊天/规则统一 15px；h1 600、h2/卡片 500；serif 仅首页品牌/Hero、enter/register 标语、Demo 游戏名；手牌与计分数字 sans；20/32 留白不变。small 14/meta 12 保留，不机械替换。
- T-055 44px：首页 Header CTA、Footer `/rooms`、rooms“知道了”、admin“返回房间”、RoomForms“返回首页”、Admin summary 均 44px；行内链接按例外。play 内已无 `min-h-10`。
- 本轮验证只跑 lint/typecheck；未跑 verify/test/build，最终由总设计师全量验收。`text-[15px]` 任意值需构建确认。
- T-058 rematch：同房间再来一局需新 `POST /api/rooms/[code]/rematch` 平台能力；当前 P2 生命周期明确 FINISHED 不允许重开，基础 rematch 不需要 schema 变更（Room.gameId 重新指向新 Game），但旧 Game 历史入口会丢失。本轮只出方案，未实施平台。
- T-059 快速开局：`RoomForms` 调现有 `POST /api/rooms`，固定名称“快速开局”、maxPlayers=6；成功进入房间，不自动开局/复制；失败 alert、超时结果未知。
- T-063 rematch UI：`RoomLobby` FINISHED 房主按钮调用 `POST /api/rooms/[code]/rematch`（fetchWrite，不自动重试）；成功跳新 game；403/409/422 alert + 刷新；网络失败“结果未知”+刷新；非房主显示等待房主。`DemoQuickBoard` 结算后提供“返回房间，再来一局”44px。平台端点完成前不可集成验收。
- 旧局（rematch 后）`Game.roomCode=null`：顶部返回文案必须是“← 返回大厅”，结算区为“返回大厅”；href 仍 `/rooms`，不能写“返回房间/再来一局”。新局 roomCode 存在时保持房间文案。

## T-069《共谋》2p 本地原型

- 目录 `tools/coop-prototype/**` 是**独立试玩原型**，零依赖、无构建；启动 `node tools/coop-prototype/server.mjs` → `http://127.0.0.1:3130/?seed=...`；不接房间/API/引擎/registry，play 仍 404。
- `rules.mjs` 是自包含纯规则（seed PRNG、6×6/3 目标/8 回合/压力 3/2-4-6 故障、mark/place/rotate/swap/repair/pass、2/1 授权、`viewFor` 投影）；正式实现不得把浏览器 `applyAction` 当服务端权威。
- 原型线索是 6 条精确线索交叉模板（每人 3 条，并集唯一、单人不足），**不是** `docs/rules/coop.md` 的 11 类线索池；平衡结论不可直接用于正式规则。
- 同屏 handoff 用“请把设备交给玩家 X”遮罩，确认前不渲染私有线索；公共棋盘/线索/日志可见。它是试玩替代，不是多设备安全边界；seed 在 URL/顶栏可见。
- 验证：`self-test.mjs` 17 项通过；`npx eslint tools/coop-prototype` 通过；Chromium smoke 跑过公开线索/mark/place/第 2 回合故障/压力 3 结算；375px 无横向溢出、控件 44px；未跑全量 verify/test/build，真人试玩未执行。
- 坑：Next ESLint 禁止局部变量叫 `module`（`@next/next/no-assign-module-variable`）；原型里用 `moduleInfo`/`installedModule`，属性名 `module` 可以保留。
- 坑：`viewFor` 不要返回 `seed`；正式投影也不能暴露可推导解的 seed。

## T-073 2p《共谋》正式 Web UI

- 新增 `src/games/coop-station/ui/**`（棋盘/行动/私有线索/复盘）+ `src/games/ui.tsx`（按 gameType 选 UI）+ 游戏页接入；真实房间/开局/SSE/rematch 复用平台。
- `RoomLobby` 选游戏时优先保留当前选择，否则自动选第一个人数适配的游戏；2 人房默认《共谋》，不再停在需要 4 人的示例游戏。
- 对局数据走 `GET /api/games/:id`，SSE 只做版本通知；公开线索后另一玩家实时看到。私有线索仅本人投影；结算后才公开解与全部线索。
- 行动面板：标记/安装/旋转/交换/维修/跳过；安装授权与货舱限制在 UI 提示，服务端仍权威。
- 375：棋盘格 46.8×46.8px、坐标 10px、`scrollWidth=375`、可见按钮无 <44px；桌面 1280 双列。
- 共享 SSE helper 移到 `src/games/shared/game-sse-sync.ts`；`demo-quick` 旧路径保留 re-export，避免破坏既有测试。
- 真实验收证据 `docs/verification/t-072-073-coop-web-acceptance.md`；未部署/commit；play 仍 404。

## T-075 反馈入口 UI

- `/feedback` 玩家表单：类型 BUG/IDEA/OTHER、正文 10–1000、游客可用、自动带对局上下文；成功/错误/限流态；375 无溢出。
- 入口：`/rooms` 大厅、`CoopOutcome`、`DemoQuickBoard` 结算“反馈这局”。
- `/admin/feedback`：ADMIN+TOTP 只读列表、时间倒序、cursor 分页；不做回复/状态/统计。
- 375 实测：表单 `scrollWidth=360`；管理员列表长邮箱需 `break-all`，修复后 375；无 <44px 按钮。
- 证据 `docs/verification/t-075-feedback-entry.md`；未部署/commit。

## 已知待办（来自团队盘点）

- P4-3 可观测性只读盘点完成，UI 侧暂无强制项。
- P4-4 play 反代/SSE/重启验证未做；UI 不能替代该验收。
- 生产管理员 TOTP 绑定验收未完成。
- T-014 SSE 盘点：客户端方案 A 已由 T-024 完成；SSE-01（Session 撤销/过期不断开）与 SSE-03（建连 TOCTOU）仍需服务端方案 B，触及 P4-2 冻结范围，需批准。
- T-016/P1-A 连接与反馈已完成，等待 A 验收；T-018/P1-B loading 已完成，等待 B 验收；T-039 游客昵称提示已完成，等待 T-038 最终验收；T-019/P1-D 首页文案已完成，等待 D 验收；T-040/P1-C1、T-041/P1-C2、T-042/P1-C3、T-043/P1-C4 已完成；T-044/T-045 结算修复与体验巡查已完成；T-047/T-048/T-049/T-050/T-053 已完成；T-054/T-055 E 排版与 44px 已完成；T-058 rematch 方案/T-059 快速开局已完成；T-063 rematch UI 已完成，等待平台端点集成验收。

## 踩过的坑

- Next 16 动态路由参数是 Promise：`const { id } = await params`。
- 375px 下长昵称、房间码、错误提示容易溢出；用 `min-w-0` / `break-words`。
- 颜色对比度不能只看视觉；用工具或计算确认。
- `prefers-reduced-motion` 要同时处理 CSS 动画和 JS 滚动。
- React ESLint `react-hooks/set-state-in-effect` 禁止在 effect 主体同步 setState；初始化状态重置放进异步 IIFE，或只改 ref。
- EventSource 的 `onerror` 不等于“正在重连”：先看 `readyState`；CLOSED 是致命错误，CONNECTING 才是浏览器自动重连。
- `navigator.onLine` 只表示浏览器认为有网络，不保证服务端可达；离线横幅不等于“服务端一定请求失败”。
- React ESLint 不允许在 effect 主体同步 setState；SSE 重连/离线处理应把状态更新放在事件回调或异步 IIFE 中。
- Windows 上 `npm run build` 若报 `EPERM unlink .next/standalone/.../better_sqlite3.node`，先检查是否有本地 `start-standalone` 进程在运行并锁定 standalone；这不是代码错误，停止该本地进程后再构建（需用户授权，不要误杀其他窗口服务）。

## 变更记录

- 2026-11-26 初始化；从 `team/ui` 拆出游局 UI 职责。
- 2026-11-26 T-024：客户端重连对账、版本/删除单调守卫、SSE 错误分类；新增纯函数 helper 与 9 项测试。
- 2026-11-27 T-016/P1-A：网络离线、连接说明、手动确认、写超时与“结果未知”；测试 12 项。
- 2026-11-27 T-018/P1-B：6 个动态路由 loading.tsx 静态骨架；未改数据/鉴权/业务。
- 2026-11-27 T-039：游客 `nameUpdated:false` 时 `/rooms?notice=guest-name-unsaved` 提示；不改 Session/权限。
- 2026-11-27 T-019：首页移除 P1/P2/P3/计划中/技术状态与 dev 入口；玩家向文案，仅保留 `/rooms` 导航。
- 2026-11-27 T-040/C1：认证/管理 label、alert、aria-pressed、复制 status、44px 模式切换、移除 outline-none；未改 token。
- 2026-11-27 T-041/C2：房间聊天/select 可访问名称、错误 alert、复制 status、rooms 44px、移除 outline-none；对比度 4.90/4.94。
- 2026-11-27 T-042/C3：游戏 error/actionUncertain alert 去重、刷新确认/返回房间 44px；未改规则/动作逻辑。
- 2026-11-27 T-043/C4：danger/5 对比度 4.734:1、统一品牌金焦点、结算/最新揭晓 status；未改 token/业务。
- 2026-11-27 T-044：结束态隐藏本轮出牌、结算 gameFinished 兜底；T-045 巡查无剩余 P0，P1 为房间游戏列表失败静默。
- 2026-11-27 T-047/T-048/T-049/T-050/T-053：房间列表重试、房间 P2、共享焦点常量、对比度采样、E 排版盘点。
- 2026-11-27 T-054/T-055：E1–E3 字号/字重/serif 实施、独立控件 44px；lint/typecheck 通过，未跑全量。
- 2026-11-27 T-058/T-059：rematch 方案（未实施平台）；快速开局调用现有 POST /api/rooms。
- 2026-11-27 T-063：rematch UI（房主按钮/非房主等待/结算返回入口）；lint/typecheck 通过，未跑全量。
- 2026-11-27 T-069：2p 本地原型（`tools/coop-prototype/**`）；17 项规则自测、局部 ESLint、Chromium smoke、375px/keyboard/四态/对比度验证；真人试玩待 T-070。
- 2026-11-28 T-073：2p《共谋》正式 Web UI；真实双人房间/开局/SSE/结算/rematch、375/桌面、无溢出、按钮 44px；T-074 安全专项 4/4；全量 verify 56/308；证据 `docs/verification/t-072-073-coop-web-acceptance.md`、`t-074-coop-multiplayer-security.md`。
- 2026-11-28 T-075 反馈入口：`/feedback` + `/admin/feedback` + 大厅/结算入口；3/3；全量 verify 57/311；375/桌面；证据 `docs/verification/t-075-feedback-entry.md`。T-075 本地部分 DONE；T-076 生产上线门禁 BLOCKED。
