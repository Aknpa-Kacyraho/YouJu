# T-090 Projects 项目详情页与技术展示

- 日期：2026-11-29
- 类型：本地 UI 升级（LOCAL ONLY，未部署、未 commit）
- 结论：**完成并通过总设计师验收**。5 个现有项目（YouJu + 4 个真实 GitHub 仓库）的详情页统一为案例页：HERO、01 概览、02 功能、03 技术、04 状态与链接、前后项目导航；所有文案来自 `src/content/projects.ts` 既有事实，未新增项目、未虚构指标或演示地址。
- 关联：T-081（项目内容）、T-088（视觉系统）、T-089（微交互）

## 1. 改了什么

| 文件 | 改动 |
|---|---|
| `src/content/projects.ts` | `Project` 增加可选 `kind`；5 条项目填入事实性类型（自托管 Web 平台 / 本地 MCP server / Android 应用 / CS2 服务器插件 / CS2 娱乐插件），均来自现有 subtitle 或 overview |
| `src/app/site/projects/[slug]/page.tsx` | 详情页重写为案例页：HERO + 4 个编号区块 + 前后项目导航；保留返回 Projects、截图、GitHub/demo 条件链接 |
| `src/app/site/hub.css` | 新增 `.hub-case-*` 样式：HERO 两栏、meta 列表、功能/技术双列、进度细线、pager 卡片、900/640 响应式、hover:none 与 reduced-motion |

未改其他站点页面、`layout.tsx`、`globals.css`、游局、API/DB/认证；未新增依赖；未 commit。

## 2. 页面结构

1. 返回 Projects（`.hub-back-link`，保留）。
2. **HERO**：`PROJECT` kicker、H1 项目名、serif 副标题、摘要；右侧 meta 为状态 / 类型 / 技术栈。
3. **01 概览**：`overview` 段落；YouJu 的 3 张真实截图放在概览内（`loading="lazy"`，生产滚动时加载）。
4. **02 功能**：`highlights`（双列，900px 以下单列）。
5. **03 技术**：`architecture`（双列，左侧细线改为上边框）。
6. **04 状态与链接**：`progress` 细线列表 + GitHub / demo 条件链接。
7. **前后项目导航**：Default 按 `projects` 数组顺序，首尾循环；两张卡片分别显示“上一个 / 下一个”+ 项目名。

标题层级：每页 1 个 H1（项目名），4 个 H2（01–04）；截图无额外标题。

## 3. 内容来源

- 全部正文（副标题、摘要、概览、功能、技术、进度）来自 `src/content/projects.ts`，该文件在 T-081 已按公开 README 提炼并验收。
- 新增 `kind` 只做分类，不引入新事实：
  - YouJu：自托管 Web 平台
  - COMSOL MCP：本地 MCP server
  - Ka小说家：Android 应用
  - CS2 Skins / RollTheDice：CS2 服务器插件 / 娱乐插件
- 未新增用户数、性能、商业成果或团队规模。
- 4 个 GitHub 项目 `demoUrl` 均为 `null`，页面显示现有 `demoLabel` 文本，不生成“在线体验”链接。
- YouJu 的生产状态与本地开发状态沿用现有 progress：
  - “VPS 部署与真实备份恢复：完成（内测）”
  - “公开开放：等待备案与管理员二次验证”
  - `demoLabel`：“在线体验 · 备案通过后开放”
  页面未写“已上线”，也未把内测写成公开可用。

## 4. 验证命令与结果

| 命令 | 结果 |
|---|---|
| `npx.cmd eslint src/app/site src/components/hub` | 通过（无输出） |
| `npm.cmd run typecheck` | 通过（无输出） |
| `npm.cmd run build` | 通过，`Compiled successfully`；`/site/projects/[slug]` 5 个项目全部生成 |
| `npm.cmd run test` / `verify` | 总设计师全量 `npm.cmd run verify`：**61 文件 / 332 项通过，退出码 0**；build 通过 |

### 浏览器实测（本地 standalone，`site.localhost:3000`）

