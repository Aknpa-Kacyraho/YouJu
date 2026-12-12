# 《星渡公会》生产部署记录（2026-12-12）

> 域名：https://starfall.kacyraho.site
> 形态：独立静态站 + 独立排行榜服务，不写游局数据库、不接游局房间制。

## 1. 架构

```text
Caddy (youju-caddy-1, 容器)
├── starfall.kacyraho.site
│   ├── /            -> starfall-web:80（caddy:2.11.9-alpine，静态 dist）
│   └── /api/*       -> starfall-api:8787（youju:0.9.17 镜像内 Node 26）
├── play.kacyraho.site -> app:3000（游局，不变）
└── kacyraho.site      -> app:3000（个人站，不变）
```

- 静态文件：`/opt/starfall/dist`（bind mount 到 `starfall-web:/srv`）。
- 排行榜数据：`/opt/starfall/data/leaderboard.json`（bind mount 到 `starfall-api:/data`）。
- 容器：`starfall-web`、`starfall-api`，均 `--restart unless-stopped`，网络 `youju_default`。
- DNS：`starfall.kacyraho.site A 106.55.31.152`。
- Caddy 配置：`/opt/youju/Caddyfile` 内 `starfall.kacyraho.site` 块；修改前有 `.bak-*` 备份。

## 2. 缓存

| 路径 | Cache-Control |
|---|---|
| `/` | `no-cache` |
| `/assets/*` | `public, max-age=31536000, immutable` |
| `/art/*` | `public, max-age=604800` |
| `/api/*` | 服务端 `no-store` |

## 3. 备份

- 脚本：`/opt/starfall/backup-leaderboard.sh`。
- cron：`30 3 * * * /opt/starfall/backup-leaderboard.sh`。
- 输出：`/opt/starfall/backups/leaderboard-YYYYMMDD.json`，保留 14 天。
- 恢复测试：提交测试分数 → 备份 → 删除数据 → 从备份恢复 → 排行榜显示测试玩家；测试后清空。

## 4. 部署步骤

```powershell
cd apps/starfall-guild
$env:VITE_STARFALL_API="https://starfall.kacyraho.site"
npm.cmd run build
# 构建后确认域名已打进 bundle，否则会静默进入单机模式
Select-String -Path "dist\assets\*.js" -Pattern "starfall.kacyraho.site" -SimpleMatch
# 打包 dist 为 POSIX zip（不能用 Compress-Archive，路径会变成反斜杠）
python -c "zipfile ..."
scp dist.zip ubuntu@106.55.31.152:/tmp/starfall-dist.zip
```

> `VITE_STARFALL_API` 是构建时变量，只在 `npm.cmd run build` 那一刻生效；漏掉不会报错，但排行榜会显示「单机模式」。本次已漏过一次并修复，后续部署必须检查 bundle 内包含域名。

```bash
sudo rm -rf /tmp/starfall-dist && mkdir -p /tmp/starfall-dist
unzip -q /tmp/starfall-dist.zip -d /tmp/starfall-dist
sudo rm -rf /opt/starfall/dist.bak-before-redo
sudo cp -r /opt/starfall/dist /opt/starfall/dist.bak-before-redo
sudo rm -rf /opt/starfall/dist/*
sudo cp -r /tmp/starfall-dist/* /opt/starfall/dist/
sudo chown -R ubuntu:ubuntu /opt/starfall/dist
```

> 不能 `mv` 整个 dist 目录：Docker bind mount 绑定 inode，替换目录容器仍看旧 inode；必须替换目录内容。

## 5. 验证

- `https://starfall.kacyraho.site/` 200，标题正确。
- 新角色图 200；星织/伊芙琳视频 200；`/api/health` 200。
- 缓存头：首页 no-cache、art 7 天、assets 1 年。
- 排行榜提交/查询/备份/恢复通过。
- 375×812 移动端角色页无横向滚动，主舞台/角色卡正常。

## 5.1 背景与移动端收尾（第二轮）

- 稀有度背景分级落地：
  - R：魔兽沿用公会角落场景；
  - SR：莉西亚 / 可可 / 诺艾尔共用 `common-sr` 接待大厅；
  - SSR：菲娜龙族宝库、伊芙琳星象台；
  - UR：星织云上星神殿。
