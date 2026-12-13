# 星渡公会 · Starfall Guild

独立小游戏：异世界边境冒险者公会经营记。挂机赚金币、强化公会、用招募契约抽美少女角色。

**不属于游局房间制/平台游戏**，独立构建、独立部署；游客使用本地存档，登录游局账号后使用服务器权威存档。游局首页只放推荐卡片导流。

## 运行

```powershell
cd apps/starfall-guild
npm.cmd install
npm.cmd run dev      # http://localhost:5173
npm.cmd run build    # tsc --noEmit && vite build
npm.cmd run preview
```

固定版本：React 19.3.1、Vite 8.4.2、Tailwind CSS 4.3.5、TypeScript 5.9.3。

## 当前功能

- 金币经营：8 件设施 + 4 件道具 + 2 件遗物；购买、强化、产出/小时。
- 离线收益：35% 效率、基础 6 小时；怀表/沙漏提升上限；回归结算弹窗。
- 抽卡：R 魔兽池 21 种、SR 莉西亚/诺艾尔/可可、SSR 菲娜/伊芙琳（常驻）、UR 星织；常驻池 SSR 1.1% / SR 8.9% / R 90%，限定 UR 池 UR 0.1% / SSR 1% / SR 8.9% / R 90%；小保底 60 抽必出 SSR 或更高，星织限定池 120 抽大保底必出 UR；新手常驻首次十连必出 SSR；十连 SR 保底；重复转信物。只有 UR 是限定，SSR 不分限定；限定池有固定结束时间，结束后只读、星缘契约保留。
- **概率不公开**：游戏内不展示具体概率数字，只展示保底进度与保底规则；以下概率仅内部设计与测试使用。
- 抽卡演出：R/SR/SSR 用自己的星门/星空/符文/光柱/粒子，按稀有度分层 1.4/2.0/3.0 秒；十连结果网格按稀有度降序排列；结果页「再抽一次/再来十连」按当前卡池货币校验，限定池不会再误用招募契约判断。
- UR 专属招募动画：按角色绑定 `art.recruitMovie`；星织为 5.4 秒多镜头分镜（星门 → 全身 → 半身 → 眼部特写 → 最终卡面 + UR/名字/称号），抽到 UR 时全屏播放，视频结束进入结果页，可点击跳过。移动端使用「标题 + 16:9 影片框 + 台词」的竖屏演出，不再是上下大黑边。SSR 不播角色专属抽卡动画；伊芙琳 5.2 秒视频仅在详情页作为「角色 PV」播放。
- 每日委托：每天 3 个轻量任务（整理委托 + 强化 + 按天轮换），奖励金币/契约，每日 0 点刷新；进度与领取随存档保存。
- 公会远征：1 名美少女 + 2 只魔兽，3 个地点、5 个家族，适配度 C/B/A/S；派遣前显示预计金币/勋章/材料/探索积分/星缘契约；自动编队按适配度选出当前最佳队伍；领取时弹出「远征归来」结算卡（队伍头像、评级、逐项收获、角色台词）；金币每日上限 2 小时基础收益，勋章可兑换招募/星缘契约。
- 星海委托（付费远征）：20,000 金币开启，2 小时领取 3 枚星海徽记，12 枚兑换 S1 限定收藏品（星桥残响 / 星海邮戳）；S1 活动截至 2027-01-18，结束后不能新开或兑换，已开始的委托仍可领取；1% 提前掉落不替代保底，奖励按委托开始时间版本隔离。
- 快捷功能坞：角色卡下方「背包 / 每日委托 / 排行榜 / 活动」；活动中心按「限时活动 / 常驻内容」分区聚合星桥修复、星海邂逅、星海委托、新人手册、图鉴与好感度奖励；有可领取奖励时入口显示红点；桌面右侧抽屉、移动端全屏 Sheet，键盘 Esc/焦点陷阱可用。背包展示版本收藏品（图片、S1 标签、已拥有/未获得）、远征材料、星海徽记与远征勋章；游客/账号都直接读取当前存档，不新增第二套资产数据。
- 魔兽进化：3 阶，消耗重复信物 + 远征材料；每阶岗位加成 +1%、远征适配度 +2；图鉴显示阶数。
- 远征材料兑换：10 星辉木料→5000 金币（每日 2 次）、10 远古齿轮→5 招募契约（每周 3 次）、10 星砂→5 星缘契约（每周 2 次）。
- 好感度奖励：20/40/60/80/100 分档，奖励金币与契约；角色详情可领取，并说明整理委托/招募/远征归来都会提升好感；好感 60 解锁每名角色 1 段专属短事件（可重看，不重复发数值奖励）。
- 全服探索榜（S1）：远征评级转化为探索积分，服务器权威记录全服周目标与周榜/总榜；全服 300 / 700 / 1,200 分阶段奖励（星火/星潮/星海），本周至少完成一次远征的玩家可领取；个人周目标 300/900/1,800 分独立奖励；游客可匿名查看公开榜，登录后才能贡献积分和领取奖励；同分同名次，Top50 外仍显示自己的准确排名。
- 角色：角色页可按美少女/魔兽/全部筛选，显示已收集数量；魔兽图鉴 5/10/15/21 阶段奖励；上阵岗位、全局/岗位加成、3 星升星、角色详情、好感度 0-100。
- 卡面：6 名美少女与 21 种魔兽全部完成；按稀有度分级背景：R 公会角落、SR 共用接待大厅、SSR 角色专属、UR 顶配星神殿。
- 音效：Web Audio 合成，可静音；新人手册 5 步（购置/整理/招募/强化/首次远征）已迁入活动中心「常驻内容」，每步可直接跳转或执行，完成奖励契约和金币；每日委托也可直接「去完成」；主要弹窗带 `role="dialog"` / `aria-modal`，Escape 可关闭，Tab 焦点在弹窗内循环。
- 资源说明：首页「帮助」弹窗解释金币/招募契约/星缘契约/勋章/材料/信物，以及抽卡保底和存档规则；「查看公会回顾」汇总收集、好感事件、累计收益与远征数据。
- 响应式：320 / 375 / 430 / 568 横屏 / 768 / 1440 宽度做过横向溢出检查；320px 资源栏自动换行。
- 性能：角色卡使用 384×576 缩略图（`cardThumb`），列表图片 `loading="lazy"` / `decoding="async"`；详情、抽卡结果仍用高清卡面。
- 键盘：弹窗关闭后焦点恢复到触发按钮（触发按钮被卸载时跳过）。
- 角色语言：六名角色各有独立语言档案（欢迎/日常/缺钱/招募/离线/高兴/受挫），同一事件说法不同；设计见 `docs/design/starfall-character-dialogue.md`。
- 语音：**仅 UR 星织有 7 条日语语音**；SSR/SR/R 不出声（SSR 用立绘/演出，不靠语音）。
- 物品图标：14/14 完成并统一深色背景；公会大厅背景。
- 存档：游客模式用 localStorage + `SG3.` 导出码（自动兼容 `SG2.`/`SG1.`），v2 本地档自动迁移到 v3；登录游局账号后服务器权威，操作成功即保存，本地不再保存可写主存档；每日补给；游客本地昵称不进入正式榜单；自动保留最近 3 份本地备份（仅游客模式）。
- 游局账号：存档弹窗内「用游局账号登录」；游局签发一次性授权码，星渡服务端兑换后建立自己的 HttpOnly Session；不共享游局 Cookie/密码/数据库。登录后排行榜使用账号 `playerId` 和服务器昵称，可在探索榜面板改名。
- 服务器权威存档：SQLite 权威档；抽卡随机/保底、金币结算、远征奖励、任务领取由服务端执行；首次登录一次性导入（账号云存档优先，其次游客本地档），导入后清空探索积分、删除旧云存档。
- 未登录：游客本地档，可玩，但不进排行榜、不保证跨设备。
- 同步码云存档：已下线；旧写接口默认 410，只读保留用于迁移/诊断。详见 `docs/design/starfall-authoritative-architecture.md`。
- 游局首页推荐卡片。

