# T-069 《共谋》2 人本地可玩原型：实现与验证

> 日期：2026-11-27
> 状态：**DONE（原型与文件验证）；真人 3–5 次试玩未执行。**
> 范围：`tools/coop-prototype/**`、本报告、`docs/team/play/STATUS.md`、`docs/team/play/MEMORY.md`。
> 未改：`src/**`、`scripts/coop-sim.mjs`、`package.json`、`prisma/**`、`src/app/error.tsx`、`src/app/not-found.tsx`、`src/app/globals.css`。
> 未做：commit/push、部署、VPS/生产连接；play 仍全路径 404。

## 1. 交付物

| 文件 | 说明 |
|---|---|
| `tools/coop-prototype/index.html` | 页面骨架、四态容器、页脚规则速览与重开入口 |
| `tools/coop-prototype/styles.css` | 深色游局风格、375px、44px 控件、焦点环、reduced motion |
| `tools/coop-prototype/app.js` | 同屏 handoff、通讯/行动面板、棋盘、公共线索、日志、结算、seed/URL、错误/离线 |
| `tools/coop-prototype/rules.mjs` | 自包含 2p 规则：seed 生成、线索、行动、故障、投影、结算 |
| `tools/coop-prototype/server.mjs` | 零依赖本地静态服务器（127.0.0.1:3130） |
| `tools/coop-prototype/self-test.mjs` | 17 项规则自测 |
| `tools/coop-prototype/README.md` | 启动、操作、边界 |
| `tools/coop-prototype/PLAYTEST.md` | 3–5 次真人试玩观察表（待执行） |
| `tools/coop-prototype/RULES-MAPPING.md` | 与 `docs/rules/coop.md` 的逐项映射与偏差 |

## 2. 实现摘要

- **规则**：6×6、3 个不重叠 2×2 目标区、3 个模块、8 回合、压力 3、第 2/4/6 回合末故障；`mark/place/rotate/swap/repair/pass`；2/1 安装授权；压力失败强制失败；8 回合结算。
- **seed**：自包含 PRNG（`hashSeed` + Mulberry32 风格），生成与故障都由 `seed` 派生；同 seed 同状态；不使用 `Math.random`/`Date.now` 参与规则。
- **线索**：2p 固定 6 条精确线索交叉分配，每人 3 条；并集唯一、任何单人不足；公开后进入公共面板。
- **投影**：`viewFor(state, seat)` 不含 `seed`/`solution`/其他玩家未公开线索；`outcome` 仅结算返回；日志不写未公开线索正文。
- **UI**：同屏 handoff 遮罩（确认前不渲染私有线索/行动）、免费公开 1 条、行动表单、公共线索、日志、目标区/模块/授权公开信息、结算复盘、换/同 seed 重开。
- **四态**：初始 loading；公共线索/日志空态；规则错误 `role="alert"` + 聚焦；离线横幅（本地可继续）；reduced motion。
- **服务**：只绑定 `127.0.0.1`、只服务本目录、`no-store`、CSP、路径穿越防护。

## 3. 验证命令与结果

### 3.1 规则自测

```powershell
node tools/coop-prototype/self-test.mjs
```

结果：**17 passed, 0 failed**。覆盖：

1. 同 seed 深相等 / 不同 seed 不同；
2. 空 seed 归一化、非 2p 拒绝；
3. 3 个不重叠区、每区 ≥3 自由格、真实接口不在障碍；
4. 每人 3 条线索；单人不足；并集唯一且等于真实解；
5. 投影不返回 solution/seed/他人未公开线索/结算前 outcome；
6. 公开线索进入公共面板；日志不含线索正文；
7. 非法行动不修改原状态；错误码稳定；
8. 第 2 回合通讯从座位 1 开始，不跳过玩家；
9. mark 非法区/格/障碍拒绝；合法标记推进；
10. 货舱安装授权；迁移已安装模块不需授权；
11. 两个货舱模块交换拒绝；两个已安装交换；
12. 维修压力/泄漏；无目标拒绝；
13. 第 2 回合末故障：压力 +1、泄漏、已安装模块旋转 +1；
14. 压力 3 立即失败（优先于目标完成）；
15. 第 8 回合全对获胜 / 未完成失败；
16. 结算后投影才含真实解与全部线索；
17. 4 个固定 seed 完整局可结束、状态可 JSON 序列化。

