# 产品体验 2 最终验收（T-047～T-053）

> 日期：2026-11-27
> 结论：**T-047～T-053 全部完成；C1～C4 无回归；E 排版规范已定、盘点完成，实施待批准。**
> 边界：未改 `src/app/site/**` 其他页面、`globals.css`、共享 token、根级 `error.tsx`/`not-found.tsx`、游局 API/规则/SSE/权限；未部署、未连 VPS、未 commit/push；play 仍 404。

## 1. 改动文件

| 文件 | 任务 | 改动 |
|---|---|---|
| `src/components/rooms/RoomLobby.tsx` | T-047/T-048 | 游戏列表 loading/error/retry；长名换行；超上限文案；返回/加载更早 44px |
| `src/components/focus-ring.ts` | T-049 | 新增统一 `FOCUS_RING` |
| `EnterForm` / `RegisterForm` / `AdminSecurityPanel` / `RoomForms` / `RoomLobby` / `DemoQuickBoard` | T-049 | 改为 import 共享焦点常量 |
| `src/app/site/error.tsx` | T-051 | 个人站独立错误页；Next 16 `retry` prop |
| `docs/design/DESIGN-SYSTEM.md` | T-052 | 正文 15px、标题层级、serif 边界、20/32 留白、44px 例外 |
| `docs/decisions/e-typography-and-touch-spec.md` | T-052 | E 规范决策记录 |
| `docs/verification/e-typography-inventory.md` | T-053 | E 只读盘点，未实施 |

未改：`globals.css`、`--color-danger`/`--color-success`、根级错误页、首页、API、规则、SSE、权限、数据库。

## 2. 浏览器验收

### T-047 游戏列表失败 / 重试

- 拦截 `/api/games` 返回 500：显示单条 `role=alert`“游戏列表加载失败。”+ 44px“重试”。
- 失败时**不显示**“暂无可用的快速游戏”，避免把失败伪装成空态。
- 恢复请求后点击“重试”：alert 消失，开始游戏按钮恢复；375 无横向溢出。

截图：`t-047-games-failed-375.png`、`t-047-games-retried-375.png`。

### T-048 房间 P2

- 30 字长房间名：375px `h1` 宽度=scrollWidth=320，整页无横向溢出；1440 正常。
- 顶部“← 房间入口”44px；聊天“加载更早”按代码统一 44px（当前无分页消息，未触发）。
- 人数超上限文案为静态代码核对：`人数超过上限（最多 N 人）`；未在浏览器构造 7 人房（游客限流），留作残余验证。
- 截图：`t-048-long-room-375.png`、`t-048-long-room-1440.png`。

### T-049 焦点常量

- `src/components/focus-ring.ts` 为唯一来源；六组件不再重复硬编码。
- C1 `/enter`：模式按钮、昵称输入、提交按钮焦点立即且稳定为品牌金 2px + 3px。
- C2 房间：返回、复制、离开、关闭、聊天输入均为品牌金 2px + 3px。
- C3 依赖同一常量，C4 已实测手牌/刷新/确认；本批无行为变化。
- 无新增 `outline-none`；鼠标点击不出现焦点环。

### T-050 对比度

来源：`docs/verification/t-050-contrast-sampling.md`。

| 组合 | 对比度 |
|---|---|
| danger / `bg-danger/5` on surface | **4.734:1** |
| danger / `bg-danger/5` on canvas | **5.144:1** |
| success / `bg-success/15` on surface-raised | **4.700:1** |
| danger / `bg-danger/10` 关闭房间 on canvas | **4.897:1** |

全部 ≥4.5；未改 token。success 余量约 +0.20，后续改 token 必须重采样。

### T-051 个人站错误页

生产构建 + 临时故障注入（探针已删除）：

- 错误页在 `.hub-shell` 内，保留个人站 header/footer、深空背景、个人站标题。
- 无游局品牌金、无游局错误文案；`document.title = Kacyraho · Personal Digital Space`。
- “重试”与“回到首页”均 44×44；焦点为个人站紫色 2px + 3px。
- 375 / 1440 无横向溢出。
- Next 16.4.6 使用 `retry` prop；修正后点击“重试”可恢复客户端错误页，无 React #441。
- 截图：`t-051-site-error-375.png`、`t-051-site-error-1440.png`。

## 3. E 规范与盘点

- `DESIGN-SYSTEM.md` 已更新：游局正文 15px；h1 600、h2/卡片 500；serif 仅展示性标题；保留 20/32 留白；独立控件 44px、行内链接例外。
- `e-typography-inventory.md`：E1 页面壳层/标题、E2 房间/对局、E3 共享/残余；**未实施任何字号/字体/间距改动**。
- 个人站排版保持 v1，不跟随 E。

## 4. 验证

- 最终 `npm run verify`：**51 文件 / 273 项**，退出码 0（lint/typecheck/test/build + standalone）。
- 删除探针后清理了 stale `.next/types`/`.next/dev/types`，最终 build 不含探针。
- 临时库、预览进程、探针目录、临时脚本均已清理。

## 5. 未解决 / 真实限制

1. **共享根级 `src/app/error.tsx` 仍用旧 `reset`**：Next 16 已改为 `retry`，若触发根级兜底错误，其“重试”按钮可能无效。用户明确未授权改共享根级错误页，本轮只记录；C-01 的 `site/error.tsx` 已修正。
2. **人数超上限文案**未在浏览器构造 7 人房（游客限流），仅代码核对。
3. **聊天“加载更早”44px** 未在真实分页消息下触发，仅代码/静态核对。
4. **`site/layout.tsx` 自身抛错**不能被 `site/error.tsx` 捕获，仍落根级错误页；这是错误边界层级限制。
5. **success 4.700:1 余量薄**；后续 token/透明度调整必须重采样。
6. **E 排版未实施**；盘点行号会随本批改动变化，实施前需重新定位。
7. 未用真实屏幕阅读器；只验证角色/属性、焦点与 375/1440。

## 6. 结论

产品体验 2 完成：房间失败/重试、长名/触控、焦点收敛、对比度采样、个人站错误页隔离、E 规范与盘点均已交付。C1～C4 无回归。E 实施待单独批准。