- 六角色 main/stage/card 全部重新合成；莉西亚三张表情差分合成到同一 SR 背景。
- 星织 / 伊芙琳招募视频用新卡面重新渲染；修正伊芙琳半身取景和眼部特写裁切。
- 图片 URL 加 `?v=bg1`，避免 `/art` 7 天缓存返回旧图。
- 移动端：非「公会」页隐藏大立绘，抽卡页首屏直接看到单抽/十连；远征缺魔兽时增加「去招募」按钮。
- 主舞台加入「整理委托」按钮，核心点击不再需要滚到设施列表底部；表情 4.2 秒后自动回到常态。
- 主舞台「下一步行动」会按奖励类型自动滚动到新手目标/每日委托/图鉴/远征面板；图鉴奖励会自动切到魔兽筛选。
- 抽卡页把单抽/十连移到保底说明之前；SSR/UR 十连结果改用带背景的卡面，并按稀有度降序排列。
- 伊芙琳 5.2 秒视频改为详情页「角色 PV」；SSR 抽卡不再播角色专属动画，UR 星织保留招募动画。
- 导入存档增加覆盖确认；`prefers-reduced-motion` 关闭结果翻转、SSR 闪光、UR 爆发和表情淡入。
- 构建与测试：`npm.cmd run build` 通过，33 tests passed。
- 构建时必须设置 `VITE_STARFALL_API`；本次曾漏设导致线上排行榜显示单机模式，已重新构建并验证 bundle 内包含域名。
- 线上抽查：首页、抽卡页、远征页、角色页 375×812 无横向滚动；新背景图与视频 200；排行榜显示全服目标/昵称/周榜。

## 5.2 第三轮：成长闭环优化

- 新人手册从 4 个静态目标升级为 5 步可执行引导（购置 / 整理 / 招募 / 强化 / 首次远征），每步带「去完成」按钮；首次远征完成后才能领取 +20 契约 +500 金币。
- 远征新增收益预览：预计金币、勋章、材料、探索积分、星缘契约；预览与实际领取共用 `expeditionRewardPreview()`，新增单测保证两者一致。
- 全服周目标新增阶段奖励：星火 5,000 / 星潮 12,000 / 星海 20,000，奖励金币 + 契约 + 星缘；领取记录写入存档 `weeklyGoal`，跨周重置。新增 3 个单测。
- 抽卡结果页新增总结：新角色数、重复角色数 + 信物、距离 SSR/UR 保底；UR/SSR 十连结果卡面保持稀有度降序。
- UR 招募动画移动端重排：标题「UR / 角色名 / 称号」+ 16:9 影片框 + 台词，不再是上下大黑边；桌面端仍全屏。
- 存档新增 `profileId`，与排行榜匿名 UUID 绑定；存档弹窗显示档案 ID，导入另一份存档会切换排行榜身份并提示。
- 构建与测试：`npm.cmd run build` 通过，39 tests passed。
- 真实 UR 流程验证：用测试存档把大保底推到 119 抽，单抽触发 UR 星织；移动端演出、结果页、保底重置、角色入库均正常；测试后已恢复原存档。
- 十连结果验证：测试存档 100 契约十连，结果按 SR → R 排序，汇总显示「新角色 3 / 重复 7 / +70 信物 / 保底 30/90」；测试后恢复原存档。
- 周目标奖励验证：临时把测试周进度改为 6,000，确认星火可领取并实际发放 +200 金币 +2 契约 +2 星缘；测试后清空排行榜数据并恢复存档。
- 档案身份验证：导入 `profileId` 不同的存档后，排行榜 playerId 同步切换；再导入原存档后恢复原身份。
- 线上排行榜当前为空榜，等待真实玩家。

## 5.3 第四轮：存档安全、角色语言与远征策略

- 存档自动备份：最多 3 份，来源为每日自动/导入前/重置前/恢复前；`loadSave` 在主存档损坏时回退到最近备份；存档弹窗可查看备份摘要并恢复。
- 导入改为带摘要的确认：显示金币、契约、美少女数量、魔兽数量，并说明会自动备份、切换排行榜身份。
- 重置确认文案明确“清除本机进度并切换排行榜身份”，重置前自动备份。
- 六名角色加入独立语言档案：欢迎/日常/缺钱/招募/离线/高兴/受挫，共 7 类事件；同一事件不同角色说法不同。设计见 `docs/design/starfall-character-dialogue.md`。
- 每日委托未完成任务从「进行中」改为「去完成」，可直接执行整理/跳转招募、角色、设施。
- 远征新增「自动编队」：枚举已拥有美少女 × 魔兽组合，选出当前地点适配度最高的一队，只填充选择框，不自动出发；显示推荐评级。
- 新增单测：自动编队最佳队伍、无队伍返回空；构建 41 tests passed。
- 角色卡新增「可升星」徽标（信物足够时显示），与升星按钮联动。
- 分享封面：`public/art/og/starfall-og.webp`（1200×630），index.html 增加 OG/Twitter meta。
- 线上 QA：
  - 存档弹窗显示自动备份；整理委托使金币 1335→1340，恢复备份后回到 1335，恢复前备份保留。
  - 切换上阵角色为菲娜后，舞台台词变为「欢迎，团长。先买接待大厅。别问，问就是回报率。」；再切回莉西亚。
  - 远征自动编队把魔兽切换为阿鲁 + 蘑菇菇，推荐评级 A（当前拥有角色下）。
  - 每日委托「强化一次设施」的「去完成」把设施面板滚到视口顶部。
  - 莉西亚信物 20/20 时角色卡显示「可升星」。
  - OG 封面线上 200，哈希与本地一致。
  - 375px 无横向滚动，console 无错误。