额外生成健壮性检查：`fuzz-0` 到 `fuzz-499` 共 500 个 seed，全部 3 区不重叠、每区 ≥3 自由格、真实接口不在障碍、线索并集唯一且单人不足、状态可 JSON 往返；无失败。

### 3.2 静态检查

```powershell
npx.cmd eslint tools/coop-prototype --no-warn-ignored
```

结果：**无输出，通过**（ESLint 0 error / 0 warning）。  
修过 Next 规则 `@next/next/no-assign-module-variable`：局部变量不叫 `module`，属性名仍为 `module`。

### 3.3 本地服务器

```powershell
node tools/coop-prototype/server.mjs
```

结果：监听 `http://127.0.0.1:3130`；`GET /?seed=smoke` 返回 200 `text/html; charset=utf-8`；`GET /app.js` 返回 200 `text/javascript`；`Cache-Control: no-store`、CSP 生效。

### 3.4 浏览器 smoke（Chromium，`browse` 工具）

种子 `smoke`，实际 UI 操作：

1. 第 1 回合 handoff 玩家 1 → 公开“PWR 的接口在 α 区”；
2. handoff 玩家 2 → 公开“α 区的接口在 E2”；
3. 玩家 1 handoff → `mark α E2`；
4. 玩家 2 handoff → `place PWR → α`；
5. 第 2 回合 handoff 玩家 2 → 公开“ESC 在 γ 区”；
6. 玩家 1 → 公开“O2 在 β 区”；
7. 玩家 2 → `mark β A1`；
8. 玩家 1 → `rotate PWR`（← → ↑）；
9. 第 2 回合末故障：日志出现“临时泄漏出现在 F5”“α 区的 PWR 被旋转到 →”“压力升至 1/3”；
10. 之后通过 UI 的 pass 按钮推进到第 6 回合压力 3 结算。

结算截图/检查：

- 标题“任务失败”，原因“压力过高，空间站失效”，完成度 `0/3`；
- α：模块 PWR ✓、格 E2 ✓、朝向 ← ✗（要求 ↑）；
- β：模块未安装 ✗、格 A1 ✓、朝向 — ✗；
- γ：模块未安装 ✗、格未标记 ✗、朝向 — ✗；
- 统计：公开线索 4 次、故障 3 次、棋盘行动 12 次；
- 完整日志 33 条；真实解 α=PWR@E2、β=O2@A1、γ=ESC@E4；
- 结算按钮“换新 seed 再来一局 / 同 seed 重开 / 复制 seed”。

> 说明：自动化工具在个别表单按钮上出现一次点击未触发的现象；用同一表单的原生 `requestSubmit()` 复核成功，说明是自动化点击/焦点时序问题，不是规则或表单结构错误。handoff、公开线索、行动类型选择、结算按钮均通过真实点击/键盘 Enter 验证。

### 3.5 375px 与触控目标

`browse.emulate` 设为 375×812：

- `document.documentElement.scrollWidth = 375`，`window.innerWidth = 375`，**无横向溢出**；
- 棋盘宽 313px，6 列格子 49×49px；
- handoff 按钮 141×44；结算按钮 310×44；页脚重开按钮 168×44；
- 行动表单 `select` 313×44，提交按钮 167×44；
- 目标区背景/边框在 375px 可区分，区名+朝向角标、障碍/泄漏符号、区卡片文字同时提供信息。

### 3.6 键盘

- `browse.press` 聚焦 handoff 按钮并 Enter → 显示私有线索；
- 聚焦“公开这条”并 Enter → 公开线索、切换到下一位玩家；
- 行动类型按钮可用 Enter 激活；行动表单为原生 `select`/`button`，Tab 可达；
- 页脚重开按钮为原生按钮；`summary` 可键盘展开；
- 错误后 `role="alert"` 的 `#error-banner` 获得焦点。

