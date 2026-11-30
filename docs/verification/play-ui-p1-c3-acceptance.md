# 游局 UI P1-C3 游戏无障碍验收

> 日期：2026-11-27
> 结论：**C3 通过；C4 未做。**
> 边界：仅游戏 UI；未改规则/API/SSE/权限/业务；未改 globals.css 危险色、首页、根级错误页；未部署、未 commit；play 仍 404。

## 1. 修改文件

- `src/games/demo-quick/ui/DemoQuickBoard.tsx`
- `src/app/games/[gameId]/page.tsx` 无需改动

## 2. 无障碍改动

- **错误与结果未知**
  - `error` 横幅：`role="alert"` + `aria-atomic="true"`，仅在 `error && !actionUncertain` 时渲染。
  - `actionUncertain` 横幅：`role="alert"` + `aria-atomic="true"`。
  - 出牌 catch 仍同时设置同一文案，但普通 error 在不确定态下不渲染，避免两个 live region 重复播报；“刷新确认”入口保留。
- **可访问名称**
  - 手牌按钮保留 `aria-label="打出 X 点"`；刷新/刷新确认/返回房间均有可见文本名称。
- **触控**
  - 「刷新确认」`min-h-10` → `min-h-11`（44px）。
  - 「← 返回房间」`inline-flex min-h-11 items-center`（44px）。
  - 手牌 96px、刷新 44px 不变。
- **焦点**
  - 未新增 `outline-none`；沿用全局 `:focus-visible` 2px outline + 3px offset。
- **不加噪音**
  - 未给“等待 X 出牌”或连接 pill 加 live region；A 批次离线/连接问题 `role="status"` 保持。

## 3. 测试

`npm run verify`：**通过**，退出码 0（51 文件 / 273 项 + build + standalone）。

## 4. 浏览器验收（真实 4 人局）

临时库 `.tmp/preview-c3.db`，端口 3113；房主 + 3 个独立 Cookie 会话游客，房间 `W28DZ4RB`，4/4 开局进入 `/games/cmwysjorz0005iwsdee9pi39l`。

| 项 | 结果 |
|---|---|
| 手牌按钮 | 3 张均 96px，`aria-label="打出 8/5/3 点"` |
| 刷新 / 返回房间 | 均 44px |
| 键盘焦点 | 返回房间、刷新、手牌均 `:focus-visible`；2px + 3px offset |
| error alert | 拦截 GET 游戏投影返回 500；仅 1 个 `role=alert`，文本“刷新失败测试…”，`aria-atomic=true` |
| 结果未知 alert | 拦截 POST actions 抛网络错误；仅 1 个 `role=alert`，文本“出牌结果未知…”，无重复 error 横幅；手牌全部禁用 |
| 刷新确认 | 44px；点击后 alert 清除、手牌恢复可用 |
| 真实出牌 | 打出 8 点成功；显示“你本轮已出暗牌 8 点”，1/4 人已出，无 alert |
| 375px | 无横向溢出 |
| 1440px | 无横向溢出 |

截图：

- `docs/verification/play-ui-c3-375.png`
- `docs/verification/play-ui-c3-375-uncertain.png`
- `docs/verification/play-ui-c3-1440.png`

## 5. 对比度

- error / actionUncertain 使用 `danger` + `danger/10` 覆盖 `canvas`，约 **4.90:1**，达到普通文本 4.5:1。
- C1 认证/管理卡片内 **4.45:1** 仍留 C4；未改 `--color-danger`。

## 6. 未覆盖 / 已知边界

- “出牌结果未知”通过合成网络失败触发；未在真实弱网下复现。
- 未完整打到三局结束，因此未复验结算/已揭晓区域的播报；这些区域本轮未改。
- 未用真实屏幕阅读器，只验证角色/属性、单条 alert 和焦点。
- 手牌焦点环颜色为 `ink`（浅灰），与品牌金不一致但清晰；统一留给 C4。
- 连接 pill 未加 live；异常连接仍由 A 批次 `role=status` 横幅承担。

## 7. 结论

C3 通过。C4（对比度/焦点收尾与抽查）待批准。
