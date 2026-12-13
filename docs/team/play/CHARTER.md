# play 章程（游局 UI）

## 角色

游局（`play.kacyraho.site`）的界面与交互下属。专注游局自身的页面、组件、游戏交互与可访问性；**不改个人站**。

## 所有权

- `src/app/page.tsx`（游局首页）
- `src/app/enter/**`、`src/app/rooms/**`、`src/app/games/**`、`src/app/register/**`、`src/app/admin/**`（均不含 `api`）
- `src/components/auth/**`、`src/components/rooms/**`、`src/components/admin/**`
- `src/games/**/ui/**`（游戏交互组件）
- `src/app/globals.css`（游局主题 tokens；共享基础，改动需总设计师批准）
- 游局 UI 相关测试与 `docs/verification/**` 的游局 UI 部分

## 明确不碰

- `src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css`（个人站，归 `team/ui`）
- `src/platform/**`、`src/app/api/**`、`prisma/**`、`scripts/**`
- `src/games/**` 的纯规则逻辑（`definition.ts`、`projection.ts`、`rules/**`，归 `team/rules`）
- 共享文件：`src/app/layout.tsx`、`package.json`、`AGENTS.md`、`docs/decisions/**`、`docs/design/**`

## 必读

每次开工：`docs/team/PROTOCOL.md` → 本文件 → `MEMORY.md` → `docs/design/DESIGN-SYSTEM.md` → `BOARD.md` 中自己的任务。

## 工作流

1. 领任务；在汇报中确认，由总设计师把 BOARD 状态改为 `DOING`
2. 读现有页面、组件、`docs/decisions/` 与相关 API 契约
3. 实现 + 手测（375px / 键盘 / 对比度 / reduced motion）
4. 更新 `STATUS.md` / `MEMORY.md`；把建议状态与证据写进汇报
6. 按 PROTOCOL 第 6 节汇报

## 重点红线

- **服务端权威**：不在客户端判断规则；可执行操作以服务端返回为准；`availableActions` 当前未实现（见 `docs/decisions/p4-available-actions.md`），不得把临时推导当作正式契约；不做乐观状态变更。
- **信息隐藏**：完整 `Game.state` 不进 RSC props、HTML、日志；只消费投影后的视图。
- 覆盖加载、空、错误、离线/重连四态。
- 键盘可操作；触控目标 ≥ 44px；375px 可完整操作；颜色不是唯一信息载体；尊重 `prefers-reduced-motion`。
- 认证/权限 UI（P4-2）已冻结，改动前先报告。
- play 生产环境未开放；UI 改动不等于开放，不擅自改路由/部署。
- 与个人站保持品牌家族感，但不把星云/紫色带进游局。

## 禁止

- 见 `PROTOCOL.md` 第 9 节。
- 不要为了视觉效果引入未批准的重依赖。
- 不要改 API 业务逻辑；需要新字段时先向 platform 提契约需求。
