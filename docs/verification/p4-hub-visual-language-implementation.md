# P4-HUB 视觉语言集中实现验收报告

> 日期：2026-11-25
> 状态：**报告级验收通过；视觉与文案冻结；未部署、未修改 Caddy/Compose/数据库/VPS**
> 依据：`docs/decisions/p4-hub-visual-language.md`
> 范围：Home、共享排版、Projects、Games、Music、Journal、About 的 UI/CSS/组件/文案

---

## 1. 实现结果

### 1.1 共享视觉

- 移除编号眉题、英文口号和身份标签。
- 英文只保留品牌、导航、技术名词和 `A little space of my own.`。
- Hero 主标题改为中文：`写代码，做游戏，也听音乐。`
- 移除大面积网格背景、渐变卡片、发光边框和卡片 hover 抬升。
- 只保留一个紫色点缀和首页 K/轨道符号。
- 轨道改为静态构图，移动端隐藏，K 标记仍保留在 Header。
- 间距、字号、颜色改为规范中的 token 尺度。

### 1.1.1 星系层

- 采用“星系 × 编辑式极简”：星系是视觉隐喻，不做科幻主题。
- 深空底色、暗星表面、星云紫/淡紫 token 已替换。
- 首页 Hero 仅 7 个固定星点，不铺满背景；子页面星点为 0。
- 只有首页出现 K/轨道；Projects / Games / Music / Journal / About 不重复轨道或星图。
- 移动端隐藏 Hero 轨道与星点，Header 的 K 标记保留。
- 不使用星球、导航轨道、HUD、扫描线、发光星球或蓝紫粉大面积渐变。

### 1.1.2 文案语言 2.5.1

- 采纳 **Quiet, Sharp & Celestial**：冷淡、利落、有设计感。
- Hero 保留中文 H1 作为主要信息，英文 `A little space of my own.` 保持辅助识别。
- Home 使用 `SELECTED / OFF SCREEN / NOTES / ELSEWHERE` 四个小标签。
- 页面标题改为中文；子页面增加一行英文氛围文案：
  - Projects：Things in progress.
  - Games：Worlds I spend time in.
  - Music：On repeat.
  - Journal：Notes, fragments, thoughts.
  - About：A little context.
- 项目状态改为 `In Development`。
- Journal 可见标题改为“随记”。
- 不连续使用文学化短句，不使用 Galaxy / Universe / Cosmos / Stardust 等泛宇宙词。
- 英文只承担品牌、标语、小标签、状态与必要技术术语。

### 1.2 Home

- Hero：中文主标题、英文标语、简短说明、项目入口、最近在做。
- 项目：单条编辑式项目条目，不再使用渐变封面和 `FEATURED` 标记。
- 游戏与音乐：两行文字入口，不再使用卡片。
- 随记：空状态只保留“还没有写。”
- 其他入口：Social 文字链接列表，不再使用三张卡片。
- Footer 简化，不写宣传句。

### 1.3 Projects

- 项目列表改为编辑式条目；标题、状态、技术栈、链接。
- 移除 `YJ`、`BROWSER MULTIPLAYER`、`FEATURED` 等装饰标记。
- 项目详情保留概览、做了什么、架构、进度、链接；以文字层级为主。
- 空状态改为“其他项目还在整理。”

### 1.4 Games / Music

- 顶部只保留 Steam / 网易云文字链接，未配置显示“链接待配置”。
- 没有内容时只显示“还没有整理。”，不再并列多个空卡片/空 section。
- 有内容时使用列表行/内容行，不额外套卡片。

### 1.5 Journal

- 无文章时只显示“还没有写。”，不显示分类标签和空卡片。
- 有文章时才显示分类和列表。

### 1.6 About

- 用短介绍和 `现在` / `兴趣` / `其他入口` 组织，不再用 chips 堆砌。
- Social 使用文字链接列表。
- 没有联系方式时不显示 Contact。
- 不展示真实姓名、学校、住址、电话。

### 1.7 组件清理

删除不再符合规范的组件：

```text
src/components/hub/interest-card.tsx
src/components/hub/project-card.tsx
src/components/hub/section-heading.tsx
src/components/hub/social-card.tsx
src/components/hub/social-strip.tsx
```

新增/保留：

```text
src/components/hub/project-entry.tsx
src/components/hub/social-links.tsx
```

---

## 2. 验证结果

### 2.1 完整验证

```text
npm run verify 通过
Vitest 157/157
Next build 通过
Proxy (Middleware) 已生成
```

### 2.2 响应式

375px iframe 逐页检查，生产构建；子页面星点数为 0：

| 页面 | innerWidth | scrollWidth |
| --- | --- | --- |
| `/` | 375 | 360 |
| `/projects` | 375 | 360 |
| `/projects/youju` | 375 | 360 |
| `/games` | 375 | 375 |
| `/music` | 375 | 375 |
| `/journal` | 375 | 375 |
| `/about` | 375 | 360 |

均无水平溢出。640/1280 生产构建截图检查通过。

### 2.3 灰度

- 生成 1280px 灰度截图检查。
- 去掉颜色后，Hero、区块标题、项目标题、正文、辅助信息层级仍然成立。
- 重点不依赖紫色、星点或渐变；星点在灰度下只是轻微细节。

### 2.4 浏览器行为

- 生产构建下点击导航：
  - Projects：`/projects`，H1“项目”
  - Games：`/games`，H1“游戏”
  - About：`/about`，H1“关于”
- 无控制台错误。
- 375px 首页实际 iframe 截图检查：标题、说明、项目、链接均正常换行。

---

## 3. 未验证

| 项目 | 状态 |
| --- | --- |
| 真实 Caddy / HTTPS / SSE | 未验证；属于 P4-4 |
| VPS / Docker / 部署 | 未验证 |
| 真实手机 375px | 使用 375px iframe 检查，未做真机 |
| Social 真实链接 | 未提供，显示“链接待配置” |
| 游戏/音乐/Journal 真实内容 | 未提供，保持空状态 |
| 浅色主题 | 按规范继续延后 |
| HUB-09 裸 RSC 307 | 继续跟踪，P4-4 Caddy 环境复测 |

---

## 4. 边界

- 未修改 P3 引擎、数据库 schema、游局 API/认证/房间/游戏逻辑。
- 未修改 `Caddyfile`、`docker-compose.yml`、VPS、DNS。
- 未部署、未 commit、未 push。
- `eslint.config.mjs` / `tsconfig.json` 增加 `.tmp` 忽略，避免 Edge 临时 profile 被 lint/typecheck 扫描；不影响运行时。

---

## 5. 结论

视觉语言规范已集中落到个人站页面：从卡片式作品集模板转为“星系 × 编辑式极简”的个人索引，装饰显著减少，内容层级和留白成为主体；星系只作为首页的低调隐喻。

功能与响应式验证通过，等待人工审查。真实 Caddy/HTTPS/SSE/VPS 验收仍留在 P4-4。