## 目录

```text
apps/starfall-guild/
├── src/
│   ├── App.tsx              # 主界面状态与接线：舞台、公会、活动中心、存档/帮助/结算弹窗
│   ├── components/          # GachaPanel、ExpeditionPanel、LeaderboardPanel、角色卡、回顾、演出
│   ├── game/
│   │   ├── content.ts       # re-export apps/starfall-game-core 的规则数据
│   │   ├── economy.ts       # re-export apps/starfall-game-core 的纯函数
│   │   ├── game-api.ts      # 服务器权威存档客户端
│   │   ├── save.ts          # 游客 localStorage、v1→v2 迁移、导出码
│   │   └── types.ts         # re-export game-core 类型
│   └── main.tsx
├── public/art/              # 运行时 WebP/WebM/OGG（6 角色、21 魔兽、14 物品）
├── art-src/                 # PNG 源文件与候选（不参与打包）
└── scripts/gen-art.mjs      # ComfyUI 文生图（--mode full|half|portrait）
```

## 数值

- 目标：首日 3-4 件、首周 8 件、第 30 天 10-11 件、第 90 天买完 14 件，不能第 7 天买完。
- 设施价格 100 → 4,500；产出 36 → 1,440/小时；等级上限 10-16。
- 升级价格 ×1.65/级，产出 ×1.25/级。
- 后期道具/遗物 8.8 万 → 240 万，回本时间从 1-3 小时拉长到 24-72 小时。
- 完整表：`docs/design/idle-economy.md`。
- 长期卡池/限定角色/新道具规则：`docs/design/starfall-live-ops.md`。
- 远征规则：`docs/design/starfall-expedition.md`。
- 模拟器：`node tools/idle-sim/sim.mjs`。

