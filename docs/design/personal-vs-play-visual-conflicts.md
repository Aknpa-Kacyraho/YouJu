# 个人站 vs 游局视觉规范冲突审计

> 日期：2026-11-27
> 任务：T-046（并行产品体验批次）
> 性质：**只读审计**。未修改 `src/**`、`src/app/globals.css`、共享 token、个人站；未启动本地服务、未运行 `npm run verify`、未跑测试、未占用 `test.db`/测试锁；未部署、未连 VPS、未 commit/push。
> 证据：静态代码 + 既有验收文档/截图。没有新增运行时截图，因此涉及 computed style、错误边界实际渲染、真实触控尺寸的结论均标注为“静态推断”。

---

## 0. 结论摘要

| 判定 | 结果 |
|---|---|
| C1～C4 是否直接污染个人站 | **没有发现直接证据**。C4 改动全部是游局组件内的 Tailwind 类；`globals.css` 未改；个人站没有 import 游局组件；T-013 的三条隔离规则仍在。 |
| 真正用户可见的冲突 | **1 项**：个人站发生页面错误时，会落到游局风格的根级 `error.tsx`，出现品牌金和游局式文案。 |
| 规范/执行偏差 | **4 类**：游局正文 14px、标题 serif/字重、页面留白、44px 触控执行不完整。均不是 C4 引入；T-017/E 已登记，需决定“改游局”还是“改规范”。 |
| 有意的产品差异 | 主色、背景动画、页面密度、卡片模式、header 结构、最大宽度。建议保留，不统一。 |
| 共享 token 的潜在回归风险 | 焦点环常量在 6 个组件重复；`danger/5` 与 `success/15` 的对比度余量较薄；`:has()` 隔离在旧浏览器会回退。当前均不构成可见冲突。 |

一句话：**两套视觉体系本身是成立的，C1～C4 也没有把金色带进个人站；真正的漏洞是“共享根级错误页”这个边界，以及 DESIGN-SYSTEM 的若干条款没有区分两个产品。**

---

## 1. 范围与方法

只读检查：

