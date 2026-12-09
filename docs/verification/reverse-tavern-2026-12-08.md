# 《逆页酒馆》第一切片验证

> 0.8.0 剧本重写与 0.8.1 第二轮打磨（2026-12-09）见 `docs/verification/reverse-tavern-2026-12-09.md`、`docs/reviews/reverse-tavern-2026-12-09/round-2-review.md`；本文保留 0.7.1 生产验证记录。

- 日期：2026-12-08
- 版本：`youju:0.7.1`
- 规则：`docs/rules/reverse-tavern.md`
- 实现：`src/games/reverse-tavern/**`
- 性质：原创 IP，公开版不沿用已出版原作的角色、地名、剧情与专有设定。

## 内容

- 2–4 人异步剧情，6 章第一卷；全员提交后自动进入下一章。
- 每日两个主动选择：
  - 选一名 NPC 进入私人场景，二选一回应；
  - 对公共事件投出一个立场，多数决定公共结果。
- 私人场景改变该玩家与角色的关系、私人记忆和私人线索；少数派在自己的记忆里留下“你当时主张……”的痕迹。
- 私人场景与角色卡显示“她记得的事”：按章节回看与该角色的历史选择；同角色再次互动时先显示上次的选择。
- 每日结算页/侧栏增加“房间留言”：每位玩家每天可留下 1 条最多 100 字的公开笔记，房间成员可见；下一章开始后旧章节留言只读，历史保留。
- 管理员每日对局列表：`/admin/games` 显示进行中的 daily 对局、章节、人数和房间码，可进入详情执行管理员结束。
- 公共选择影响下一章：上一章多数结果会改变下一章的开场正文和两名 NPC 的反应；不是三条独立主线，而是共同主线 + 条件化片段。
- 公共章节全员一致；其他玩家的私人记忆、关系、线索不进入投影。
- 四名原创 NPC：久世凛、雨宫澄、白石千景、早乙女律；雨宫澄的 TS/身份连续性作为主线谜团的一部分。
- 第 6 章结束进入终幕页：公共结果、个人后日谈、四名角色关系图、再玩入口。
- 全六章按日轻场景体重写：先场景与对话，后信息；短段落、潜台词、角色各自的声音；不再用功能说明替代叙事。
- 角色美术：四张原创矢量立绘（AI 图片额度用尽时的第一切片方案；后续替换为正式 AI 立绘）。
- 引导：首局显示世界/身份/四人介绍，可跳过；章节页提供前情提要、人物卡、私人记忆与线索档案。
- `lifecycle: "daily"`：不参与快速局自动清理；玩家不能认输；全员离线/无人行动不会结束对局；未全员提交时停在当前章节。

## 测试

```text
npm.cmd run verify      # 通过
npm.cmd run lint        # 0 errors（9 warnings：既有 docs/reviews 脚本 + 旧原型 <img>）
npm.cmd run test        # 76 files / 421 tests passed
npm.cmd run build       # 通过
```

新增覆盖：

- `tests/unit/reverse-tavern.test.ts`：创建、私人选择、关系/记忆/线索、平票规则、投影隔离、6 章结束、4 人第一轮。
- `tests/integration/reverse-tavern.test.ts`：2 人房间、daily 生命周期不自动清理、玩家认输 409、并发最终提交只结算一次、4 人完整 6 章、管理员结束 + 审计。
- `tests/integration/game-lifecycle.test.ts`：PERSISTENT 玩家不能认输、清理循环不结束长期对局。

## 本地 UI 烟测（standalone）

两个独立浏览器上下文、两个游客：

- 创建 2 人房间，默认选择《逆页酒馆》并开局；
- 首局引导显示世界/身份与四名角色；
- 第 1 章选择雨宫澄/久世凛的私人场景，提交不同公共立场；
- 第 2 章显示“昨天你们的选择”和各自的私人记忆、私人线索；
- 第 3 章显示少数派记忆；
- 第 4–6 章继续私人场景与公共选择；
- 第 6 章结算进入终幕，显示个人后日谈与四名角色关系；
- 四个独立账号完整跑完 6 章，终幕正常；切换到下一章自动回到页面顶部；
- 移动端可从章节页直接跳到「今日公共选择」；
- 390px 无横向溢出，console 无 error。

截图：

- `.playwright-mcp/reverse-050-board-final.png`
- `.playwright-mcp/reverse-050-chapter2.png`
- `.playwright-mcp/reverse-050-chapter3.png`
- `.playwright-mcp/reverse-050-ending.png`
- `.playwright-mcp/reverse-050-ending-mobile.png`

## 生产验证

`youju:0.7.1` 部署完成：

```text
IMAGE=youju:0.7.1
HEALTH=healthy
PLAY=200
ROOT=200
HEALTH_PUBLIC=404
```

生产双上下文烟测：

- `/api/games` 返回 `demo-quick / reverse-tavern / sync / auction`，`hinoti-tavern` 已从公开创建列表隐藏；
- 两个游客创建/加入 2 人房间，默认《逆页酒馆》；
- 第 1 章两人分别选择不同 NPC 与不同公共立场；
- 第 2 章正确显示公共结果、各自私人记忆和“她记得”的上章选择；
- 房间留言：A 保存后 B 能在房间内看到；移动端可编辑；
- 公共选择影响下一章：第 1 章多数选择「记录编号和字体」后，第 2 章开头出现对应的“记录被澄锁进地图柜”条件正文，并显示本房间最终选择；
- 四个独立账号在 local standalone 完整跑完 6 章，终幕正常；
- 完成 6 章进入终幕；
- 390px 无横向溢出，console 无 error；
- 截图：`.playwright-mcp/reverse-070-variant.png`、`reverse-070-four-player-ending.png`、`reverse-060-notes.png`、`reverse-060-notes-mobile.png`、`reverse-052-production-memory.png`。

## 未验证 / 后续

- 真实 3–4 人连续 6 章试玩；
- 正式 AI 角色立绘（当前为原创矢量立绘；AI 额度恢复后替换）；
- 管理员结束已由集成测试覆盖；尚未用真实管理员账号在生产 UI 实操；
- 第二卷及后续章节内容；
- 自由输入 RP 文本（不做，避免无 LLM 时假装能理解任意输入）。
