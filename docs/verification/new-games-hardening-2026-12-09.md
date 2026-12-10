# 四款新游戏收口验证

- 日期：2026-12-09
- 性质：不新增第五款；对《四子棋》《黑白棋》《翻色棋》《炮术》做幂等与显示收口
- 决策：GPT 独立评审建议 C——停止扩游戏，先验证真实玩家、稳定性和总榜正确性

## 本次改了什么

- 新增 `tests/integration/new-games-idempotency.test.ts`：
  - 同一 `actionId` 对四款新游戏重复提交，第二次返回 `idempotent: true`；
  - revision、棋盘/棋子/HP 等投影状态不重复推进；
  - 覆盖 `connect-four`、`reversi`、`ataxx`、`artillery`。
- 修正炮术完成态射击数显示，避免显示“第 13 / 12 发”。
- 修正总榜并列胜者计分：旧《落槌》《同步》用多个 `winnerSeats` 表示并列第一时，之前每个并列者都按 3 分胜场计算；现在并列者各 1 分、记平局，非并列者记负。
- 修正认输结果页：黑白棋、翻色棋、炮术在对手认输时，Game 已写 `outcome.winnerSeats` 但游戏 state 没回写 winner，页面之前会误显示平局。现在四款游戏统一用 `resolveWinnerSeat(s)` 先信投影、再用 outcome 兜底，并新增单元测试。
- `GameViewPayload` 新增归一化 `winnerSeats`，API 直接返回 outcome 的胜者座位；四款游戏 UI 优先使用该字段，不再各自解析原始 outcome。
- 四子棋/翻色棋棋子加座位数字（1–4），色弱玩家不再只靠颜色区分；翻色棋 4 色仍保留颜色和数字双编码。
- 修正 `/me` 对局历史：平局之前显示为“失败”，并列第一之前显示为“胜利”；现在都显示“平局”，与总榜的 DRAW/1 分语义一致。
- 修正 3–4 人部分并列：翻色棋/炮术只有前两名并列、后两名落后时，之前会置空 `winnerSeats` 被总榜当成全员平局，落后玩家也拿 1 分。现在并列第一各 1 分、其余记负；只有全员同分才是真平局。结果页会显示“A、B 并列第一”。
- 四个新对局页只在标签页可见时轮询，隐藏时停止请求，减少 2GB 服务器的无效 GET/SQLite 读。
- 未新增游戏、未新增排行榜体系、未引入 Redis/队列/WebSocket。

## 验证

```text
npm.cmd run verify
lint      0 errors / 9 既有 warnings
typecheck passed
test      87 files / 501 tests passed
build     passed（5 个既有 media tracing warnings）
```

## 仍未验证

- 4 人真实浏览器已做首屏烟测（翻色棋 4 色/49 格、炮术 4 坦克/24 发），但未完整跑完一局 4 人长局。
- 炮术 4 人 375px 截图：`.playwright-mcp/artillery-4p-mobile.png`。
- 生产真实注册玩家对局与真实 iPhone/Safari。
- 总榜在几千局以上的聚合性能。
- 生产部署仍为 `youju:0.8.1`，本次未构建/推送/部署，无迁移。

## 下一步建议

1. 用真实注册玩家完整玩一遍四款新游戏，记录断线、刷新、重复点击、平局和总榜变化。
2. 观察总榜是否被练习局/游客/取消局污染；当前规则已排除，但仍需真实数据。
3. 若真实反馈证明跑酷值得做，再单独立项；不要先做独立竞速榜。
