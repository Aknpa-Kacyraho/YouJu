# T-100 音乐条目去掉点评，只保留专辑来源

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 11:51Z，生产 `youju:0.1.12` healthy）**
- 触发：用户要求「音乐不要点评，最多写个专辑来源之类的」

## 1. 改动

- `MusicEntry` 删除 `note` 字段，新增 `album`。
- 10 首曲目的主观点评全部删除，只显示：
  - 曲名
  - 艺人
  - `· 《专辑名》`
- 专辑来源：
  - 過惰幻 → 《跡暖空》
  - 星降る海 → 《超かぐや姫！》
  - Memories of Kindness → 《Memories of Kindness》
  - ポケットをふくらませて / Summer Pockets → 《Summer Pockets Original SoundTrack》
  - Superhuman → 《NCT #127 WE ARE SUPERHUMAN - The 4th Mini Album》
  - 春日影 (MyGO!!!!! ver.) → 《迷跡波》
  - Reborn → 《Reborn》
  - 怪獣の花唄 (Cover) → 《怪獣の花唄 (Cover)》
  - Honey Jam → 《Blue Archive 2.5th Anniversary (Original Soundtrack)》
- `MusicRow` 改为 `artist · 《album》`，不再渲染任何评价句。
- 保留封面、外链、T-099 的「站内不出声」行为。

## 2. 验证

- `/music`：10 行；每行只有曲名、艺人、专辑；`iframe=0`、`audio=0`。
- 1440 无横向溢出、无控制台错误；截图 `docs/verification/t-100-music-1440.png`。
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 线上 `youju:0.1.12` healthy；外部 Edge 实测 10 行 meta 均为 `艺人 · 《专辑》`，0 iframe、0 audio，无横向溢出；旧点评文本 0 处；play 404。

## 3. 部署

- 镜像：`youju:0.1.12`；回滚 `youju:0.1.11`。
- 无 migration；Caddy/DNS 未动。
