# T-095 游戏与音乐内容升级

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 10:45Z）** — 生产 `youju:0.1.6` healthy；Caddy/DNS 未动；play 仍 404
- 镜像：`youju:0.1.6`；回滚 `youju:0.1.5`
- 备份：`/app/backups/daily/youju-20261129T104325461Z-7a1674de.db.gz.age`（11,297 B）
- 范围：只改个人站音乐与游戏内容，不动 Hero/布局/认证/数据库

## 1. 音乐

用户提供 10 首歌单，替换原 10 首曲目：

| # | 曲名 | 艺人 | 网易云 |
| --- | --- | --- | --- |
| 1 | 過惰幻 | MyGO!!!!! | 2646952663 |
| 2 | 星降る海 | Aqu3ra / 月見ヤチヨ(cv. 早見沙織) / 超かぐや姫！ | 3340112782 |
| 3 | Memories of Kindness | 鹿乃 | 2064724623 |
| 4 | ポケットをふくらませて | rionos / VISUAL ARTS / Key | 1311345874 |
| 5 | Superhuman | NCT 127 | 1365209430 |
| 6 | 春日影 (MyGO!!!!! ver.) | MyGO!!!!! | 2097486090 |
| 7 | Reborn | Girls Archives. | 3417236469 |
| 8 | 怪獣の花唄 (Cover) | Poppin'Party | 2128457298 |
| 9 | Summer Pockets | 水月陵 | 1311347835 |
| 10 | Honey Jam | ミツキヨ | 网易云暂无版权 |

- 9 首封面从网易云专辑图下载；Honey Jam 封面来自 Apple Music / Blue Archive 2.5th Anniversary OST；统一压缩为 300×300 WebP，合计约 190KB。
- **T-099 修订**：网易云官方 iframe 无音量控件、默认音量 0.8，父页面无法跨域控制，已改为点击封面/曲名在新标签打开网易云；站内不再加载音频。以下 iframe 描述为 T-095 历史实现。
- 点击封面右下角播放按钮才加载网易云官方 iframe（`outchain/player`），不默认请求第三方；再次点击收起。Honey Jam 不显示播放按钮，只展示封面并可跳转 Apple Music。
- 曲名仍保留网易云外链；移动端播放按钮缩到 26px。

## 2. 游戏

新增 4 个游戏，列表 + 详情页：

- **人狼村之谜**（Raging Loop）：封闭村庄、狼人杀规则与时间循环；不剧透。
- **死月妖花～四月八日～**：免费同人长篇恐怖悬疑，多视角/多周目；配图来自重制版《祀月夭花》Steam 页。
- **丑小鸭与文字祸**（みにくいモジカの子）：Nitro+ 黑暗心理视觉小说；演出与文字排版是叙事的一部分。
- **夏日口袋**（Summer Pockets）：Key 的离岛暑假物语；音乐与夏日氛围。

图片：

- 每个游戏 1 张竖版封面 + 1 张 Hero 背景 + 2 张官方截图，统一压缩为 WebP（合计约 1.24MB）。
- 来源：Steam 商店页；死月妖花注明重制版配图。
- 图片本地化到 `public/hub/games/<slug>/`，不依赖外链。

评分：

- 8 维：画面、剧情、音乐、角色、配音、系统、分支、重玩。
- 当前全部为 `null`，页面显示「待评分 / —」；雷达图只显示网格与「待评分」。
- 评分由站点所有者填写；等 Studio 管理后台完成后可在网页里改，或先由所有者提供分数写入静态数据。

## 3. 验证

- `npm.cmd run verify`：**61 文件 / 332 项通过**，退出码 0。
- 本地 1440/375：`/music`、`/games`、`/games/raging-loop` 无横向溢出；图片全部加载；无控制台错误。
- 音乐播放器：点击后 iframe 330×86 加载，`aria-expanded=true`。
- 线上 `youju:0.1.6` healthy：
  - `/`、`/music`、`/games`、`/games/raging-loop` 200；
  - 10 张音乐封面、4 张游戏封面加载；
  - `/hub/music/adayume.webp`、`/hub/games/raging-loop/cover.webp` 200 `image/webp`；
  - `sitemap.xml` 包含 4 个 `/games/<slug>`；
  - 根域 `/api/health` 404；play 404。
- 截图：
  - `docs/verification/t-095-music-1440.png`
  - `docs/verification/t-095-music-375.png`
  - `docs/verification/t-095-music-playing-1440.png`
  - `docs/verification/t-095-games-1440.png`
  - `docs/verification/t-095-games-375.png`
  - `docs/verification/t-095-game-detail-1440.png`
  - `docs/verification/t-095-game-detail-375.png`
  - `docs/verification/t-095-game-detail-viewport-1440.png`

## 4. 未做

- Studio 管理后台尚未实施；方案见 `docs/decisions/personal-site-studio.md`。
- 文章仍为空；等 Studio 或后续内容。
- 评分未填写，等所有者提供。
- 未 commit/push。

## 5. 部署

- 备份：`youju-20261129T104325461Z-7a1674de.db.gz.age`（11,297 B）。
- 构建/传输 `youju:0.1.6`，切 `.env`，`docker compose up -d app`；未跑 migration，tools 镜像仍 `youju-tools:0.1.2`。
- 回滚：`.env` 改回 `YOUJU_IMAGE=youju:0.1.5`，`docker compose up -d app`。
