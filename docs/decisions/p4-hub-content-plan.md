# P4-HUB Phase 3：内容填充计划

> 日期：2026-11-25
> 状态：**视觉与文案已报告级验收并冻结；本阶段只补真实内容，不改视觉/文案规范**
> 前置：`docs/decisions/p4-hub-visual-language.md`、`docs/verification/p4-hub-visual-language-implementation.md`

---

## 1. 冻结范围

已冻结，不再为了细微措辞或视觉偏好反复调整：

- 深空底色、星云紫、首页 7 个星点、静态 K/轨道。
- 中文 H1、英文辅助标语、页面英文氛围文案。
- Home 小标签：`SELECTED` / `OFF SCREEN` / `NOTES` / `ELSEWHERE`。
- `In Development` 状态。
- 排版、间距、细线、卡片/列表规则。

保留观察项：

- `OFF SCREEN` 暂时保留；Music 已有真实内容，Games 已移出交付目标，后续只按实际观感判断是否仍然合适。
- `Worlds I spend time in.` 与中文 H1 保留。

除负责人明确要求，不再新增视觉概念、动画、渐变或栏目。

---

## 2. 内容优先顺序

```text
1. YouJu 项目内容
2. Social 三个真实链接
3. Music 收藏
4. Journal 第一批文章
```

理由：

- YouJu 是当前唯一确定项目，也是网站的实质作品。
- Social 链接决定 Home / About 是否完整。
- Music 已有公开歌单，可整理真实曲目。
- Games 已移出 Phase 3 交付目标；页面保留结构与空状态，不公开 Steam 游戏库。
- Journal 需要真实经历，不能为了填满页面而编写。

---

## 3. 每个栏目需要的内容

### 3.1 YouJu

- [x] 一句话简介（当前可用：自托管浏览器多人游戏平台）。
- [x] 项目目标：面向朋友和小型社群，保留自己的服务器。
- [x] 真实功能：房间、快速游戏、长期游戏、结算等。
- [x] 技术栈：Next.js / React / TypeScript / Prisma / SQLite / SSE。
- [x] 开发进度：哪些已完成，哪些未完成。
- [ ] GitHub 仓库链接：公开主页只有 `CS2-RTD`、`comsol-mcp`、`CS2-Skins`、`lightnovel`，未发现公开的 YouJu 仓库。
- [ ] 在线体验链接（部署后启用）。
- [x] 截图：本地生产构建实拍，演示房间与演示玩家（夜航员 / 白鹭 / 阿岚 / 青禾）。
- [x] 不写用户数、Star 数、完成百分比等未提供数据。

落点：

```text
src/content/projects.ts
public/hub/youju/enter.png
public/hub/youju/room.png
public/hub/youju/game.png
```

界面预览规则：单列、细边框、6px 圆角、图注 12px；不加阴影、发光或悬浮动效；移动端保持单列。

### 3.2 Social

- [x] GitHub：`https://github.com/Aknpa-Kacyraho`
- [x] Steam：`https://steamcommunity.com/profiles/76561198978760780/`
- [x] 网易云音乐：`https://music.163.com/playlist?id=7692940333`（歌单；已去掉 `uct2` 跟踪参数）
- [x] 是否公开、是否使用 handle：GitHub handle `Aknpa-Kacyraho`

落点：

```text
src/content/site.ts
```

规则：未提供的链接继续显示“链接待配置”，不生成假地址。

### 3.3 About

负责人决定**不做**自我介绍与公开联系方式；About 页面保持现有简短状态，不新增内容。

### 3.4 Games（已移出交付目标）

负责人决定不再将 Games 作为个人站 Phase 3 的交付内容：

- [x] 不公开 Steam 游戏库。
- [x] 不要求提供游戏清单或短评。
- [x] 不为填充页面而编造收藏。
- [x] Games 页面保留现有结构与空状态「还没有整理。」。
- [x] Steam 平台链接保持现状，不改 UI。

不做的事：

- 不接 Steam API，不抓取游戏库。
- 不删除 Games 页面，不新增空 section。
- 不因此调整其他页面或已冻结的视觉/文案。

### 3.5 Music

- [x] 网易云音乐歌单链接：`https://music.163.com/playlist?id=7692940333`。
- [x] 10 个真实曲目：名称、作者、类型、一句短描述。
- [ ] 可选：封面图（未使用，避免热链与版权问题）。
- [ ] 可选：`Music of the Moment` 一条。
- [ ] 可选：听歌笔记。

曲目来源：网易云公开歌单「以前我喜欢的音乐」，通过公开页面读取；未保存封面，未嵌入播放器。

落点：

```text
src/content/music.ts
public/hub/music/
```

### 3.6 Journal

第一批建议 3 篇：