- `/projects/youju`、`/projects/comsol-mcp`、`/projects/lightnovel`、`/projects/cs2-weaponpaints`、`/projects/cs2-rtd` 均 200；`/projects/unknown-slug` 404。
- 每页 1 个 H1；4 个 H2（01 概览 / 02 功能 / 03 技术 / 04 状态与链接）。
- GitHub 链接与 content 一致：
  - `comsol-mcp` → `https://github.com/Aknpa-Kacyraho/comsol-mcp`
  - `lightnovel` → `https://github.com/Aknpa-Kacyraho/lightnovel`
  - `CS2-Skins` → `https://github.com/Aknpa-Kacyraho/CS2-Skins`
  - `CS2-RTD` → `https://github.com/Aknpa-Kacyraho/CS2-RTD`
- 前后导航按数组顺序且循环：YouJu ← RollTheDice / → COMSOL；COMSOL ← YouJu / → Ka小说家；RTD ← CS2 Skins / → YouJu。
- 无横向溢出：1440 `1425/1425`、768 `753/753`、375 `375/375`（YouJu 与 COMSOL 均测）。
- 控制台 `errorsOnly` 为空。
- 键盘：pager 链接 `:focus-visible` 为 2px 紫 outline + 3px offset，卡片 `translateY(-3px)` + 紫边。
- reduced motion：pager `transition-duration: 0.01ms`、`transform: none`；每页仍 1 个 H1。
- YouJu 3 张截图在滚动后全部加载（`naturalWidth 1296`）；`loading="lazy"` 在首屏外不加载属预期。

### 总设计师独立验收（2026-11-29）

- 5 个详情页均 200；`/projects/unknown-slug` 404。
- 每页 1 个 H1、4 个 H2（01–04）。
- pager 顺序与循环正确：YouJu ← RTD / → COMSOL；COMSOL ← YouJu / → Ka；Ka ← COMSOL / → CS2 Skins；CS2 Skins ← Ka / → RTD；RTD ← CS2 Skins / → YouJu。
- 4 个 GitHub 链接与 content 一致；YouJu 无 GitHub 链接，正确显示“暂不公开”。
- 1440/768/375 五页均无横向溢出（`1425/1440`、`753/768`、`360/375`）。
- 键盘焦点：pager `outline 2px solid rgb(145,132,255)` + `3px offset`。
- reduced motion：pager `transition-duration 0.01ms`、`transform none`。
- 控制台无 error。
- `kind` 5 条与现有 subtitle/overview 一致，未引入新事实。

## 5. 未验证 / 风险

- 未实测 Safari / Firefox；仅用标准 CSS 与 Next Image。
- 4 个 GitHub 项目没有真实界面截图，详情页不含截图区（未用占位图冒充）；YouJu 有 3 张真实开发版截图。
- 页面没有真实在线演示地址；4 个 GitHub 项目只显示仓库与本地运行说明。
- YouJu 详情页较长（3 张 1296×837 截图），375px 下约 3538px；属于真实内容，不裁图。
- fullPage 截图需先滚动触发 lazy 图片，否则第三张会空白；生产用户正常滚动即可。
- **P2（不阻塞）**：HERO 的“状态”复用现有 `statusLabel`；Ka 显示 `v1.9.6`、RTD 显示 `GPLv3`，语义混合了版本 / 许可证 / 标签。后续可拆成 `status`（开发中 / 已完成）与 `tag`（Open Source / GPLv3 / Plugin），属于内容结构决策，不在 T-090 内改。

## 6. 截图

均位于 `docs/verification/`：

- YouJu：`t-090-youju-1440.png`、`t-090-youju-375.png`
- COMSOL MCP：`t-090-comsol-mcp-1440.png`、`t-090-comsol-mcp-768.png`、`t-090-comsol-mcp-375.png`
- Ka小说家：`t-090-lightnovel-1440.png`
- CS2 Skins：`t-090-cs2-weaponpaints-1440.png`
- RollTheDice：`t-090-cs2-rtd-1440.png`
- 前后导航焦点：`t-090-pager-focus-1440.png`

## 7. 边界声明

未 commit / push / 部署；未连生产、未改 Caddy/DNS/Git；未新增运行时依赖；未改 `src/content/**` 的事实内容（仅新增 `kind` 分类）；未改其他页面、`layout.tsx`、`globals.css`、游局、API/DB/认证。