## 5.4 第五轮：归来结算、抽卡续抽与可访问性

- 远征领取新增「远征归来」结算卡：地点、耗时、队长/魔兽头像、评级、金币/勋章/材料/探索积分/星缘逐项展示，并引用队长台词；toast 只作兜底。
- 修复抽卡结果「再抽一次」的货币判断 bug：旧代码只看招募契约，限定池 0 招募契约但 90 星缘时按钮会被误禁用；现在按当前卡池货币判断，并支持十连后「再来十连」。
- 好感度详情增加提升方式说明：整理委托、招募、远征归来都会提升，20/40/60/80/100 各一档奖励。
- 主要弹窗补充 `role="dialog"` / `aria-modal` / `aria-label`；Escape 可关闭远征结算、存档、角色详情、招募结果、离线报告；toast 加 `role="status"` / `aria-live`。
- 重置后自动回到「公会」页，避免新档停留在重置前的抽卡页。
- QA：
  - 构造已到期远征，领取后结算卡显示 A 级、莉西亚/阿鲁/蘑菇菇头像、+10 勋章、星辉木料 ×3、+90 探索积分与台词；测试后恢复存档并清空排行榜测试数据。
  - 限定池 0 招募契约 / 90 星缘时，单抽结果页「再抽一次 · 10 星缘契约」可点击；修复前会误禁用。
  - 全新存档：1200 金币 / 100 契约 / 320 星缘，首次十连必出 SSR 菲娜，购置接待大厅后新人手册 2/5；测试后恢复原存档。
  - 375px 无横向滚动，console 无错误。
- 构建 41 tests passed。

## 5.5 第六轮：小屏、资源说明、限定池结束与角色事件

- 320px 资源栏横向溢出修复：头部资源区允许换行；实测 320/375/430/568 横屏/768/1440 均无横向滚动。
- 新增「帮助 · 资源与规则」弹窗：金币/招募契约/星缘契约/勋章/材料/信物各自用途、来源，以及保底、限定池、存档规则；320px 下可滚动。
- 限定池生命周期：
  - `BannerDef.endsAt` 固定结束时间（首发 2027-01-02T23:59:59Z）。
  - 结束前显示剩余天数；结束后 Tab 显示「已结束」，入口替换为只读说明，星缘契约保留。
  - 用临时过去时间在本地 preview 验证结束态，之后恢复正式时间并重新构建部署。
- 六名角色各 1 段好感 60 专属短事件，约 300–450 字；阅读记录写入 `viewedStories`，可重看、不重复发数值奖励。
- QA：把莉西亚好感改为 60，详情出现「角色事件已解锁 · 没有寄出的信」；阅读后存档写入 `viewedStories`，返回详情显示「已记录 · 点击重看」；测试后恢复原存档。
- 可访问性：增加 Tab 焦点在顶层 `[role="dialog"]` 内循环；主要弹窗仍保留 aria-modal/Escape。
- 构建 41 tests passed；线上 200，排行榜空榜。

## 5.6 第七轮：长草期回顾、图片性能与焦点恢复

- 新增「公会回顾」弹窗：美少女/魔兽收集、好感事件阅读数、累计赚取、招募次数、好感总计、勋章/探索积分，以及 6 名角色逐人状态；可从帮助弹窗和限定池结束页打开。
- 角色卡改用 384×576 `cardThumb` 缩略图；列表图片加 `loading="lazy"` / `decoding="async"`；详情/抽卡结果继续用高清卡面。
- 弹窗焦点恢复：打开时记录触发按钮，全部弹窗关闭后焦点回到触发按钮；触发按钮已卸载时跳过。实测聚焦「帮助」→ 打开 → Escape，焦点回到「帮助」。
- 线上验证：角色页 6 张卡面请求均为 `*-card-thumb.webp`；缩略图 200；公会回顾在 375px 下正常滚动。
- 构建 41 tests passed；线上 200，排行榜空榜。

## 5.7 第八轮：个人周目标、公会回顾、图片与焦点

