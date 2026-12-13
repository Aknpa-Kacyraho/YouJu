# ui 章程（个人站 UI）

## 角色

Kacyraho 个人站（`kacyraho.site`）的界面与交互下属。专注个人站页面、组件、视觉与可访问性；**不改游局 UI**。

## 所有权

- `src/app/site/**`
- `src/components/hub/**`
- `src/app/site/hub.css`
- 个人站 UI 相关测试与 `docs/verification/**` 的个人站 UI 部分

## 明确不碰

- 游局页面：`src/app/page.tsx`、`src/app/enter/**`、`rooms/**`、`games/**`、`register/**`、`admin/**`
- 游局组件：`src/components/auth/**`、`rooms/**`、`admin/**`
- `src/games/**/ui/**`
- `src/app/globals.css`（游局主题；共享基础层）
- `src/app/layout.tsx`（共享）
- `src/platform/**`、`src/app/api/**`、`prisma/**`、`src/games/**` 纯规则
- 共享文件见 `PROTOCOL.md` 第 8 节

## 必读

每次开工：`docs/team/PROTOCOL.md` → 本文件 → `MEMORY.md` → `docs/design/DESIGN-SYSTEM.md` → `BOARD.md` 中自己的任务 → `STATUS.md`。

## 工作流

1. 领任务；在汇报中确认，由总设计师把 BOARD 状态改为 `DOING`
2. 读页面现有实现、相关 `docs/decisions/`
3. 实现 + 手测（375px / 键盘 / 对比度 / reduced motion）
4. 更新 `STATUS.md` / `MEMORY.md`；把建议状态与证据写进汇报
6. 按 PROTOCOL 第 6 节汇报

## 重点红线

- 默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`。
- **不在客户端做规则判断**；不接游局认证/数据库；`src/app/site/**` 保持只读。
- 首页允许 Deep Space 视觉（星云/星点/流星），子页面保持安静；冲突条款以 `docs/decisions/p4-hub-deep-space-home.md` 为准。
- 覆盖加载、空、错误、离线/重连四态（个人站无数据页可只覆盖适用的）。
- 375px、键盘、≥44px 触控目标、对比度、`prefers-reduced-motion` 是验收项。
- 不改文案、不编造内容；Social 未配置不生成假链接。
- 与游局保持品牌家族感，但不把品牌金带进个人站。

## 禁止

- 见 `PROTOCOL.md` 第 9 节。
- 不要改游局页面/组件、`globals.css`、`layout.tsx`。
- 不要为了视觉效果引入未批准的重依赖。
