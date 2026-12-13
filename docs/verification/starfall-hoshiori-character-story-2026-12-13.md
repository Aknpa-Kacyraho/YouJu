# 星织角色专属剧情实现验证（2026-12-13）

> 范围：星织《星海的彼端》五幕重写、角色剧情档案、永久回看、好感解锁与首通奖励。
> 关联设计：`docs/design/starfall-hoshiori-character-story.md`

## 0. 文风重写记录（同日，两轮 GPT 评审）

第一版上线后用户指出“文风问题是重中之重”，并明确“还没读完就感到 AI 味”。随后把第一幕全文交给 ChatGPT 做两轮逐段评审。

### 第一轮结论

GPT 判断“有比较明显的 AI 味”，核心不是文笔差，而是**文本太知道自己想表达什么**：

- 每个动作都有叙事意义，几乎没有无意义的生活行为。
- 对话像共同完成一份人物设定说明书。
- 人物太擅长把心理状态概括成简洁句子。
- 同一主题被反复表达；叙述者经常替读者解释情绪。
- 结尾过于工整，几乎每节都在等一个可摘抄的句子。

它点名的具体句子包括：

- “有些话接得太快，反而像在替她总结。”
- “但他不是因为落石走的。”
- “不然明天就忘了自己看见过。”
- “没有说好，也没有说不好。”
- “像在等一场不会来的雨。”
- “可能是你挪了灯……也可能都不是。”

### 第一轮后的改法

第一幕彻底重写，不是润色：

- 团长上来收账本，星织躲在屋顶是为了躲可可的“鱼还在动”，不是专门等团长。
- 星织给将熄的小星取名又划掉；把纸垫在账本下面；写字把“提灯”写成“灯笼”；解释能力时说不清，直接放弃。
- 团长会忘月报、被莉西亚念、吐槽账本字丑；不是采访者。
- 结尾用月报被退回、屋顶漏水接盆、石子被莉西亚收走收束，不做天气反转金句。

### 第二轮结论

GPT 判断“方向对了”，团长采访者问题明显改善，星织句句有意义的问题明显改善，生活行为明显增加，AI 式金句大幅减少。但仍有 5 处：

1. 团长在“下次写一半”段落给出了过于正确的主题答案。
2. 星织仍有“你的账本我抄不来”“想起来就写得慢一点”这类角色文案句。
3. 过去委托事件仍是“提问—回答—追问”的信息揭露。
4. “忘了”太像临时安排的可爱反应。
5. 结尾石子问答过分工整。

### 第二轮后的修改

- “下次写一半”改为团长给出不成熟但实际的建议：“别把整页撕了。”
- 星织台词改成“我的还能重新写。你的不行。”“我以后会多看两遍。……所以要看三遍。”
- 委托事件改为星织主动说出关键信息，减少团长连续追问。
- “忘了”改为“不告诉你 / 那就更不能告诉你了”。
- 石子结尾改为“这块先放你这儿 / 明天再说”，并让莉西亚顺手拿走、星织再收回来。
- 其余四幕同步删除最明显的主题句与心理辅导：`我的记录可以等。公会的路不能`、`空白又不丢人`、`没有决定，也不等于没有进展`、`失败是结果`、`客户走了，路还在` 等。

### 第二版（生活化重写）保留的内容

- 五幕全部重写，拆分为 `src/story/model.ts` + `hoshiori-act1.ts` 至 `act5.ts`。
- 叙述改为近距离第三人称，增加感官、动作、天气、食物、账本等生活细节。
- 星织台词减量；沉默和动作承担情绪；每幕金句控制在 1–2 句。
- 团长允许吐槽、犹豫和直接行动；配角有各自的声音与生活。
- 替换重复的“看了一眼”“嗯。”等高频动作；保留少量作为角色特征。

## 0.1 其他角色短事件 v2（同日）

用户要求：非 UR 角色的剧情也不能水，可以不多，但要写好。按星织确认过的文风标准重写五段好感 60 短事件：

| 角色 | 新标题 | 具体事件 |
|---|---|---|
| 莉西亚 | 没有寄出的信 | 抽屉里攒着写给前任会长的信，全是公会琐事；结尾把信放回、麻绳打结，不再用便条呼应椅子 |
| 诺艾尔 | 维护记录 | 记录里写着“咖啡放凉也会喝完”“锅底三处新划痕”“右靴鞋跟需固定”；她替团长处理墨水污渍，问还有没有别的东西要擦 |
| 可可 | 第一锅汤 | 把盐当糖，咸汤加水加土豆补救；莉西亚去倒水、菲娜挑土豆、诺艾尔指出糊底；最后她自己坐着吃，承认“咸”，没有糖和纸条 |
| 菲娜 | 不值钱的东西 | 上锁铁箱里全是旧地图、断剑、第一笔佣金、可能是马牙的“龙牙”；铜币的回忆是“老板少给三枚，我追了他两条街” |
| 伊芙琳 | 错误的星图 | 预测下雨失败，错误预测用红笔圈着写偏差原因；菲娜因牛迟到，她添了一个“牛”；结尾在擦“牛”字下面的墨迹 |

