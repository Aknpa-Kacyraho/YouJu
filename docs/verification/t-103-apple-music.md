# T-103 音乐外链切换 Apple Music

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 12:28Z，生产 `youju:0.1.15` healthy）**
- 触发：用户问「music 都跳 Apple Music 可以吗」，并选择「全 10 首 Apple Music」

## 1. 可用性调查

- 10 首均有 Apple Music 条目。
- 鹿乃《Memories of Kindness》在 Apple Music 的日文标题是《優しさの記憶》，只有日区/美区条目；中国区没有。
- 其他 9 首找到中国区 Apple Music 条目；Superhuman、Honey Jam 的国区 ID 与美区不同：
  - Superhuman：`https://music.apple.com/cn/song/superhuman/1462902796`
  - Honey Jam：`https://music.apple.com/cn/song/honey-jam/1716700472`
- 中国区网络打开日区/美区链接会被重定向到 `music.apple.com/cn/new`；因此：
  - 9 首使用 `/cn/` 链接。
  - 鹿乃使用 `/jp/` 链接；国区打开会跳 Apple Music 首页，需日区/美区账号。用户已知悉并选择全 Apple Music。

## 2. 改动

- `music.ts`：10 首 `externalUrl` 全部改为 Apple Music；保留 `neteaseId` 仅作数据记录，不再用于外链。
- `music/page.tsx`：
  - 去掉网易云歌单链接与 `socialLinks` 依赖。
  - lead 改为「点封面或曲名去 Apple Music 播放；站内不自动播放，避免音量突变。」
  - 平台行改为 `Apple Music / 点击曲目打开`。
- `music-row.tsx`：封面外链 aria-label 改为「在 Apple Music 打开」。
- 站内仍不加载 audio/iframe（T-099 行为不变）。

## 3. 链接

| # | 曲目 | Apple Music |
| --- | --- | --- |
| 1 | 過惰幻 | CN album 1779893135 / i=1779893148 |
| 2 | 星降る海 | CN album 1869843536 / i=1869843665 |
| 3 | Memories of Kindness | JP album 1697258312 / i=1697258313 |
| 4 | ポケットをふくらませて | CN album 1453946443 / i=1453946691 |
| 5 | Superhuman | CN song 1462902796 |
| 6 | 春日影 | CN album 1783644603 / i=1783644617 |
| 7 | Reborn | CN album 6797838743 / i=6797838744 |
| 8 | 怪獣の花唄 (Cover) | CN album 1796308269 / i=1796308270 |
| 9 | Summer Pockets | CN album 1453946443 / i=1453946445 |
| 10 | Honey Jam | CN song 1716700472 |

## 4. 验证

- 9 个 CN 链接 `curl -L` 最终 200，落到具体歌曲/专辑页。
- 鹿乃 JP 链接在当前中国区网络最终落到 `music.apple.com/cn/new`；这是地区限制，链接本身有效。
- `/music` 页面仍有 10 张封面、0 iframe、0 audio。
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 线上 `youju:0.1.15` healthy；外部 Edge 实测 10 个封面外链全部 `music.apple.com`、0 iframe/0 audio、页面无「网易云」旧文案；play 404。

## 5. 部署

- 镜像：`youju:0.1.15`；回滚 `youju:0.1.14`。
- 无 migration；Caddy/DNS 未动。