- 全服周目标保留，新增「个人周目标」双轨：活跃 I/II/III 300/900/1800 分，奖励 100/200/300 金币 + 1/2/3 契约 + 0/1/2 星缘；独立于全服目标，每周重置，记录在 `weeklyGoal.claimed`。
- 修复个人目标领取 bug：`handleClaimWeeklyGoal` 最初只查全服档位，个人档位会静默返回；现在同时查 `WEEKLY_GOAL_TIERS` / `PERSONAL_WEEKLY_TIERS`。用 350 分测试存档实际领取活跃 I，金币 1335→1435、契约 15→16，`weeklyGoal.claimed=["personal-300"]`；测试后恢复存档。
- 新增「公会回顾」弹窗：美少女/魔兽收集、好感事件阅读数、累计赚取、招募次数、好感总计、勋章/探索积分，以及 6 名角色逐人状态；帮助弹窗和限定池结束页都可打开。
- 角色卡改用 384×576 `cardThumb`；列表图片 lazy/async；线上角色页 6 张卡面请求均为缩略图。
- 弹窗关闭后焦点恢复到触发按钮；实测聚焦「帮助」→ 打开 → Escape，焦点回到「帮助」。
- 构建 42 tests passed；线上 200，排行榜空榜。

## 5.8 第九轮：App.tsx 渐进拆分

- 按「只移动代码、不改业务逻辑」拆分：
  - `components/GachaPanel.tsx`
  - `components/ExpeditionPanel.tsx`
  - `components/LeaderboardPanel.tsx`
  - `components/DailyTasksPanel.tsx`
  - `components/CharacterCard.tsx`
  - `components/MonsterCard.tsx`
  - `components/rarity.ts`
  - 原有 `MovieOverlay` / `GuildReview` 保持。
- `App.tsx` 从约 3,689 行降到约 2,654 行；构建模块从 23 增到 30。
- 未改状态、存档、经济、抽卡、远征公式；每次拆分后执行 TypeScript + Vite build。
- 回归：招募、角色、远征、排行榜、公会、帮助、公会回顾、个人周目标均正常；375px 无横向滚动，console 无错误。
- 构建 42 tests passed。

## 5.9 游局首页导流卡片上线

- 修改 `src/content/starfall-guild.ts`：生产 fallback 从空字符串改为 `https://starfall.kacyraho.site`，不再依赖构建时 `NEXT_PUBLIC_STARFALL_GUILD_URL` 才能显示入口。
- 本地构建游局并生成 Linux/amd64 镜像 `youju:0.9.18`；传输到 VPS 后 `docker load`，更新 `/opt/youju/.env` 的 `YOUJU_IMAGE=youju:0.9.18`，`docker compose up -d --no-deps app` 重启。
- 容器 `youju-app-1` healthy；`https://play.kacyraho.site/` 200；首页 HTML 包含 `https://starfall.kacyraho.site`；卡片图 `https://play.kacyraho.site/starfall-guild/lysia-card.webp` 200。
- 根 ESLint 不再扫描独立 Vite 应用 `apps/starfall-guild/**` 与 Node 服务 `apps/starfall-server/**`，避免把独立构建产物的规则误报成主站错误；两个子项目分别用自身 `npm run build` / `npm run test` 验证。

## 5.10 最终验收与版本

- `npm.cmd run verify`：lint 0 errors / 10 warnings、typecheck、560 tests、production build 全部通过。
- `apps/starfall-guild`：`npm.cmd run build` + `npm.cmd run test` 通过（42 tests）。
- 线上：
  - `https://starfall.kacyraho.site/` 200，`/api/health` 200；
  - 排行榜空榜；
  - 375px 无横向滚动，console 无错误；
  - 本地存档恢复为莉西亚上阵、1335 金币、15 契约、1 份自动备份。
- 游局：
  - `youju:0.9.18` 已加载并运行，`youju-app-1` healthy；
  - `https://play.kacyraho.site/` 200；
  - 首页卡片链接为 `https://starfall.kacyraho.site/`，卡片图 200；
  - 浏览器 console 无错误，桌面/移动布局无横向溢出。
- Git：提交 `89b3e62 feat(starfall): ship standalone guild game and homepage link`；标签 `youju-0.9.18` 已推送到远端。
- 说明：真实 iPhone/Safari 和星织最终音色属于需要真实设备/主观试听的事项，本次未盲改；账号云存档仍是方案稿，未在本次部署中改动认证/数据库。

## 6. 回滚

- 静态：`/opt/starfall/dist.bak-before-bg`（背景版）或 `/opt/starfall/dist.bak-before-redo`（首版）覆盖回 `dist` 内容。
- 服务：`docker stop starfall-api starfall-web`；旧容器可保留。
- Caddy：恢复 `/opt/youju/Caddyfile.bak-*`，`caddy validate` 后 `caddy reload`。
- 排行榜数据：恢复 `/opt/starfall/backups/leaderboard-*.json`。

## 7. 未完成

- 游局首页卡片链接：需改游局 `.env` 的 `NEXT_PUBLIC_STARFALL_GUILD_URL` 并重启 app。
- 真实 iPhone/Safari 验收。
- 星织最终音色试听（当前まい）。
- 游局账号登录：方案 C 已写入 `docs/design/starfall-account-integration.md`，未实施，需确认后再动认证/DB/Caddy。