1. YouJu 开发记录（真实阶段、问题、取舍）。
2. 游戏或音乐随笔（真实体验）。
3. 个人网站/技术记录（真实过程）。

每篇需要：

- 标题。
- 真实日期。
- 分类：Dev / Games / Music / Art / Life。
- 一句摘要。
- 3～8 段正文。

落点：

```text
src/content/journal.ts
```

没有文章时保留“还没有写。”，不生成示例文章或假日期。

---

## 4. 内容编辑规范

- 标题短、具体，不用口号。
- 摘要一句话；正文用段落，不堆小标题。
- 日期必须真实；不确定就不写具体日期。
- 英文只用于品牌、技术名词、必要术语；不为每段配英文。
- 不使用“探索、构建、连接、赋能、数字宇宙”等空泛词。
- 不把兴趣写成品牌宣言；不为了完整而编造经历。
- 图片必须自有或获授权；不直接引用外部参考图。
- 不在内容中暴露隐私信息。

---

## 5. 验收

- [ ] 所有已提供内容进入对应 TS 数据文件，不接数据库。
- [ ] 没有真实内容的栏目仍然只显示一行空状态。
- [ ] Social 链接可用；未提供链接仍不可点击。
- [ ] 所有图片为真实/授权素材，路径在 `public/hub/`。
- [ ] 375 / 640 / 1280 布局仍通过；不修改已冻结的视觉规则。
- [ ] `npm run verify` 通过。
- [ ] 不修改 P3、数据库、游局 API/认证、Caddy/Compose/VPS。
- [ ] 不部署、不 commit、不 push。

---

## 6. 当前进度

- [x] Social 三个链接已配置，Social 卡片已变为可点击外链。
- [x] GitHub 与网易云歌单 URL 格式校验通过；GitHub / 网易云 HTTP 200。
- [x] Steam 链接保留；不公开 Steam 游戏库。
- [x] YouJu 项目介绍、技术架构、真实进度已整理。
- [x] YouJu 三张真实界面截图已接入项目页（入口 / 房间 / 对局）。
- [x] Music 已接入网易云歌单中的 10 首真实曲目。
- [ ] YouJu GitHub 仓库：公开主页未发现 YouJu 仓库。
- [ ] YouJu 在线体验链接：尚未部署。
- [x] About 保留现有简短页面（介绍 + 社交入口），不再扩展。
- [x] Games：已移出 Phase 3 交付目标，保留页面与空状态。
- [ ] Journal 前三篇文章。

Games 不再作为交付项，页面保持「还没有整理。」；About 保持现有简短页面，不再扩展。

---

## 7. 当前阻塞

- YouJu 公开仓库地址；在线体验需等部署。
- Journal 前三篇文章。

在这些资料到位前，页面保持现有空状态是正确状态，不需要继续增加装饰或占位内容。

---

## 8. 本批验收记录（2026-11-25）

- `npm run verify` 通过：lint / typecheck / 157 tests / build。
- YouJu 三张截图来自本地生产构建，使用演示房间与演示玩家；不包含真实用户数据。
- 项目页在 375 / 1000 / 1280 宽度下无水平溢出，截图按单列渲染。
- Music 10 首曲目来自网易云公开歌单；未保存或热链封面，未嵌入播放器。
- Games 已移出 Phase 3 交付目标，页面保留现有结构与空状态，不公开 Steam 游戏库。

---

## 9. Phase 3.1 内容收尾（2026-11-25）

- [x] YouJu 截图公开安全审计：报告级通过，无高/中风险。
- [x] 房间截图 caption / alt 修正：已应用。
- [x] 全站内容完整性验收：报告级通过。
- [x] Games 从 Phase 3 待办移除，保留页面与空状态。
- [x] Open Graph 分享字段改为 per-page：已修正并复验 7/7。
- [x] Home 音乐描述与 Music 页对齐：已修正。
- [ ] Projects 列表页 H1 → H3 标题层级（可选，暂不处理）。
- [ ] YouJu 公开仓库与在线体验（轨道 B，等公开/部署）。
- [ ] Journal 文章（有真实内容再写，不设数量目标）。

验收报告：

```text
docs/verification/p4-hub-phase-3-1-screenshot-audit.md
docs/verification/p4-hub-phase-3-1-content-audit.md
docs/verification/p4-hub-phase-3-1-content-fixes.md
```

Phase 3.1 已于 2026-11-25 验收冻结；Phase 3.2 轨道 A 决策已冻结，ICP / DNSPod / SSH 已按负责人确认，P4-1 真实 age 为下一项，详见 `docs/decisions/p4-hub-phase-3-2-release-readiness.md`。后续不再为细微措辞或视觉偏好修改已冻结内容。