写作标准：具体事件、生活细节、角色主动行为、每段最多一句接近主题的台词、结尾用生活动作收束。星织不再使用短事件系统，继续使用五幕专属剧情。

随后把五段交给 ChatGPT 评审。GPT 判断：五段都不算水，但“小物件 + 小动作 + 一句俏皮话收尾”的模板重复；排序为菲娜 > 莉西亚 > 伊芙琳 > 诺艾尔 > 可可，可可最像“AI 写的可爱角色”。已按它的具体意见修改上述五处，重点是可可重写后半段、诺艾尔记录具体化、菲娜和伊芙琳删掉主题句。


- `apps/starfall-game-core/src/story/model.ts`（新增，类型与写作辅助）
- `apps/starfall-game-core/src/story/hoshiori-act1.ts` 至 `hoshiori-act5.ts`（新增，五幕文本）
- `apps/starfall-game-core/src/story-arcs.ts`（注册与组合）
- `apps/starfall-game-core/src/types.ts`（`characterStories` 存档字段）
- `apps/starfall-game-core/src/economy.ts`（解锁、完成、奖励、幂等）
- `apps/starfall-game-core/src/actions.ts`（`characterStory.completeAct`）
- `apps/starfall-game-core/src/content.ts`（导出剧情数据）
- `apps/starfall-game-core/test/character-story.test.ts`（新增 13 项测试）
- `apps/starfall-server/game-core.mjs`（由 game-core build 生成）
- `apps/starfall-guild/src/components/CharacterStoryModal.tsx`（新增档案 + 播放器）
- `apps/starfall-guild/src/App.tsx`（角色详情/卡池入口、完成动作）
- `apps/starfall-guild/src/components/GachaPanel.tsx`（限定池剧情入口）
- `apps/starfall-guild/src/components/GuildReview.tsx`（星织剧情进度）
- 文档：`starfall-hoshiori-character-story.md`，并更新旧剧情/运营/角色短事件说明

## 2. 命令与结果

| 命令 | 工作目录 | 结果 |
|---|---|---|
| `npm.cmd run typecheck` | `apps/starfall-game-core` | 通过 |
| `npm.cmd run test` | `apps/starfall-game-core` | 3 个测试文件，24 项通过 |
| `npm.cmd run build` | `apps/starfall-game-core` | 通过，`game-core.mjs` 231.8 KB |
| `npx.cmd tsc --noEmit` | `apps/starfall-guild` | 通过 |
| `npm.cmd run test` | `apps/starfall-guild` | 2 个测试文件，64 项通过 |
| `npm.cmd run build` | `apps/starfall-guild` | 通过，dist 468.95 KB JS |
| `npm.cmd run test:game` | `apps/starfall-server` | game-store / game-api 通过 |

## 3. 浏览器实测

> 以下为旧“剧场式播放器”的第一版实测记录。2026-12-13 晚间已改为章节阅读器，新实测见第 6 节。

本地 Vite（`127.0.0.1:5173`），临时导入含星织的存档，验证：

- 角色详情显示「角色专属剧情 · 永久开放 · 已完成 4/5 幕」。
- 档案页显示五幕列表、完成标记、锁定条件与首通奖励。
- 第五幕播放：场景标题、时间、立绘、旁白/角色名、继续按钮。
- 轻量互动与核心选择均显示 3 个选项；选择后播放对应回应与共通后续台词。
- 到达本幕结尾后可「完成本幕并领取首通奖励」；实测金币 1250 → 1270、星缘契约 320 → 322。
- 存档写入 `characterStories.hoshiori`：`completedActs` / `viewedActs` / `claimedActs` 五幕齐全，`choices` 记录两个选择。
- 返回档案后显示 5/5；重看已完成幕不再发奖。
- 375×812 视口下档案、选项、对话框均可操作；播放器标题与「目录」按钮可见。

说明：以上 UI 实测针对第一版文本与播放器结构；文风重写只替换了 `story/*.ts` 文本，播放器与数据结构未变，未重新逐幕通读新版全文。

修复的实测问题：

- 选项阶段底部误显示「本幕结束 / 完成本幕」→ 改为「选择后继续」。
- 到达结尾时只有返回按钮、无法结算 → 增加「完成本幕并领取首通奖励」。
- 375px 立绘遮挡标题与目录按钮 → 限制立绘高度并上移安全区。

## 4. 未验证

