# 《日之地酒馆》上线验证

- 日期：2026-12-08
- 版本：`youju:0.4.0`
- 规则：`docs/rules/hinoti-tavern.md`（stateVersion 2）
- 实现：`src/games/hinoti-tavern/**`

## 内容

- 2–4 人、5 日异步剧情；复用同时行动引擎，全员提交后统一结算。
- 每天：酒馆日报 → 私人行动 → 团队投票（前往东区/留在酒馆）。
- 7 种行动：调查、美禄、水织、希耶儿、休息、打工、分享情报。
- 个人关系（美禄/水织/希耶儿）独立，不与其他玩家争夺。
- 4 种秘密目标：探索者、调查者、守护者、经营者。
- 第 5 天公开团队真相与个人目标；允许多人同时完成。
- 角色行动先进入 5 日连续场景，两个回应二选一；选择写入 `sceneChoices`，第 2 天起场景会引用上一次回应。
- 连续 2 次更亲近的回应会解锁第 5 天专属温暖场景；关系/目标/团队结局共同决定后日谈。
- 第 5 天使用独立终幕页：三种结局标题、团队后日谈、个人后日谈、三人关系卡、秘密目标与再玩入口。
- 引导改为角色叙事开场（酒馆 → 你是谁 → 每天怎么过 → 第五夜），不再先讲规则。
- 立绘：美禄、水织、索尔希艾拉、希耶儿均为正式 AI 立绘；UI 使用 768px WebP 与 256px 缩略图，原 PNG 保留。
- 状态版本：v1 存档读取时自动迁移为 v2，空 `sceneChoices`，不改变资源/关系/历史/结局。
- 外部复审：`docs/reviews/bishoujo-tavern-2026-12-07/round-2-response.md`；结论为转真实玩家验证，不继续加功能。

## 测试

```text
npm.cmd run verify      # 通过
npm.cmd run lint        # 0 errors（9 warnings：既有 docs/reviews 脚本 + <img>）
npm.cmd run test        # 74 files / 408 tests passed
npm.cmd run build       # 通过
```

新增/覆盖：

- `tests/unit/hinoti-tavern.test.ts`：创建、单日结算、角色场景选择、连续场景记忆、第 5 天温暖分支、v1→v2 迁移、投影隐藏、5 日结束、100 seeds 确定性、4 人 5 日。
- `tests/integration/hinoti-tavern.test.ts`：2 人开局、第一日同时提交、第二日、跑完 5 日、Game FINISHED。

## 本地 UI 烟测（standalone）

两个独立浏览器上下文、两个游客：

- 创建 2 人房间，选择《日之地酒馆》并开局；
- 新引导显示美禄开场，可跳过；
- 第 1 天分别进入美禄/水织场景，选择回应后提交；
- 第 2 天场景出现「她给你留了上次你喝过的那种茶」与「第 1 天，你选择的是……」；
- 连续 4 天选择美禄亲近回应，第 5 天进入「最后一杯茶，给你留的」；
- 结算后进入独立终幕页，显示三人关系卡、个人后日谈与再玩入口；
- 390px 无横向溢出，console 无 error。

截图：

- `.playwright-mcp/hinoti-040-intro.png`
- `.playwright-mcp/hinoti-040-board.png`
- `.playwright-mcp/hinoti-040-scene-mira.png`
- `.playwright-mcp/hinoti-040-scene-day2.png`
- `.playwright-mcp/hinoti-040-scene-warm.png`
- `.playwright-mcp/hinoti-040-ending-new.png`
- `.playwright-mcp/hinoti-040-ending-mobile.png`
- `.playwright-mcp/hinoti-040-mobile-scene.png`

## 生产验证

`youju:0.4.0` 部署完成：

```text
IMAGE=youju:0.4.0
HEALTH=healthy
PLAY=200
ROOT=200
HEALTH_PUBLIC=404
MIRA=200
SHIEL=200
SHIEL_THUMB=200
```

生产双上下文烟测：

- 两个游客创建/加入 2 人房间，默认选择《日之地酒馆》并开局；
- 希耶儿场景立绘 700×1050 WebP 正常加载，关系/选项/返回按钮可用；
- 双方连续 5 天提交行动，生产环境进入独立终幕页（真相，但有人空手而归）；
- 终幕页三人立绘、团队后日谈、个人后日谈、秘密目标与再玩入口正常；
- 390px 无横向溢出，console 无 error；
- 截图：`.playwright-mcp/hinoti-040-production-scene.png`、`hinoti-040-production-ending.png`、`hinoti-040-production-ending-mobile.png`。

## 未验证

- 真实 4 人 5 日长局与中途缺席；
- 真实玩家对角色偏好、主动再开一局的观察；
- 视觉原型 `public/games/hinoti-tavern/preview.html` 只是设计稿，不是游戏入口。