- 个人站：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`
- 游局：`src/app/page.tsx`、`enter/rooms/games/register/admin`、`src/components/auth|rooms|admin/**`、`src/games/demo-quick/ui/**`
- 共享层：`src/app/globals.css`、`src/app/layout.tsx`、`src/app/error.tsx`、`src/app/not-found.tsx`、`src/proxy.ts`、`src/lib/host-routing.ts`
- 规范与既有证据：`docs/design/DESIGN-SYSTEM.md`、`docs/decisions/p4-hub-visual-language.md`、`p4-hub-deep-space-home.md`、`docs/verification/play-ui-p1-c4-final-acceptance.md`、`play-ui-p1-c-inventory.md`、`play-ui-p1-inventory.md`、T-013 颜色隔离验收
- 既有截图：`deep-space-1440-t022.png`、`deep-space-375-t022.png`、`play-ui-d-1440.png`、`play-ui-d-375.png`、`play-ui-c2-1440.png`、`play-ui-c2-375.png`、`play-ui-c4-c3-finished-1440.png` 等

判定口径：

- **实际冲突**：同一语义/交互在两站表现不同，且可能让用户误判或破坏品牌边界。
- **规范偏差**：代码与 DESIGN-SYSTEM 条文不一致，但不一定造成困惑。
- **有意差异**：两产品定位不同，已在规范/决策中说明，建议保留。
- **回归风险**：当前没有问题，但共享 token/重复常量会让未来改动容易漏掉一边。

---

## 2. 冲突清单

### C-01 根级错误页会把游局品牌金带进个人站

| 项 | 内容 |
|---|---|
| 严重度 | **P2**（低频，但发生时品牌边界明显破坏） |
| 类型 | 实际用户可见冲突 |
| 证据 | `src/app/error.tsx:18-34` 使用全局 `text-danger`、`border-brand/30`、`bg-brand/10`、`text-brand`，页面文案是“出现了一点问题 / 操作没有完成”；`src/app/layout.tsx:12-18` 是共享根 layout；`src/app/site/**` 没有 `error.tsx`（只有 `site/not-found.tsx`）。`src/app/site/layout.tsx:30-37` 的 `.hub-shell` 是唯一隔离容器；根级 error 在它之外。`play-ui-p1-c-inventory.md:59` 也明确把根级 `error.tsx`/`not-found.tsx` 标为“同时影响个人站，不能单方面改”。 |
| 用户影响 | 个人站某个页面抛错时，用户会看到深色底 + 品牌金按钮/红色 ERROR 的游局式错误页，没有个人站 header/footer；按 App Router 结构推断，页面标题也可能回退到根 metadata“游局 YouJu”（未运行时验证）。用户可能以为被跳到了另一个站，或认为个人站坏了。 |
| 为什么不是 C4 | 这是共享根级 UI 的既有缺口，C4 验收明确未改根级错误页；不是 C4 改动造成的。 |
| 404 是否同样受影响 | 正常站点 404 不会：`host-routing.ts:158-159` 把未知路径 rewrite 到 `/site/...`，由 `site/[...notFound]/page.tsx` 调用 `notFound()`，落到 `site/not-found.tsx`。只有 `error` 没有被站点级边界覆盖；直接访问 `/site` 则是 proxy 的纯文本 404，也不是根级 not-found。 |
| 建议 | **需后续批准**：新增 `src/app/site/error.tsx`（ui 所有权），使用 `hub-*` token、无品牌金、提供重试；根级 `error.tsx` 是否改为品牌中立/按 Host 区分，由总设计师决定。不要单方面改共享根级文件。 |

### C-02 游局正文 14px vs 规范 15px

| 项 | 内容 |
|---|---|
| 严重度 | **P2**（移动端可读性与跨站一致性） |
| 类型 | 规范偏差；T-017/E 已登记，不是 C4 回归 |
| 证据 | `DESIGN-SYSTEM.md:49`（body ≥15px）、`:61`（移动端正文不小于 15px）。游局大量 `text-sm`（14px）：`src/app/page.tsx:55,74`、`src/app/enter/page.tsx:22`、`src/components/rooms/RoomForms.tsx:159`、`RoomLobby.tsx:859`、`src/games/demo-quick/ui/DemoQuickBoard.tsx:523`。个人站正文 `hub.css:423-430`、`:692-697` 为 `0.95rem`（15.2px）。 |
| 用户影响 | 375px 下房间/对局正文比个人站小一号；连续阅读说明、规则、聊天时更费眼。不是“看错”级冲突，但两站并排看会明显不一致。 |
| 建议 | **需后续批准**：批准 T-017/E，把游局正文提升到 15px（密度页可只提升正文，meta 保持 11–12px）；或修订规范，明确“个人站正文 15px、游局紧凑界面允许 14px”。不要在本审计中直接改。 |

### C-03 游局标题 serif + 400 字重 vs 规范“serif 限定、标题 500”

| 项 | 内容 |
|---|---|
| 严重度 | **P2/P3**（品牌气质问题，不造成操作困惑） |
| 类型 | 规范内部矛盾 + 代码偏差 |
| 证据 | `DESIGN-SYSTEM.md:54` 写“serif 只用于 Hero 标语、K 标记、极少数引文；不每个标题都用斜体衬线”；但同文件 `:16` 的字体表又把 `Noto Serif SC` 列为游局字体。实际游局几乎所有 h1/h2 都用 `font-display`：`src/app/page.tsx:31,54,73`、`RoomLobby.tsx:732,858`、`DemoQuickBoard.tsx:435,503,518,571,615,660,671,680`、`RoomForms.tsx:158,199`。这些标题没有 `font-medium`/`font-semibold`，按 Tailwind Preflight 继承 400（静态推断，未看 computed style）；规范 `:52` 要求标题 500。个人站标题明确 500：`hub.css:415-421,637-643`，且正文用 sans。 |
| 用户影响 | 游局截图里的 serif 标题形成明显的“编辑式/作品集”气质，和个人站的 sans 标题不是同一套语言。它可能是刻意保留的家族感，也可能是规范没写完；目前无法从文档判断。 |
| 建议 | **需后续批准**：先解决规范矛盾，再决定代码。两个选项：A）保留游局 serif 标题，在 DESIGN-SYSTEM 增加“游局 display 可用 serif”的产品例外，并把标题字重设为 500；B）按现行 2.2 条款，把游局标题改回 sans/500（归入 E 批）。不要只改一半。 |

### C-04 页面留白 20/32 vs 规范 18/24

| 项 | 内容 |
|---|---|
| 严重度 | **P3** |
| 类型 | 规范偏差（视觉细节） |
| 证据 | `DESIGN-SYSTEM.md:59` 要求左右留白桌面 24px、移动 18px。游局页面普遍 `px-5`（20px）/`sm:px-8`（32px）：`src/app/page.tsx:6`、`enter/page.tsx:13`、`rooms/page.tsx:20`、`register/page.tsx:13`、`admin/security/page.tsx:25`、`RoomLobby.tsx:723`、`DemoQuickBoard.tsx:417`。个人站移动 18px：`hub.css:983-985`；桌面 header/main 24px。 |
| 用户影响 | 375px 下内容左右各多 2px；1440px 下多 8px。单独看几乎无感，但两站并排时游局更“松”一点，与规范声明的紧凑定位相反。 |
| 建议 | 归入 E 批或明确保留游局的 20/32（若认为 32px 更适合游戏大厅）。不需要单独开任务。 |

### C-05 44px 触控：两站都只做了一部分

| 项 | 内容 |
|---|---|
| 严重度 | **P2**（移动端实际点按） |
| 类型 | 规范执行不完整；不是两站互相污染 |
| 证据（游局未覆盖） | 首页 header CTA `min-h-10`（40px）`src/app/page.tsx:22`；页脚“进入房间”无最小高度 `:85-90`；根级 404 链接 `py-2.5`、14px 文本约 40px `src/app/not-found.tsx:14`；房间返回链接 `RoomLobby.tsx:728`；聊天“加载更早”`:888`；进入/注册/管理页的文字链接（如 `EnterForm.tsx:282`、`RegisterForm.tsx:126`、`admin/security/page.tsx:45`）。C1～C4 覆盖了关键按钮/输入，但没有覆盖首页、根级页和这些行内链接。 |
| 证据（个人站未覆盖） | 移动端导航与页脚链接 44px：`hub.css:957-976`；brand 44px `:82-88`。但子页面文字链接基类没有 `min-height`：`hub.css:436-451`、`.hub-back-link` `:838-845`；只有 `.hub-home` 下的文字链接在移动端补 44px `:1511-1517`。桌面页脚链接也仍是文字行高 `:905-908`。 |
| 用户影响 | 375px 下个人站子页面“返回/项目”等文字链接、游局首页 CTA/房间返回/加载更早都可能难点中；两站都没有完全兑现“所有触控 ≥44px”的声明。 |
| 规范问题 | `DESIGN-SYSTEM.md:80` 把 44px 写成无条件规则，但没有区分“独立控件/导航”与“正文中的行内链接”。行内链接强行 44px 会破坏段落排版；需要定义例外（例如独立控件 44px，行内链接至少 24px 或保证可点区域）。 |
| 建议 | **需后续批准**：先补规范定义，再做游局首页/根级/独立文字链接的最小触控；个人站子页面链接若修，属于个人站 v1 的解冻，需单独批准。 |

### C-06 焦点环常量在游局 6 个组件重复

| 项 | 内容 |
|---|---|
| 严重度 | **P3**（当前无可见问题） |
| 类型 | 共享代码回归风险 |
| 证据 | `FOCUS_RING` 完全相同的字符串出现在 `EnterForm.tsx:9-10`、`RegisterForm.tsx:7-8`、`AdminSecurityPanel.tsx:6-7`、`RoomForms.tsx:9-10`、`RoomLobby.tsx:79-80`、`DemoQuickBoard.tsx:61-62`；全局规则在 `globals.css:45-48`。当前两者都是 2px + 3px offset、品牌金，视觉一致。 |
| 风险 | 焦点环的宽度/offset 有两处真相。将来若只改 `globals.css`，C1～C4 这些控件仍保持 3px；若只改某个组件，又会和输入框（依赖全局）不一致。颜色因为引用 `--color-brand`，改 token 会一起变；宽度/offset 不会。 |
| 建议 | 游局内部收敛为一个共享常量或一个 `focus-ring` 工具类；不一定要改 `globals.css`。归入 E 或独立小项，避免和 T-044/T-045 抢 `RoomLobby`/`DemoQuickBoard`。 |

### C-07 `danger/5` 与 `success/15` 的对比度余量偏薄

| 项 | 内容 |
|---|---|
| 严重度 | **P3**（当前通过，未来 token 改动易失败） |
| 类型 | 共享 token 回归风险 |
| 证据/计算 | `--color-danger: #e05b5b`。普通 `text-danger` 在 `--color-surface #111821` 上 4.945:1；`bg-danger/5` 合成到 surface 约 `#1b1b24`，对比度 4.734:1；C4 实际采样最低 4.698:1（`play-ui-p1-c4-final-acceptance.md:26-31`）。`text-success` 在 `bg-success/15` + `surface-raised` 上约 4.694:1（`DemoQuickBoard.tsx:596-603` 的 11px 状态 pill）。关闭房间按钮的 `bg-danger/10` 在 canvas 上约 4.90:1（C4 已记录、未像素取样）。均 ≥4.5，但余量只有约 0.2。 |
| 风险 | C4 故意没有改 `--color-danger`（验收文档 `:18`），这是正确的；但以后任何人微调 danger/surface/success，都可能把上述组合压到 4.5 以下，而现有测试不会发现。 |
| 建议 | 在 `globals.css` token 旁或 DESIGN-SYSTEM 增加一句“改 danger/success 前必须重采样 C1/C2/C3 错误横幅和状态 pill”；不新增运行时依赖。若未来做 token 调整，优先改组件级背景（如 `bg-canvas` + danger 边框），不要轻易动全局 danger。 |

### C-08 `:has()` 颜色隔离的旧浏览器回退

| 项 | 内容 |
|---|---|
| 严重度 | **P3**（已接受） |
| 类型 | 回归风险/已知限制 |
| 证据 | `hub.css:1578-1583` 用 `body:has(.hub-shell)` 去掉全局金色/青色 body 渐变；T-013 验收 `p4-hub-color-isolation-acceptance.md:51` 已记录：Chrome <105 / Safari <15.4 / Firefox <121 会回退到金色 body 渐变，`.hub-shell` 自身底色仍正确。 |
| 影响 | 目标现代浏览器无问题；旧浏览器只会在页面边缘/overscroll 看到淡金背景，不进入内容区。 |
| 建议 | 保持现状；若未来要支持更旧浏览器，改用服务端给 `<body>` 加站点类名，而不是扩大 `:has()` 依赖。当前不需要动作。 |

---

## 3. C1～C4 对个人站的影响判定（重点回答）

| C4 改动 | 是否影响个人站 | 依据 |
|---|---|---|
| `bg-danger/5` 错误横幅 | **否** | 只出现在游局组件；个人站不使用 Tailwind 颜色类，也不使用 `--color-danger`。`bg-danger/5` 是语义 token 的透明度变体，不是全局 CSS 选择器。 |
| 显式 `focus-visible:outline-brand` | **否（内容区内）** | 个人站没有这些类；`.hub-shell :focus-visible`（`hub.css:1590-1592`）在 shell 内以更高特异性覆盖全局金色焦点。唯一例外是 shell 外的根级 error（C-01）。 |
| `CONTROL_TRANSITION` | **否** | 只是 `DemoQuickBoard.tsx:63-64` 的组件内字符串，不生成全局规则；`prefers-reduced-motion` 由 `globals.css:50-59` 统一压到 0.01ms。 |
| `globals.css` 变更 | **未发生** | C4 验收明确“未修改 globals.css / `--color-danger`”（`play-ui-p1-c4-final-acceptance.md:18`）；当前文件也没有 C4 组件类。 |
| 共享组件 import | **无** | `src/app/site/**` 只 import `@/components/hub/**` 与内容/元数据；游局只 import `auth|rooms|admin`。没有跨产品组件复用。 |
| Tailwind 生成物 | **理论风险，当前无** | `outline-brand`、`bg-danger/5` 会生成到全局 CSS，但只有类名被使用时才生效；个人站组件全部用 `hub-*` 类，没有这些工具类。 |

**结论：** C1～C4 没有把游局金色、danger 色、焦点环或排版带进个人站内容区。C4 的边界执行是正确的。唯一共享 UI 漏洞是根级 `error.tsx`，它先于 C4 存在，且 C4 已明确绕开。

---

## 4. DESIGN-SYSTEM 与代码的偏差

| ID | 规范条款 | 实际代码 | 判定 |
|---|---|---|---|
| D-01 | `:49` 正文 ≥15px；`:61` 移动正文 ≥15px | 游局大量 `text-sm` 14px；个人站正文 15.2px | 游局偏差；T-017/E 已登记 |
| D-02 | `:54` serif 只用于 Hero、K 标记、极少数引文；`:16` 又把 Noto Serif SC 列为游局字体 | 游局所有 h1/h2 使用 `font-display`（serif）；个人站标题 sans | **规范自身矛盾**；需产品化条款 |
| D-03 | `:52` 标题字重 500 | 游局标题未设字重，按 Preflight 继承 400；个人站 500 | 游局偏差（静态推断） |
| D-04 | `:59` 桌面留白 24px、移动 18px | 游局 `px-5` 20 / `sm:px-8` 32；个人站 18/24 | 游局偏差；低影响 |
| D-05 | `:60` 优先留白+1px 细线，不包裹每个区块；`:66-67` 列表行不做圆角卡片 | 游局大量 `rounded-2xl bg-surface` 区块和 `rounded-xl bg-surface-raised` 列表行；个人站以细线和留白为主 | **有意的产品差异**，但规范写成通用规则，建议限定到个人站或补游局例外 |
| D-06 | `:71` 不做持续闪烁 | 个人站首页有持续星点闪烁/星云漂移/流星（`hub.css:1113-1137,1192-1306`） | 已有豁免：`p4-hub-deep-space-home.md:35-45` 明确覆盖旧条款；建议在 DESIGN-SYSTEM 补一句“首页 Deep Space 除外”。同理，`:39` 的“主点缀色不用于大面积背景渐变”也需为首页星云（`hub.css:1089-1113`）注明例外。 |
| D-07 | `:80` 触控目标 ≥44px | 两站都有行内链接/首页控件未达 44px（见 C-05） | 规范缺少“独立控件 vs 行内链接”定义 |
| D-08 | `:129` 根级 `error.tsx`/`not-found.tsx` 为共享 UI，个人站出错也会落到这里 | 根级 error 是游局金色风格，个人站没有 `site/error.tsx` | **实际冲突**（C-01）；不是 C4 引入 |
| D-09 | `:79` 焦点 2px + 3px offset | 两站都满足；游局额外重复常量 | 无偏差，只有维护风险（C-06） |

补充：`DESIGN-SYSTEM.md:18` 说两站应像“同一个人的两个房间”，但 `:16` 的字体表、`:54` 的 serif 限定、`:60/:66` 的卡片规则没有说明哪些是个人站专属。当前代码的差异不一定是错的，**错在规范没有把“共享底线”和“产品表达”分开**。

另一个缺口：个人站也有 `0.85–0.9rem`（13.6–14.4px）的次级说明（如 `hub.css:560-563,744-749,796-799`），规范只有 body（≥15px）和 meta（11–12px）两档，没有 13–14px 的中间档。因此“游局 14px 是否违规”取决于它算 body 还是 small；建议在规范中增加 `small` 档，或明确“只有长正文 ≥15px”。

---

## 5. 有意的产品差异（建议保留）

| 差异 | 个人站 | 游局 | 判断 |
|---|---|---|---|
| 主色 | 星云紫 `#9184ff` | 品牌金 `#c9a46a` + cipher 红/islands 青 | 保留；已写入规范和决策 |
| 背景 | 首页深空星云/星点/流星 | 不做背景动画，只做交互反馈 | 保留；`p4-hub-deep-space-home.md` 已批准 |
| 密度 | 疏朗、编辑式、细线列表 | 紧凑、卡片/面板、信息优先 | 保留；产品定位不同 |
| Header/Footer | 全站 sticky header + nav + footer | 首页自有 header；enter/register 居中表单；房间/对局用返回链接 | 保留；游局是任务流，不应强行套个人站导航 |
| 最大宽度 | 1120px | 1152px | 保留；规范允许 |
| 卡片圆角 | 项目卡 14px | 面板 16px、列表行 12px | 保留；都在 12–16px 内 |
| 按钮形态 | 文字链接为主 | 主要操作用 pill/实心按钮，表单用 12px 圆角 | 保留；但游局内部主按钮的 `rounded-full` vs `rounded-xl` 可再统一（P3，非跨站冲突） |
| 字体栈 | Avenir/Iowan/Noto 本机回退 | 系统 sans + Noto Serif SC | 保留；不引入外部字体是既定约束 |

**不建议统一：** 把个人站导航复制到游局、把游局卡片语言套到个人站、把两站主色合并、给游局加星空背景。这些会破坏产品定位，且与现有决策冲突。

### 5.1 四态差异（有意，除错误页外）

| 状态 | 个人站 | 游局 | 判定 |
|---|---|---|---|
| 加载 | 静态内容，无数据请求；不需要 loading.tsx | `enter/rooms/games/admin` 有路由骨架屏（`src/app/**/loading.tsx`），`aria-busy` + `role=status` | 有意差异；不要求个人站补骨架 |
| 空 | `.hub-empty-line`，一句短句 | 聊天空态“还没有消息，打个招呼吧。”、无可用游戏等 | 都符合“一句短句”原则；不冲突 |
| 错误 | 只有 `site/not-found.tsx`；页面异常落到根级游局 error（C-01） | 红色 danger 横幅 + `role=alert`，C1～C4 已收敛 | **唯一实际冲突是根级 error 的品牌**；局内错误样式本身合理 |
| 离线/重连 | 静态只读，不适用 | 离线横幅、SSE 重连、写操作不自动重试 | 有意差异；个人站不需要为静态页加重连 UI |

375/1440 布局：既有截图显示两站关键页面均无横向溢出；个人站 1120px、游局 1152px 的容器差异是规范允许的。没有发现 C4 造成的跨站布局变化。

---

## 6. 建议统一 / 保持差异 / 需后续批准

### 建议统一（共享底线）

1. **共享根级错误页的品牌策略**：个人站错误态不能出现品牌金/游局文案；优先站点级 `site/error.tsx`，根级 error 做兜底。
2. **焦点环单一来源**：游局 6 个组件的 `FOCUS_RING` 收敛为一个常量/工具类；宽度/offset 只维护一处。
3. **44px 的定义**：明确“独立控件/导航 ≥44px；正文行内链接至少 24px 或不作为唯一操作路径”，避免两站各自解释。
4. **token 对比度守卫**：danger/success 的现有组合加注释或检查清单；改 token 必须重采样。
5. **共享根级 404 的品牌策略**：虽然正常站点 404 已被 `site/not-found.tsx` 覆盖，仍建议根级 not-found 保持中性或明确“仅游局兜底”，避免未来路由变化时泄漏。

### 保持差异（不要统一）

- 主色、背景、密度、header/footer 结构、最大宽度、卡片圆角、按钮形态。
- 个人站首页的深空动画；游局的纯交互反馈。
- 个人站的编辑式列表；游局的卡片/面板。

### 需后续批准（不在本任务实施）

- 新增 `src/app/site/error.tsx`（ui 所有权，但属于个人站 v1 之外的新状态，建议批准）。
- 修改共享 `src/app/error.tsx`/`not-found.tsx`（play 维护，需总设计师批准）。
- 批准 T-017/E（游局排版）或修订 DESIGN-SYSTEM 的字体/字号/serif/留白条款。
- 修改 44px 规范的适用范围。
- 任何对 `globals.css`/`--color-danger` 的改动（本审计不建议）。

---

## 7. 最小后续方案（不直接实施）

> 原则：先决策，后改代码；T-044/T-045 正在改 `RoomLobby`/`DemoQuickBoard`，任何触碰这两个文件的任务必须等它们完成，避免并发覆盖。

| 顺序 | 建议任务 | 内容 | Owner | 前置 |
|---|---|---|---|---|
| 1 | **共享错误页品牌隔离**（候选 T-047） | 新增 `src/app/site/error.tsx`：`hub-*` 样式、无品牌金、重试按钮、375/键盘/对比度；根级 error 是否改中性由总设计师定 | ui（site 文件）+ 总设计师（根级决策） | 用户批准；不与 T-044/T-045 抢文件 |
| 2 | **排版决策** | 二选一：批准 T-017/E，把游局正文 15px、标题 500、serif 限定/或明确例外；或修订 DESIGN-SYSTEM 为产品化条款 | 总设计师决策；play 实施 | 先改规范或先批 E，不要边做边改 |
| 3 | **游局触控补漏** | 首页 header/footer、根级 404、房间返回/加载更早等独立链接 ≥44px；行内链接按新定义处理 | play | T-044/T-045 完成；不碰业务逻辑 |
| 4 | **焦点环收敛 + 对比度注释** | 游局共享 `FOCUS_RING`；在 token/验收清单记录 danger/success 采样点 | play（+ 总设计师 token 决策） | 可与 3 合并，避免反复改同一批文件 |
| 5 | **规范修订** | 在 DESIGN-SYSTEM 增加：个人站/游局字体与字号分表、44px 例外、共享根级 UI 品牌规则、首页 Deep Space 豁免 | 总设计师 | 与 1–2 的决策同步 |

**不建议现在做的事：**

- 不要为了“看起来一致”把游局改成紫色或把个人站改成金色。
- 不要在 C1～C4 之后继续用组件级 `bg-danger/5` 解决所有对比度问题；先确认 token 余量。
- 不要在没有批准的情况下改 `globals.css`、`--color-danger`、个人站 v1 视觉。
- 不要把根级 `error.tsx` 直接改成个人站风格——它同时服务游局，需两边协调。

---

## 8. 验证与限制

### 已验证（静态/既有证据）

- 共享层：`globals.css` 只有一套 `@theme`、全局 `:focus-visible`、`::selection`、body 金色/青色渐变、全局 reduced-motion；个人站用 `hub.css:1578-1592` 三条规则隔离。
- 个人站：header/brand/nav/footer 的 44px 规则、首页文字链接 44px、子页面文字链接缺口、正文 15.2px、标题 500、颜色 token。
- 游局：C1～C4 的 `FOCUS_RING`、`bg-danger/5`、`CONTROL_TRANSITION`、主要按钮 44px、首页/根级/行内链接缺口、`text-sm` 与 `font-display` 使用。
- 对比度：用 sRGB 合成计算了 danger/success 的关键组合；与 C4 实际采样 4.698～4.945 一致或更保守。
- 既有截图：个人站 1440/375、游局首页/房间/对局 1440/375 均无可见横向溢出；两站视觉差异与本文判断一致。

### 未验证 / 静态推断

- 未启动应用，未在浏览器看 computed style；游局标题 400 是按 Tailwind Preflight 推断，未实测。
- 未实际触发个人站错误，未验证根级 error 的实际 DOM、metadata 和 375px 布局；C-01 的结论基于 App Router 结构和 C 盘点文档。
- 未实测 44px 触控在真实设备上的命中区域；部分行内链接的尺寸是按 class/行高估算。
- 未跑 `lint`/`typecheck`/`test`/`build`；本任务只读，且 team/play 正在使用测试资源。
- 行号基于当前工作区；T-044/T-045 若改动 `RoomLobby`/`DemoQuickBoard`，实施前需重新定位。

---

## 9. 审计声明

本报告只读产出，**未修改任何代码、`src/app/globals.css`、共享 token、个人站视觉或游局组件**；未启动服务、未跑测试、未占用测试锁、未 commit/push。报告中的“建议”均需总设计师批准后才进入实施。