- 真机 iPhone/Safari 触控、滚动与安全区。
- 云端账号存档下的新动作（本地 `test:game` 已覆盖通用 action 路径，但未登录真实账号做 E2E）。
- 生产部署、`dist` 替换与 `game-core.mjs` 同步部署。
- 新场景背景、透明立绘、表情差分与 `story_01` 语音接入。
- 真实玩家对五幕文本的接受度。

## 5. 部署注意

- `apps/starfall-server/game-core.mjs` 必须与前端同批部署；不要手改生成物。
- 旧 `EVENT_STORIES` 与 `story.complete` / `story.claim` 动作保留兼容；星织卡池页不再显示旧五章入口。
- 旧存档无 `characterStories` 时按空进度读取，不会清空或回滚其他字段。
- 五幕总奖励与旧活动剧情一致（100 金币 + 2 星缘契约），未新增经济产出。

## 6. 2026-12-13 阅读器改版实测

改版原因与设计见 `docs/design/starfall-hoshiori-character-story.md` 第 8 节。旧播放器的逐句点击、居中竖版插画与单一背景不再使用，改为章首彩页 + 整幕连续滚动阅读。

代码：

- 新增 `apps/starfall-guild/src/components/StoryReader.tsx`（阅读器外壳、旁白/对白、场景分隔、滚动进度、回跳选择）。
- 重写 `CharacterStoryModal.tsx` 的阅读态；目录态保留。
- `EventStoryModal.tsx`、`ShortStoryModal.tsx` 复用阅读器；`App.tsx` 的好感短事件改为 `ShortStoryModal`。
- `index.css` 增加阅读进度/滚动在 `prefers-reduced-motion` 下的关闭规则。

命令与结果：

| 命令 | 工作目录 | 结果 |
|---|---|---|
| `npx.cmd tsc --noEmit` | `apps/starfall-guild` | 通过 |
| `npm.cmd run build` | `apps/starfall-guild` | 通过，dist JS 487.95 KB / gzip 150.34 KB；CSS 85.35 KB / gzip 12.83 KB |
| `npm.cmd run test` | `apps/starfall-guild` | 3 个测试文件，70 项通过 |

浏览器实测（本地 Vite，`localhost:5173`，桌面 1897×896 + 375×812 触控模拟）：

- 卡池限定池 → 星织专属剧情 → 试读第一幕：章首彩页、标题/幕次/场景、连续正文正常。
- 连续旁白已合并为段落；对白显示为「星织：……」，场景切换显示细线分隔。
- 阅读进度条随滚动更新；顶部返回/页首「跳过并结算」可用。
- 轻量互动与核心选择均内嵌正文；选择后按钮保持可见并高亮，回应与共通后续接排，`aria-live` 提示已记录。
- 未完成核心选择时，文末只显示「回到核心选择」；完成核心、未完成日常互动时，显示「回到日常互动」+「完成本幕并领取首通奖励」。
- 完成第一幕后金币 1250 → 1270；存档写入 `characterStories.hoshiori` 的 `completedActs` / `viewedActs` / `claimedActs` / `choices`。
- 返回目录显示 1/5；重看已完成幕显示「本幕已完成 · 不重复发放奖励」。
- 好感 60 的莉西亚角色事件使用同一阅读器，章首彩页与正文排版一致。
- 375px：正文 15px、行高 1.9、按钮高度 ≥48px；无横向滚动；顶栏与返回按钮可见。
- 键盘：阅读器打开后焦点进入正文滚动区；Tab/Shift+Tab 在「返回/关闭」「正文」「文末按钮」之间循环，不逃出对话框；Esc 关闭后焦点回到打开它的按钮（好感事件、卡池剧情入口均验证）。
- 修复了 App 层焦点陷阱的可见性判断：固定定位弹窗的 `offsetParent` 为 `null`，旧判断会把所有弹窗过滤掉；改为 `getClientRects().length > 0` 后 Tab 陷阱生效。

未验证：

- 活动剧情 `EventStoryModal` 当前没有入口，只做了 typecheck/build 覆盖，未做浏览器实测。
- 真机 iPhone/Safari 的软键盘、动态地址栏与安全区。
- 不同角色 `stage` 图在章首 `50% 16%` 裁切下的构图是否都合适。
- 生产部署：本次只改 `starfall-guild` 前端，不涉及 `game-core` / `starfall-server`；部署时只需替换 `dist`，但仍需按发布流程打 tag、跑发布包校验并留回滚资产。

独立评审：

- `docs/reviews/starfall-story-reader/packet-round1.md`（评审包）
- `docs/reviews/starfall-story-reader/round-1-response.md`（ChatGPT 原始回复）
- 评审结论：方向成立；已按评审修复滚动进度触发、选项/结算语义、旁白成段、焦点与 reduced motion 相关问题。评审不是发布门禁，真实玩家反馈仍待收集。
