# Active Board

> 唯一任务真相。只放活跃任务：TODO / DOING / REVIEW / BLOCKED。
> DONE / CANCELLED 当天移入 archive/YYYY-MM.md。
> 列固定；单元格不换行；多段内容放 reports/T-xxx.md。

## 活跃任务

| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |
|---|---|---|---|---|---|---|
| STUDIO-MEDIA-02 | M2 统一媒体上传/媒体库 | 总设计师 | REVIEW | `studio-media-m2.md`；隔离 E2E 通过；生产管理员真实上传、代理链路、真实媒体恢复待验证 | studio-media-m2.md | - |
| T-111 | 移动端触屏闪烁修复 | ui | REVIEW | `mobile-tap-flash.md`；关闭 tap highlight、补 html 深色底、移动端移除全屏 soft-light 颗粒层 | mobile-tap-flash.md | - |
| T-020 | 正式 `availableActions` 字段 | platform + rules | BLOCKED | 前置：正式游戏接入；投影/测试/UI 只读 | - | 前置：正式游戏接入；短期方案见 `docs/decisions/p4-available-actions.md` |
| T-026 | 方案 C：`Last-Event-ID` 回放 | platform | BLOCKED | 仅在需要事件级回放时启动 | - | 仅在需要事件级回放时启动 |
| T-036 | P4-3 P2：告警 / logrotate / 飞书 / Caddy 日志 / ALS | platform | BLOCKED | 需另行批准；不自动进入 | - | 需另行批准；不自动进入 |
| T-070 | 真实玩家反馈 | 总设计师 + 用户 | BLOCKED | 真实网址异地联机；观察时长/沟通/策略/重玩意愿/反馈入口 | - | 依赖 T-076 上线；不做试玩专用环境 |
| T-071 | 规则定稿/迭代 | rules + 总设计师 | BLOCKED | 根据真实玩家反馈调整 2p 参数；再评估 3p/4p | - | 依赖 T-070 真实反馈 |
| T-076 | 生产上线门禁 | platform | BLOCKED | `t-076-production-cutover-20261128.md`；A/B/C/D 完成；管理员已创建；play 仍 404 | t-076-production-cutover-20261128.md | P4-1 真实备份/独立恢复、生产 migration 兼容、正式上线；需 VPS/部署授权 |
| T-005 | `src/app/site/**` 补 ESLint 边界规则 | platform | TODO | 规则生效；site 无 `@/platform/*`、`@prisma/*` 导入；ui 提供边界清单 | - | - |
| T-006 | 修订 `docs/decisions/` 中“生产 identity 未生成”的陈旧表述 | 总设计师 | TODO | 与 `AGENTS.md` 当前状态一致 | AGENTS.md | - |
| T-007 | 补全 rules 章程/记忆的长期契约与 `rulesVersion` | rules | TODO | 覆盖 `PersistentGameDefinition`、`rulesVersion`、settle 确定性 | - | - |
| T-008 | 修正 `AGENTS.md` 第 4 节游戏契约表述 | 总设计师 | TODO | 快速 / 长期契约分开表述 | - | - |
| T-017 | 游局排版一致性（拆 token 调整 / 逐页验收两子批次） | play | TODO | 15px / 字重 500 / serif 限定 / 留白；逐页截图 | - | - |
| T-113 | 星渡 P2 遗留 5 项（周榜归档 / auth.json 双损恢复 / 导入清理原子性 / gacha 保底与 now 注入 / session.enter 幂等） | 总设计师 | TODO | 五项均有现状锚点、候选修复与验收点；逐项关闭，不改变 v1.3.4 已发布行为 | `docs/verification/starfall-p2-backlog.md` | 独立排期，不阻塞发布 |
