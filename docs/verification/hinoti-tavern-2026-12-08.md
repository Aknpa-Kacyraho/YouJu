# 《日之地酒馆》上线验证

- 日期：2026-12-08
- 版本：`youju:0.3.0`
- 规则：`docs/rules/hinoti-tavern.md`
- 实现：`src/games/hinoti-tavern/**`

## 内容

- 2–4 人、5 日异步剧情；复用同时行动引擎，全员提交后统一结算。
- 每天：酒馆日报 → 私人行动 → 团队投票（前往东区/留在酒馆）。
- 7 种行动：调查、美禄、水织、希耶儿、休息、打工、分享情报。
- 个人关系（美禄/水织/希耶儿）独立，不与其他玩家争夺。
- 4 种秘密目标：探索者、调查者、守护者、经营者。
- 第 5 天公开团队真相与个人目标；允许多人同时完成。
- 立绘：美禄、水织、索尔希艾拉；希耶儿当前为矢量占位立绘。
- 每日私人行动有独立场景文本；角色行动先进入一段 5 日连续场景，两个回应二选一，影响关系与资源。
- 第 5 天结局包含团队后日谈、个人后日谈、关系与再玩入口。
- 结局按团队真相/个人目标/团队协作分为 4 种标题；个人后日谈根据最高关系角色生成。

## 测试

```text
npm.cmd run typecheck   # 通过
npm.cmd run lint        # 0 errors（6 warnings：既有 docs/reviews + <img>）
npm.cmd run test        # 74 files / 405 tests passed
npm.cmd run build       # 通过
```

新增：

- `tests/unit/hinoti-tavern.test.ts`：创建、单日结算、角色场景选择、投影隐藏、5 日结束、100 seeds 确定性、4 人 5 日。
- `tests/integration/hinoti-tavern.test.ts`：2 人开局、第一日同时提交、第二日、跑完 5 日、Game FINISHED。

## 生产 UI 烟测（本地 standalone）

两个独立浏览器上下文、两个游客：

- 创建 2 人房间，选择《日之地酒馆》并开局；
- 两个玩家跳过 5 日引导；
- 分别提交“调查东区”和“向美禄打听”，投票“前往东区”；
- 自动进入第 2 日，历史显示“团队投票：2 支持 / 0 反对”；
- 私密面板显示自己的秘密目标；
- 375px 无横向溢出；
- console 无 error。

截图：`.playwright-mcp/hinoti-tavern-game-desktop.png`、`hinoti-tavern-game-mobile.png`。

## 生产验证

`youju:0.3.0` 部署完成：

```text
IMAGE=youju:0.3.0
HEALTH=healthy
PLAY=200
ROOT=200
HEALTH_PUBLIC=404
MIRA=200
SHIEL=200
PREVIEW=200
```

生产双上下文烟测：

- 两个游客创建/加入 2 人房间；
- 默认选择《日之地酒馆》并开局；
- 跳过引导；
- 双方提交第 1 日行动后进入第 2 日；
- console 无 error；
- 截图：`.playwright-mcp/hinoti-production-day2.png`。

## 未验证

- 真实 4 人 5 日长局与中途缺席；
- 希耶儿当前是矢量占位立绘，正式 AI 立绘待补；
- 视觉原型 `public/games/hinoti-tavern/preview.html` 只是设计稿，不是游戏入口。