### 3.7 错误 / 离线 / reduced motion

- 构造非法 mark（区 9）提交：顶部显示“行动未执行：目标区不存在”，`role="alert"` 可见并聚焦；日志/回合不变。
- `browse.emulate({ offline: true })`：`navigator.onLine=false`，显示“离线：本原型不需要网络，可继续游戏。”；恢复后隐藏。
- `browse.emulate({ reducedMotion: "reduce" })`：`matchMedia` 为 true，按钮 `transition-duration` 约 `1e-05s`。
- 公共线索/日志空态为短句；初始 `#app` 显示“正在生成空间站…”。

### 3.8 对比度（计算值）

| 组合 | 对比度 |
|---|---|
| 正文 `#e8edf2` / canvas `#0d1014` | 16.19:1 |
| 正文 / surface `#141a21` | 14.86:1 |
| muted `#9aa8b5` / surface | 7.21:1 |
| muted / surface-raised `#1b232c` | 6.53:1 |
| 品牌金 `#c9a46a` / surface | 7.50:1 |
| 品牌金按钮文字 `#1a1308` / `#c9a46a` | 7.89:1 |
| danger `#e07a6a` / surface | 5.97:1 |
| success `#7fc79a` / surface | 8.79:1 |
| warning `#d9a85f` / surface | 8.10:1 |
| danger banner 文字 / 实际合成背景 | 12.21:1 |
| warn banner 文字 / 实际合成背景 | 13.30:1 |
| notice banner 文字 / 实际合成背景 | 13.66:1 |

## 4. 风险与未验证

1. **真人试玩未执行**：`PLAYTEST.md` 是模板；不能把本次 smoke 当 3–5 次真人结论。沟通、指挥集中度、handoff 偷看、趣味性均未验证。
2. **线索简化**：固定 6 条精确线索，不是规则文档的 11 类线索池；推理层次和平衡可能比正式生成器浅。不要用本原型的胜率改正式规则。
3. **客户端权威**：规则在浏览器执行，完整 state 在本地内存；本原型不是防作弊/安全边界。正式实现必须服务端权威、投影、事务、幂等/并发。
4. **仅 Chromium**：浏览器 smoke 使用 Chromium + viewport 模拟；未测 Firefox/Safari、真实 iOS/Android、真实触控键盘。
5. **无持久化**：刷新丢失进度；同 seed 可重开，但不会恢复行动序列。
6. **只跑局部检查**：未跑 `npm run verify`、全量 test、build；T-069 明确不跑。ESLint 只检查 `tools/coop-prototype`。
7. **服务端安全**：本地服务器只绑定 loopback、只服务本目录；未做生产反代/SSE/重启验收。
8. **复制 seed**：使用 Clipboard API；浏览器 smoke 未单独验证复制成功/失败提示（失败会显示手动选择提示）。
9. **规则边界**：3p/4p、线索生成器重试、主题上限、正式 `availableActions`、房间 rematch 均未实现。

## 5. 边界确认

- 未修改 `src/**`、`scripts/coop-sim.mjs`、`package.json`、`prisma/**`、`src/app/error.tsx`、`src/app/not-found.tsx`、`src/app/globals.css`。
- 未新增依赖、未新增 package script、未建构建管线。
- 未 commit/push、未部署、未连接 VPS/生产、未改生产配置。
- play 仍全路径 404；本原型不影响开放状态。
- 新增文件仅在 `tools/coop-prototype/**`、本报告、`docs/team/play/STATUS.md`、`docs/team/play/MEMORY.md`。

## 6. 下一步

1. 按 `PLAYTEST.md` 跑 3–5 次真人试玩，至少更换 3 个 seed；记录公开线索顺序、handoff 合规、授权困惑、故障反应。
2. 根据试玩只调整原型参数或 UI；规则变更交 `docs/rules/coop.md` 负责人，不直接改正式规则。
3. 试玩结论写入新验证报告，更新 BOARD T-070/T-071；正式实现前补服务端权威、投影、并发和 3p/4p。
