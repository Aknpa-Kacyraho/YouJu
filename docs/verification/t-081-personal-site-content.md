# T-081 个人站内容与项目展示更新

- 日期：2026-11-28
- 类型：本地内容/UI 验收（未部署）
- 结论：**通过**。个人站接入 4 个真实 GitHub 项目；音乐曲目从纯文本改为可点击的网易云入口；首页、About、页脚与空态同步更新；桌面/375 无横向溢出、无控制台错误。
- 关联：P4-HUB 个人站内容；T-076（游局生产状态）

## 1. 项目展示

`src/content/projects.ts` 新增 4 个真实公开仓库（内容按 README 提炼，静态维护，不在构建时请求 GitHub）：

| 项目 | 仓库 | 展示要点 |
|---|---|---|
| COMSOL MCP | `Aknpa-Kacyraho/comsol-mcp` | MCP 驱动 COMSOL；Desktop 共享会话；Python 逃生口；后台长求解 |
| Ka小说家 · Lightnovel | `Aknpa-Kacyraho/lightnovel` | Android/Kotlin；本地优先；翻译端点；每本书术语/人物/进度；v1.9.6 |
| CS2 Skins | `Aknpa-Kacyraho/CS2-Skins` | CounterStrikeSharp/MySQL/PHP；皮肤、刀、手套、探员、音乐盒；StatTrak |
| RollTheDice · CS2 | `Aknpa-Kacyraho/CS2-RTD` | 171 骰子、68 组合技、四档稀有度、统一 Buff；基于 Kandru 原项目，GPLv3 |

同时修正游局条目：

- 进度改为“VPS 部署与真实备份恢复已完成（内测）；公开开放等待备案与管理员二次验证”。
- 摘要不再与副标题重复。
- 在线体验文案改为“备案通过后开放”。

首页 `SELECTED` 展示 YouJu 与 COMSOL MCP；其余项目进入 `/projects`。项目页与 GitHub 主页互链。

## 2. 音乐

- 每首曲目的标题现在是外链，指向对应网易云歌曲；保留原歌单入口。
- 曲目数据使用已有的 `externalUrl`，未新增依赖。
- **不嵌入第三方播放器、不托管音频文件**：版权与第三方脚本/隐私风险不由站点控制；当前方案是“在本站浏览，去网易云播放”。
- 移动端标题可换行，外链箭头随文字排列。

## 3. 首页 / About / 页脚

- Hero：`最近在做：游局 · COMSOL MCP`。
- 首页项目提示改为“还有 Ka小说家、CS2 插件等。查看全部项目”，避免原先“在 全部项目 。”的断行空格。
- About：补充“Web 全栈与本地工具”、当前在做的事、常用技术栈；保留兴趣与社交入口。
- 页脚：`游局 · 部署中` 改为 `游局 · 准备开放`，与“已部署、等待备案/TOTP”一致。
- 游戏页空态：引导到 Steam 主页，不再只有“还没有整理”。

## 4. UI 验证

| 视口 | 页面 | 结果 |
|---|---|---|
| 1440 | 首页 / 项目 / 音乐 / About / COMSOL 详情 | 200；无控制台错误；无横向溢出 |
| 375 | 首页 / 项目 / 音乐 / RTD 详情 | `scrollWidth 360 / innerWidth 375`；无横向溢出 |
| 375 | 首页 reduced-motion | 4 个 reveal 区块全部 `shown`；内容完整 |
| 375 | 音乐 | 曲名外链指向正确；长标题换行正常 |

截图（`docs/verification/`）：

- `personal-site-home-final-1440.png`
- `personal-site-home-final-375.png`
- `personal-site-projects-1440.png`
- `personal-site-projects-375.png`
- `personal-site-music-1440.png`
- `personal-site-music-final-375.png`
- `personal-site-about-1440.png`
- `personal-site-comsol-1440.png`
- `personal-site-cs2-rtd-375.png`

## 5. 验证与边界

- `npm.cmd run typecheck`、`npm.cmd run lint` 通过。
- 全量 `npm.cmd run verify`：**退出码 0，57 文件 / 320 项**（含 T-080）。
- 未新增运行时依赖、未新增迁移、未改 API 权限。
- 仅本地构建与页面验证；**尚未部署到 `kacyraho.site`**，线上仍是旧版本。
- 未 commit/push；`play` 仍 404。

## 6. 残留

- 个人站 `Games` 与 `Journal` 仍为空内容；没有编造游戏收藏或代写个人随笔。需要用户提供真实条目后再补。
- 项目截图尚未补；4 个新项目详情页目前无截图区。
- 若希望站内直接播放，需要用户提供拥有分发权的音频文件或明确授权第三方嵌入；当前不擅自托管版权音乐。