## 抽卡

- 单抽 10 契约、十连 100；新手 100、每日首次登录 3、每日委托 3-5。
- 常驻池：SSR 1.1%、SR 8.9%、R 90%（UR 0.1% 概率并入 SSR）；限定 UR 池：UR 0.1%、SSR 1%、SR 8.9%、R 90%。
- 60 抽小保底必出 SSR 或更高；星织限定池 120 抽大保底必出 UR；十连至少 1 名 SR；SSR 不分限定，伊芙琳已进入常驻池。
- 重复：UR 100、SSR 60、SR 20、R 10 信物；升星成本 R 10/20/30、SR 20/40/60、SSR 60/120/180、UR 100/200/300。
- 金币与契约分离，抽卡不拖垮设施升级。
- 详细：`docs/design/idle-economy.md` 第 6 节。

## 美术与语音

- 角色立绘：NovelAI（Character Reference）。本地 ComfyUI：`D:\Ai Talk\WanGP2\ComfyUI`，只保留 `Illustrious-XL-v2.0.safetensors`，用于魔兽/背景/道具。
- 防“缺头少腿”：正向 `full body, feet, shoes, standing on floor, in frame, uncropped`；负向 `cropped, out of frame, missing feet, missing head, upper body, cowboy shot`。
- 本地生成（魔兽/背景/道具）：`node scripts/gen-art.mjs --mode full|half|portrait|icon|scene --seed ... --prefix starfall/...`。
- 规范：`docs/design/lysia-art.md`。
- 运行时立绘：`public/art/<character>/<character>-main.webp` / `-stage.webp` / `-avatar.webp`。
- 6 名角色的旧版素材仍在 `public/art`；角色重做走 NovelAI，本地只生成魔兽、背景、道具。
- 交付流程：角色生成（简单背景）→ rembg 抠图 → 合成稀有度背景 → main/stage/card；脚本 `scripts/compose-art.py`、`compose-expressions.py`、`apply-composed-art.py`。
- 背景分级：R 公会角落、SR 共用接待大厅、SSR 菲娜宝库/伊芙琳星象台、UR 星织云上星神殿。
- 莉西亚 3 张表情差分已合成到同一 SR 背景；诺艾尔 stage/avatar 用正脸半身，main/card 用全身 v4。
- 语音：仅 UR 星织有 7 条日语 OGG；SSR/SR/R 静音。
- 不得使用现有作品角色、真实人物肖像或未经授权的声音克隆。

## 多人探索榜

- 独立服务：`apps/starfall-server`（Node 原生 + JSON 文件，不接游局数据库）。
- 远征评级转探索积分：S 120 / A 90 / B 70 / C 50。
- 全服周目标 20,000 分；周榜/总榜 Top 50 + 自己的排名。
- 单次提交上限 150，每日 6 次/720 分，IP 限流；只做展示，不发硬通货。
- 本地开发：`cd apps/starfall-server && node server.mjs`；前端 dev 把 `/api/auth`、`/api/cloud` 代理到 `127.0.0.1:8787`，排行榜仍直连。
- 生产：默认同源 `/api`；只有 API 独立域名时才需要 `VITE_STARFALL_API`。
- 账号登录本地联调环境变量见 `apps/starfall-server/README.md`；游局 `.env` 需设置相同的 `STARFALL_CLIENT_SECRET` 和回调地址。
- 规则：`docs/design/starfall-multiplayer.md`；账号接入：`docs/design/starfall-account-integration.md`。

## 游局导流

- 首页卡片：`src/app/page.tsx`、`src/content/starfall-guild.ts`。
- 链接环境变量：`NEXT_PUBLIC_STARFALL_GUILD_URL`。
- 开发默认 `http://localhost:5173`；生产未配置时显示“即将开放”禁用态。
- 已上线域名：`https://starfall.kacyraho.site`；生产卡片需配置 `NEXT_PUBLIC_STARFALL_GUILD_URL` 后重启游局 app。

## 已知限制

- 本地存档；清缓存/换设备可用导出码、同步码云存档或游局账号云存档恢复。
- 客户端时间/抽卡随机可改；排行榜是轻量展示，不是强反作弊竞技。
- 首发 6 名美少女 + 21 种魔兽；好友/公会未做。
- 游局账号接入已实现（一次性授权码 + 星渡独立 Session），尚未部署生产；见 `docs/design/starfall-account-integration.md`。
- 账号登录与账号云存档依赖同源 `/api`；若把 API 拆到独立域名，需要额外 CORS/credentials 配置，当前未支持。
- 其余角色表情差分、更多专属剧情、限定卡池轮换是后续内容。
- 真实 iPhone/Safari 未验收；星织最终音色仍在试听。
