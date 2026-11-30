# 任务板

> 唯一任务真相。状态：`TODO` / `DOING` / `REVIEW` / `DONE` / `BLOCKED`。
> 总设计师维护任务卡；下属只更新自己任务的状态与证据（并行时由总设计师统一写）。

## 恢复记录

- 2026-11-29 总设计师恢复：读 `PROTOCOL` → `ARCHITECT` → `BOARD` → `sessions.json` → platform/rules/ui 三份 `STATUS.md`；三个原 session 续接 ping 全部返回，无 `SESSION-LOST`，sessionID 均有效、无需新建；本轮未 ping play。`DOING`/`REVIEW` 均为空；阻塞仍为 T-076(E)、T-070、T-071、T-012、T-020、T-026、T-036。`ui/STATUS.md` 停在 2026-11-27 且把 T-056/T-057 写成“待验收”，经 ui 确认是状态文件未同步，以本文件 DONE 为准。恢复后已同步 `ui/STATUS.md`（当前任务/验收状态）与 `sessions.json`（`updatedAt`、四个 `lastTask`）。

## 当前冲刺

| ID | 任务 | Owner | 状态 | 验收标准 |
|---|---|---|---|---|
| T-009 | 个人站首页 Deep Space 视觉升级（仅 `kacyraho.site` 首页） | ui | DONE | 1440/375 无溢出；reduced motion；lint/typecheck/test/build |
| T-010 | play 入职 + 游局 UI 盘点 | play | DONE | 边界复述；页面/组件/四态/a11y 缺口清单 |

## Studio M2 验收冻结（2026-11-30）

状态：**Implemented & Deployed, Pending Production Acceptance**（`youju:0.1.20` / `ac8f2d5` / tag `youju-0.1.20`）。冻结 M2 功能开发，不开发 M2.1，不重构媒体存储，不为 Agent 浏览器单独开生产权限。

| 阻塞 | 解除条件 |
| --- | --- |
| 管理员访问 | 正常管理员会话可用，能打开 `/studio/media` |
| 上传链路 | 真实上传 JPEG/WebP，媒体列表与公开页读取成功 |
| 备份恢复 | 含真实媒体的快照生成成功，并用 VPS 外 age identity 在隔离目录恢复验证 |

三项全部完成后，才更新 verification 文档并把 M2 改为 `DONE / Production Accepted`。

## 待分配：团队与规范

| ID | 任务 | Owner | 状态 | 验收标准 |
|---|---|---|---|---|
| T-005 | `src/app/site/**` 补 ESLint 边界规则 | platform（ui 提供清单） | TODO | 规则生效；site 无 `@/platform/*`、`@prisma/*` 导入 |
| T-006 | 修订 `docs/decisions/` 中“生产 identity 未生成”的陈旧表述 | 总设计师 | TODO | 与 `AGENTS.md` 当前状态一致 |
| T-007 | 补全 rules 章程/记忆的长期契约与 `rulesVersion` | rules | TODO | 覆盖 `PersistentGameDefinition`、`rulesVersion`、settle 确定性 |
| T-008 | 修正 `AGENTS.md` 第 4 节游戏契约表述 | 总设计师 | TODO | 快速 / 长期契约分开表述 |
| T-012 | 把 1+N 协作抽成 `team-orchestrator` skill | 总设计师 | BLOCKED | 前置：≥2 个完整周期 + 恢复一次 |
| T-015 | `availableActions` 文档澄清 + ADR（短期方案） | 总设计师 | DONE | 文档改为事实；ADR 记录长期补齐条件 |
| T-020 | 补齐 `availableActions` 正式字段 | platform + rules | BLOCKED | 前置：正式游戏接入；投影/测试/UI 只读 |
| T-036 | P4-3 P2：告警 / logrotate / 飞书 / Caddy 日志 / ALS | platform | BLOCKED（暂缓） | 需另行批准；不自动进入 |

## 待分配：游局 UI 缺口（来自 T-010）

> P1 首批 A 已批准（2026-11-27）；T-027、T-018 静默失败并入 T-016。B/C/D/E 后续逐项批准。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-017 | 游局排版一致性（拆 token 调整 / 逐页验收两子批次） | play | P1 | TODO（后续 E 批） | 15px / 字重 500 / serif 限定 / 留白；逐页截图 |
| T-041 | 游局 UI P1-C2：房间无障碍修复 | play | P1 | DONE（2026-11-27） | `docs/verification/play-ui-p1-c2-acceptance.md`；51/273；44px/label/alert/status/焦点/375 通过 |
| T-042 | 游局 UI P1-C3：游戏无障碍修复 | play | P1 | DONE（2026-11-27） | `docs/verification/play-ui-p1-c3-acceptance.md`；51/273；真实 4 人局；alert 去重/44px/焦点/375/1440 通过 |
| T-043 | 游局 UI P1-C4：对比度/焦点收尾与抽查 | play | P1 | DONE（2026-11-27） | `docs/verification/play-ui-p1-c4-final-acceptance.md`；C1～C4 全部完成；51/273；真实 4 人局 3 轮 |

## 并行批次：产品体验（2026-11-27 批准）

> 目标：一次安排多个有价值的工作，集中验收。不同文件/无依赖可并行；同一组件只指定一个负责人。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-044 | 游局结算状态修复 + 完整对局结束体验 | play | P1 | DONE（2026-11-27） | `docs/verification/t-044-finish-state-acceptance.md`；真实 4 人局 3 轮；无 0/4/等待；FINISHED 房间结果入口 44px |
| T-045 | 游局大厅/房间/对局体验整体巡查 | play | P1 | DONE（2026-11-27） | `docs/verification/play-experience-audit.md`；P0 已清；P1-1、P2 清单待排期 |
| T-046 | 个人站 vs 游局视觉规范冲突审计 | ui | P2 | DONE（2026-11-27） | `docs/design/personal-vs-play-visual-conflicts.md`；只读；C1～C4 未污染个人站；C-01 根级错误页为唯一实际 P2 |

## 并行批次：产品体验 2（2026-11-27 批准）

> 目标：一次完成房间体验修复、焦点收敛、对比度采样、个人站错误页隔离与 E 规范。不同文件/无依赖并行；同一组件一个 owner。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-047 | 房间游戏列表加载失败提示 + 手动重试 | play | P1 | DONE（2026-11-27） | 失败 alert + 44px 重试；不伪装空态；重试恢复开始入口 |
| T-048 | 房间 P2 快速修复 | play | P2 | DONE（2026-11-27） | 30 字长名 375/1440 无溢出；返回 44px；超上限文案已核对 |
| T-049 | 统一六个组件焦点环常量 | play | P2 | DONE（2026-11-27） | `src/components/focus-ring.ts` 单一来源；C1/C2 品牌金 2px/3px |
| T-050 | danger/success 实际对比度采样与记录 | play | P2 | DONE（2026-11-27） | `t-050-contrast-sampling.md`；4.700～5.144 全部 ≥4.5 |
| T-051 | C-01 个人站独立错误页 | ui | P1 | DONE（2026-11-27） | 生产故障注入通过；header/footer/标题/44px/紫色焦点；retry 可用 |
| T-052 | E 排版规范修订 | 总设计师 | P1 | DONE（2026-11-27） | `DESIGN-SYSTEM.md` + `e-typography-and-touch-spec.md` |
| T-053 | E 排版盘点（只读） | play | P2 | DONE（2026-11-27） | `e-typography-inventory.md`；未实施 |

## 并行批次：产品体验收尾（2026-11-27 批准）

> 目标：完成游局 E 排版、44px 收尾、共享根级错误页中性化；两位设计师并行，文件不重叠。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-054 | 游局 E1/E2/E3 排版实施 | play | P1 | DONE（2026-11-27） | 正文 15px；h1 600/h2 500；serif 白名单；首页/enter/rooms/房间/对局 375/1440 实测 |
| T-055 | 游局独立控件 44px 收尾 | play | P1 | DONE（2026-11-27） | 首页 CTA/页脚、管理员/房间独立链接 44px；行内例外保留 |
| T-056 | 根级错误页中性兜底 + Next16 retry | ui | P1 | DONE（2026-11-27） | 生产故障注入；中性标题/文案/焦点；44px；retry 可用 |
| T-057 | 个人站触控区域收尾（不改视觉） | ui | P2 | DONE（2026-11-27） | nav/文字链 44 高；header/footer 视觉不变；footer 宽度例外 |

## 下一阶段：游戏体验（2026-11-27 批准）

> 从 UI 基础建设转向游戏内容与重复游玩。A 由 play 负责；B 由总设计师出概念。A 的同房间再来一局涉及房间生命周期/API，需先提案，不在 UI 窗口直接改。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-058 | A：再来一局/房间复用方案与安全实施 | play | P1 | DONE（2026-11-27，方案；平台待批准） | `a-rematch-and-quick-start.md`；推荐独立 rematch API；未改状态机/schema |
| T-059 | A：大厅快速开局流程 | play | P1 | DONE（2026-11-27） | 一键创建 6 人房；成功/失败浏览器验收；`t-059-quick-start.md` |
| T-060 | B：2～3 个新游戏概念提案 | 总设计师 | P1 | DONE（2026-11-27） | `new-game-concepts.md`；暗流/共谋/落槌 |
| T-061 | 依赖/工作量/风险评估 | 总设计师 | — | DONE（2026-11-27） | `a-b-game-experience-proposal.md`；平台/引擎/测试/风险 |

### Rematch +《共谋》批次（2026-11-27 批准）

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-062 | Rematch API/事务/并发/权限测试 | platform | P1 | DONE（2026-11-27） | `t-062-rematch-platform.md`；9/9 + 回归 18/18 + 真实连续开局 |
| T-063 | Rematch UI / 结算后再来一局 | play | P1 | DONE（2026-11-27） | `t-063-rematch-ui.md`；房主按钮/成员等待/409/旧局返回大厅 |
| T-064 | 《共谋》规则细化 + 模拟 + 原型 | rules | P1 | DONE（2026-11-27） | `coop.md` + 1000 seeds 模拟；正式实现待 2p 真人 playtest |
| T-065 | P2 ADR rematch 增补 | 总设计师 | P1 | DONE（2026-11-27） | `p2-room-game-lifecycle.md` 第 9 节 |
| T-066 | 集成验收 | 总设计师 | P1 | DONE（2026-11-27） | `rematch-and-coop-final-acceptance.md`；52/282；真实 4 人连续开局 |

- **UI 基础建设收尾完成**：C1～C4、产品体验 1～3 全部 DONE；不再主动安排 UI 规范重构、焦点/字号/间距反复调整、无实际价值的覆盖率测试。
- **保留例外**：Footer 密集导航宽度、`global-error.tsx`、根级 `not-found.tsx`、管理员真实浏览器验收、真实屏幕阅读器、success 对比度余量。记录在案，不阻塞产品开发。
- **下一阶段**：游戏内容、核心玩法、大厅/房间体验。衡量标准：朋友打开游局能顺畅玩一局，并愿意再开一局。
- **P4-1 真实备份/独立恢复**：仍是开放朋友测试的硬性前置；未单独授权前不连接 VPS、不部署、不执行生产 migration。
- **继续冻结**：play 404；不 commit/push。

## 2p《共谋》Web 垂直切片（2026-11-28 完成）

> 策略调整：不再为试玩搭建 Tailscale、远程原型或 staging。开发者在本机跑完整 Web 应用；上线后玩家通过真实网址异地联机，反馈驱动迭代。
> 本地验证覆盖规则、状态流转、权限、并发、投影、断线重连；上线前置仍保留 P4-1、生产迁移兼容和多人安全验收。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-072 | 2p《共谋》GameDefinition + 生成器 + 投影 | rules | P1 | DONE（2026-11-28） | `t-072-073-coop-web-acceptance.md`；120 seeds；投影/规则/集成通过 |
| T-073 | 2p《共谋》正式 Web UI + 房间/开局/rematch 接入 | play | P1 | DONE（2026-11-28） | `t-072-073-coop-web-acceptance.md`；真实双人 Web 流程；375/桌面；SSE |
| T-074 | 多人核心安全验收 | platform | P1 | DONE（2026-11-28） | `t-074-coop-multiplayer-security.md`；4/4；权限/并发/重复/撤销/结束态 |
| T-075 | 上线前置本地部分：反馈入口 + 迁移兼容 | platform + play | P1 | DONE（2026-11-28） | `t-075-feedback-entry.md`、`t-075-local-migration-compatibility.md`；57/311 |
| T-076 | 生产上线门禁：A→B→C→D→E | platform | P0 | BLOCKED（E：管理员 TOTP + ICP 审核中） | `t-076-production-cutover-20261128.md`；A/B/C/D 完成；管理员已创建；play 仍 404 |
| T-077 | Release Candidate Verification + 回滚文档 | 总设计师 | P1 | DONE（2026-11-28） | `t-077-release-candidate-verification.md`；57/313；聚焦安全 52；无生产变更 |
| T-078 | 管理员 TOTP 首次绑定本地浏览器演练 | 总设计师 | P1 | DONE（2026-11-28） | `t-078-admin-totp-browser-drill.md`；11 步全过；375 无溢出；生产未变更 |
| T-079 | 反馈链路可靠性验收 | 总设计师 | P1 | DONE（2026-11-28） | `t-079-feedback-reliability.md`；修复房间码伪造与响应丢失重复提交；57/319 |
| T-080 | 管理台入口 + 邀请码页面 | 总设计师 | P1 | DONE（2026-11-28） | `t-080-admin-invites.md`；创建/撤销/持久化；57/320 |
| T-081 | 个人站 GitHub 项目 + 音乐入口 + About | 总设计师 | P1 | DONE（2026-11-28） | `t-081-personal-site-content.md`；4 个真实仓库；桌面/375；未部署 |
| T-082 | 管理员用户管理 | 总设计师 | P1 | DONE（2026-11-28） | `t-082-admin-users.md`；列表/搜索/筛选/角色/封禁/撤销会话；59/325 |
| T-083 | 我的对局（玩家历史） | 总设计师 | P1 | DONE（2026-11-28） | `t-083-my-games.md`；仅本人参与；公开结果；375 无泄漏 |
| T-084 | 管理员审计日志 | 总设计师 | P1 | DONE（2026-11-28） | `t-084-admin-audit.md`；只读/筛选/详情；60/327 |
| T-085 | 长期游戏管理 UI 第一阶段 | 总设计师 | P1 | DONE（2026-11-28） | `t-085-admin-games.md`；暂停/恢复/锁定/预览；结算/回滚未暴露 |
| T-086 | 长期游戏创建流程 | 总设计师 | P1 | DONE（2026-11-28；用户验收 2026-11-29） | `t-086-long-game-creation.md`；requestId 幂等；创建页；61/332 |
| T-087 | 《共谋》新手试玩准备包 | 总设计师 | P1 | DONE（2026-11-29，自验；待用户复核） | `docs/playtesting/coop-first-playtest-kit.md`；快速开始/事件卡/观察模板/反馈分类；未改规则/迁移 |
| T-070 | 上线后真实玩家反馈（原本地 playtest） | 总设计师 + 用户 | P1 | BLOCKED（T-076） | 真实网址异地联机；观察时长/沟通/策略/重玩意愿/反馈入口 |
| T-071 | 规则定稿 / 迭代 | rules + 总设计师 | P1 | BLOCKED（T-070） | 根据真实玩家反馈调整 2p 参数；再评估 3p/4p |

- **T-067～T-069** 保留为已完成证据；T-069 原型只作规则参考，不接正式实现。
- **2p 优先**：3p/4p 等真实 2p 反馈后再决定，不一次性做全人数。
- **不做**：试玩专用远程环境、公开隧道、staging；play 仍 404。
- **模拟 ≠ 好玩**：官方模拟只用于规则自洽；真实玩家反馈决定迭代。
- **4p 定位**：拒绝“一个辅助位”；2p 保留高张力，3p 作为平衡基准，4p 必须有真实信息/决策价值。
- **《暗流》《落槌》**：继续暂缓。
- **P4-1**：A-D 真实备份/离线副本/独立恢复/生产迁移已完成；生产管理员 TOTP/E 仍是开放硬门禁。
- **T-075 本地部分（DONE，2026-11-28）**：三条 pending migration 已在旧库副本上应用并回滚演练通过（`t-075-local-migration-compatibility.md`）；站内反馈表 + 管理员只读列表已完成（`t-075-feedback-entry.md`，3/3，375/桌面）。
- **T-076 生产门禁（BLOCKED，E）**：A 只读审计、B 真实备份+离线副本、C WSL2 独立恢复、D 生产迁移/新镜像已完成；管理员 `kacyraho@163.com` / `Kacyraho` 已创建（ADMIN/ACTIVE/account=1/Session=0/TOTP 未绑定）。E 仍 BLOCKED：TOTP 未绑定 + **ICP 个人备案已提交、审核中**；`play` 被 DNSPod webblock 拦截（HTTP 302、HTTPS reset；VPS 本机 404；根域当前可打开但不代表合规）。证据 `t-076-production-cutover-20261128.md`。
- **T-078 管理员 TOTP 本地演练（DONE，2026-11-28）**：独立 e2e 库 + 本地 dev 覆盖未登录/玩家/首次绑定/错误码/正确启用/重新登录/恢复码一次性/反馈页 11 步全过；375 无溢出、无过小按钮；真机扫码与生产绑定未验证。证据 `t-078-admin-totp-browser-drill.md`。
- **T-079 反馈可靠性（DONE，2026-11-28）**：正常提交/刷新不重提/请求失败不虚报/响应丢失幂等/分页并列时间/权限/隐私边界全过；修复 `roomCode` 未校验房间成员、响应丢失重试创建重复反馈；无新迁移；全量 57/319。证据 `t-079-feedback-reliability.md`。
- **T-076 临时白名单已回滚**：曾按授权仅允许 `156.243.244.147` 访问 play 用于 TOTP；因域名外部阻断无法完成，Caddyfile 已恢复 play 全路径 404。
- **T-076 已完成的运维底座**：`BACKUP_AGE_RECIPIENT` 已配置；每日 03:15 备份 cron + logrotate 已安装；tools 0.1.2 修复 staging 明文残留；旧镜像 `youju:0.1.0` 与迁移前备份保留作回滚。
- **T-087 完成后游局停止开发（2026-11-29）**：游局试玩材料已就绪；重启条件为 ICP 通过、生产管理员 TOTP 绑定、至少一组真实玩家完成试玩、拿到可依据的反馈。此前游局不做 3P/4P、不做正式长期游戏、不扩张管理台；个人站独立继续（T-088 起）。

## 待分配：游局 SSE 修复（来自 T-014）

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-026 | 方案 C：`Last-Event-ID` 回放 | platform | P2 | BLOCKED（非首选） | 仅在需要事件级回放时启动 |

## 个人站视觉升级（2026-11-29 批准）

> 游局等待 ICP 与真实玩家；个人站不受备案影响，可独立继续。T-088 起解除“个人站视觉 v1 冻结”，允许体验/视觉升级；不编造内容、不部署、不改线上。

| ID | 任务 | Owner | 优先级 | 状态 | 验收标准 |
|---|---|---|---|---|---|
| T-088 | 个人站视觉系统与首页体验升级 | ui | P1 | DONE（2026-11-29，总设计师验收） | `t-088-personal-site-visual-upgrade.md`；4 个 GitHub 项目双处展示；音乐外链；375/768/1440；61/332 |
| T-089 | 页面转场与微交互细化 | ui | P1 | DONE（2026-11-29，总设计师验收） | `t-089-motion-microinteractions.md`；轻量 CSS 反馈；触屏重置；reduced motion；61/332 |
| T-090 | Projects 项目详情页与技术展示 | ui | P1 | DONE（2026-11-29，总设计师验收） | `t-090-project-detail-pages.md`；5 个详情页；1 H1/4 H2；pager 循环；375/768/1440；61/332 |
| T-091 | 个人站 SEO / 无障碍 / 性能专项 | ui | P1 | DONE（2026-11-29，总设计师验收） | `t-091-seo-accessibility-performance.md`；11 页元数据/OG/Twitter；status/version/license/tags；a11y 修复；性能基线；61/332 |
| T-092 | 个人站星庭视觉升级 | ui + 总设计师 | P1 | DONE（2026-11-29，总设计师验收） | `t-092-celestial-garden.md`；M 角色/星海背景/星花轨道；LCP 300/168/188ms、CLS 0；61/332 |
| T-093 | 个人站新版上线（youju:0.1.4） | 总设计师 | P0 | DONE（2026-11-29，生产 0.1.4 healthy） | `t-093-personal-site-deploy.md`；备份；root/H1/asset 200；play 404；回滚 0.1.3 |
| T-094 | Hero V2：星庭轨道与角色关系 | ui + 总设计师 | P1 | DONE（2026-11-29，生产 0.1.5 healthy） | `t-094-hero-v2.md`；两段弧/星花光路/环境光/星尘；备份；root/H1/asset 200；play 404；LCP 212/208/204ms；61/332 |
| T-095 | 游戏与音乐内容升级 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.6 healthy） | `t-095-games-music.md`；10 首网易云封面/播放；4 个游戏/官方图/雷达图；备份；sitemap；play 404；61/332 |
| T-096 | 个人站 Studio 内容管理 | 总设计师 | P1 | DONE（认证/游戏/文章/音乐/媒体；草稿未做） | `personal-site-studio.md`；根域 /studio + Better Auth 第二实例；TOTP 已绑定；游戏/文章 0.1.10、音乐 0.1.18、媒体 0.1.20 已上线 |
| T-097 | 角色 v4：黑长直 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.9 healthy） | `t-097-character-v4.md`；ChatGPT 两次生图；第二张全身；背景移除；Hero 光路/mask 调整 |
| T-098 | Studio 游戏/文章编辑 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.10 healthy） | `t-098-studio-content.md`；文件型内容库；原子写；Zod；审计；限流；公开页动态；Studio 307/play 404 |
| T-099 | 音乐页音量问题修复 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.11 healthy） | `t-099-music-volume.md`；官方 iframe 无音量控件；改为外链；线上 0 iframe/audio、10 外链 |
| T-100 | 音乐条目去掉点评 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.12 healthy） | `t-100-music-metadata.md`；删除 note；只显示艺人 + 专辑；线上 10 行/0 iframe |
| T-101 | 「随记」改为「更新日志」 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.13 healthy） | `t-101-changelog.md`；导航 Changelog；分类 site/content/fix/dev；线上旧「随记」0 处 |
| T-102 | Hero 角色动效 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.14 healthy） | `t-102-hero-motion.md`；GPT 讨论；光段 9s/角色 12s±2px/节点 8s/星尘 20s；轨道静止 |
| T-103 | 音乐外链切换 Apple Music | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.15 healthy） | `t-103-apple-music.md`；9 首国区 + 鹿乃日区；线上 10 个 Apple 外链/0 网易云 |
| T-104 | 整站氛围与微动效 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.16 healthy） | `t-104-site-atmosphere.md`；星云/极光/星场/浮尘/流星/光标光晕/星环/卡片光扫；reduced-motion 全关；LCP 376/224ms |
| T-105 | 音乐纳入 Studio（M1） | 总设计师 | P1 | ACCEPTED（2026-11-29，生产 0.1.18；生产账号待确认） | `t-105-music-studio.md`；music.json/version/id/sortOrder；上移下移；推荐胶囊；坏 JSON 回退；封面上传留 M2 |
| T-106 | Music Studio 真实登录态 E2E | 总设计师 | P1 | DONE（隔离 standalone 0.1.18；生产未动） | `t-106-music-studio-e2e.md`；临时 ADMIN + TOTP；密码+TOTP 二次登录；CRUD/排序/推荐/删除拒绝；14 张截图 |
| STUDIO-MUSIC-02 | 删除拒绝 UX / 结构化 Action 错误 | 总设计师 | P1 | DONE（2026-11-29，生产 0.1.19 healthy） | `studio-music-02.md`；useActionState 内联错误；无确认不写文件 + 拒绝审计；UI E2E 200/无错误页 |
| STUDIO-MEDIA-02 | M2 统一媒体上传/媒体库 | 总设计师 | P1 | DEPLOYED / PENDING PRODUCTION ACCEPTANCE（0.1.20 healthy） | `studio-media-m2.md`；隔离 E2E 通过；生产管理员真实上传、代理链路、真实媒体恢复待验证 |
| T-111 | 移动端触屏闪烁修复 | ui | P1 | REVIEW（`youju:0.1.21` healthy；真机待确认） | `mobile-tap-flash.md`；关闭 tap highlight、补 html 深色底、移动端移除全屏 soft-light 颗粒层 |
| STUDIO-DATA-01 | 文件型内容库备份与恢复 | 总设计师 | P1 | DONE（2026-11-29，VPS cron + 恢复演练） | `studio-data-01.md`；JSON + .bak + data/media 独立 age 加密快照；30 daily / 8 weekly；manifest/hash/schema；Store 读取校验 |
| P4-1-OPS | VPS SQLite 每日备份 cron 收口 | 总设计师 | P1 | DONE（2026-11-29，03:00 cron + 临时身份恢复） | `p4-1-ops.md`；发现原 crontab 无 `db:backup`；补 tools 容器只读数据卷/无网络/flock；生产密文+临时身份恢复/基础 Smoke 通过；生产 identity 仍离线 |

## 进行中

（空）

## 待验收

（空）

## 阻塞

| ID | 任务 | 原因 |
|---|---|---|
| T-012 | skill 化 | 前置条件未满足（需 ≥2 个完整周期 + 恢复一次） |
| T-020 | 正式 `availableActions` 字段 | 前置：正式游戏接入；短期方案见 `docs/decisions/p4-available-actions.md` |
| T-076 | 生产上线门禁 | P4-1 真实备份/独立恢复、生产 migration 兼容、正式上线；需 VPS/部署授权 |
| T-070 | 真实玩家反馈 | 依赖 T-076 上线；不做试玩专用环境 |
| T-071 | 规则定稿/迭代 | 依赖 T-070 真实反馈 |

## 已完成

| ID | 任务 | Owner | 完成时间 | 证据 |
|---|---|---|---|---|
| T-001 | 团队骨架与协议 | 总设计师 | 2026-11-26 | `docs/team/**` |
| T-002 | platform 入职 | platform | 2026-11-26 | `STATUS.md`；发现 prisma 直连例外 6 处 |
| T-003 | rules 入职 | rules | 2026-11-26 | `STATUS.md`；发现长期契约与 `rulesVersion` 缺口 |
| T-004 | ui 入职 | ui | 2026-11-26 | `STATUS.md`；发现 site 缺 ESLint 边界、组件目录记忆过时 |
| T-010 | play 入职 + 游局 UI 盘点 | play | 2026-11-26 | `STATUS.md`；确认 `availableActions` 缺失、globals 金色泄漏、SSE 重连不重投影 |
| T-011 | 双产品设计规范 v1 | 总设计师 | 2026-11-26 | `docs/design/DESIGN-SYSTEM.md` |
| T-015 | `availableActions` 文档澄清 + ADR | 总设计师 | 2026-11-26 | `docs/decisions/p4-available-actions.md`；7 处文档改为事实表述 |
| T-009 | 个人站首页 Deep Space | ui | 2026-11-26 | 6 张截图 + `docs/verification/p4-hub-deep-space-acceptance.md`；build/179 测试通过 |
| T-013 | 个人站颜色隔离 | ui | 2026-11-26 | `docs/verification/p4-hub-color-isolation-acceptance.md`；个人站 selection/focus/body 紫，游局金色保留 |
| T-021 | 导航星光 + 首屏星点 | ui | 2026-11-26 | `docs/verification/p4-hub-nav-stars-acceptance.md`；aria-current 正确，软导航通过，375 无溢出 |
| T-022 | 触控、焦点与次级文字 | ui | 2026-11-26 | `docs/verification/p4-hub-final-polish-acceptance.md`；brand 44px、header 总高不变、faint 5.3/4.38 |
| T-024 | SSE 方案 A 客户端重连对账 | play | 2026-11-26 | `docs/verification/p4-sse-client-reconnect-acceptance.md`；9/9 测试，真实重连通过 |
| T-025 | P4-2 撤销与建连续验提案 | platform | 2026-11-26 | `docs/decisions/p4-2-session-revocation-proposal.md`；盘点 + 7 项 + 方案 A/B/C/D |
| T-023 | P4-3.2 可观测性方案 | platform | 2026-11-26 | `docs/verification/p4-3-2-observability-plan.md`；P0/P1/P2 + 验收/回滚 |
| T-028 | P4-2 A1+A2：Hub `sessionId` + 统一撤销 service | platform | 2026-11-26 | `docs/verification/p4-2-a1-a2-acceptance.md`；20 项定向测试通过 |
| T-030 | P4-2 A3：建连续验（subscribe → 复核 → ready） | platform | 2026-11-26 | `docs/verification/p4-2-a3-acceptance.md`；11 项定向 + verify 38/212 通过 |
| T-031 | P4-2 A4：60s 心跳与 Session 兜底 | platform | 2026-11-26 | `docs/verification/p4-2-a4-acceptance.md`；9 项定向 + verify 39/221 通过 |
| T-032 | P4-2 A5：HTTP sign-out 包装 | platform | 2026-11-26 | `docs/verification/p4-2-a5-implementation.md`；7 项定向 + P4-2 31/31 |
| T-033 | P4-2 全量重新验收 | 总设计师 + platform | 2026-11-26 | `docs/verification/p4-2-final-reacceptance.md`；verify 40/228 + build 通过；冻结 |
| T-029 | P4-3 P0：JSON logger + requestId + 15 处迁移 | platform | 2026-11-26 | `docs/verification/p4-3-p0-acceptance.md`；14/14 定向 + verify 44/242 通过 |
| T-034 | P4-3 P1 阶段一：health + SSE 5 连接脚本 | platform | 2026-11-26 | `docs/verification/p4-3-p1-health-sse-acceptance.md`；6/6 + verify 45/248；脚本实际运行通过 |
| T-035 | P4-3 P1 阶段二：auth/admin/rooms/games 请求日志 | platform | 2026-11-27 | `docs/verification/p4-3-p1-final-acceptance.md`；31 handler；verify 50/260；P1 冻结 |
| T-016 | 游局 UI P1-A：连接与反馈（含 T-027、T-018 静默失败） | play | 2026-11-27 | `docs/verification/play-ui-p1-a-acceptance.md`；12/12 + verify 50/263；浏览器验收通过 |
| T-037 | 游客昵称 Unauthorized：只读诊断 | platform | 2026-11-27 | `docs/verification/t-037-guest-name-diagnosis.md`；未改代码；修复待批准 |
| T-018 | 游局 UI P1-B：动态路由 loading.tsx | play | 2026-11-27 | `docs/verification/play-ui-p1-b-acceptance.md`；verify 50/263；375/1440 骨架实测 |
| T-038 | 游客昵称修复：后端 + nameUpdated | platform | 2026-11-27 | `docs/verification/t-038-guest-name-fix-acceptance.md`；8/8 + verify 51/273 |
| T-039 | 游客昵称未保存 UI 提示 | play | 2026-11-27 | 同 T-038 验收；375 浏览器实测，提示可清除 |
| T-019 | 游局 UI P1-D：首页文案与 dev 入口清理 | play | 2026-11-27 | `docs/verification/play-ui-p1-d-acceptance.md`；verify 51/273；1440/375 实测 |
| T-040 | 游局 UI P1-C1：认证与管理无障碍 | play | 2026-11-27 | `docs/verification/play-ui-p1-c1-acceptance.md`；51/273；44px/alert/焦点/375 通过 |
| T-041 | 游局 UI P1-C2：房间无障碍 | play | 2026-11-27 | `docs/verification/play-ui-p1-c2-acceptance.md`；51/273；聊天 label/复制 status/错误 alert/44px/焦点/375 通过 |
| T-042 | 游局 UI P1-C3：游戏无障碍 | play | 2026-11-27 | `docs/verification/play-ui-p1-c3-acceptance.md`；51/273；真实 4 人局；alert 去重/44px/96px 手牌/焦点/375/1440 通过 |
| T-043 | 游局 UI P1-C4：对比度/焦点收尾 | play | 2026-11-27 | `docs/verification/play-ui-p1-c4-final-acceptance.md`；C1～C4 全部完成；51/273；实际背景 4.698～4.945；焦点品牌金；3 轮结算/揭晓通过 |
| T-044 | 游局结算状态修复 + 结束页体验 | play | 2026-11-27 | `docs/verification/t-044-finish-state-acceptance.md`；真实 4 人局 3 轮；无 0/4/等待；结果入口 44px |
| T-045 | 游局大厅/房间/对局体验巡查 | play | 2026-11-27 | `docs/verification/play-experience-audit.md`；P0 已清；P1-1、P2 待排期 |
| T-046 | 个人站 vs 游局视觉冲突审计 | ui | 2026-11-27 | `docs/design/personal-vs-play-visual-conflicts.md`；只读；唯一实际 P2 为共享根级错误页 |
| T-047 | 房间游戏列表失败/重试 | play | 2026-11-27 | `product-experience-2-final-acceptance.md`；失败 alert + 44px 重试；不伪装空态 |
| T-048 | 房间 P2 快速修复 | play | 2026-11-27 | 30 字长名 375/1440 无溢出；返回 44px；超上限文案已核对 |
| T-049 | 焦点环常量收敛 | play | 2026-11-27 | `src/components/focus-ring.ts`；C1/C2 焦点品牌金 |
| T-050 | danger/success 对比度采样 | play | 2026-11-27 | `t-050-contrast-sampling.md`；4.700～5.144 全部 ≥4.5 |
| T-051 | C-01 个人站错误页 | ui | 2026-11-27 | `c-01-site-error-page.md`；生产故障注入；retry 可用 |
| T-052 | E 排版规范 | 总设计师 | 2026-11-27 | `DESIGN-SYSTEM.md` + `e-typography-and-touch-spec.md` |
| T-053 | E 排版盘点 | play | 2026-11-27 | `e-typography-inventory.md`；未实施 |
| T-054 | 游局 E1/E2/E3 排版 | play | 2026-11-27 | `product-experience-3-final-acceptance.md`；正文 15px、h1 600/h2 500、serif 白名单；375/1440 实测 |
| T-055 | 游局 44px 收尾 | play | 2026-11-27 | 首页 CTA/页脚/管理员/房间独立链接 44px |
| T-056 | 根级中性错误页 | ui | 2026-11-27 | 生产故障注入；retry；中性焦点；44px |
| T-057 | 个人站触控区域 | ui | 2026-11-27 | nav/文字链 44 高；视觉冻结；footer 宽度例外 |
| T-058 | A：再来一局方案 | play | 2026-11-27 | `a-rematch-and-quick-start.md`；推荐独立 rematch API；平台未实施 |
| T-059 | A：快速开局 | play | 2026-11-27 | `t-059-quick-start.md`；一键 6 人房；成功/失败验收 |
| T-060 | B：新游戏概念 | 总设计师 | 2026-11-27 | `new-game-concepts.md`；暗流/共谋/落槌 |
| T-061 | 依赖/风险评估 | 总设计师 | 2026-11-27 | `a-b-game-experience-proposal.md` |
| T-062 | Rematch 平台 | platform | 2026-11-27 | `t-062-rematch-platform.md`；9/9 + 回归 18/18 |
| T-063 | Rematch UI | play | 2026-11-27 | `t-063-rematch-ui.md`；旧局返回大厅 |
| T-064 | 《共谋》规则/模拟 | rules | 2026-11-27 | `coop.md` + `coop-simulation.md`；真人 playtest 待执行 |
| T-065 | P2 ADR rematch | 总设计师 | 2026-11-27 | `p2-room-game-lifecycle.md` 第 9 节 |
| T-066 | Rematch + Coop 集成验收 | 总设计师 | 2026-11-27 | `rematch-and-coop-final-acceptance.md`；52/282 |
| T-067 | Rematch 专项 P4-2 矩阵 | platform | 2026-11-27 | `t-067-rematch-permission-matrix.md`；11/11 |
| T-068 | 《共谋》4p 重设计 | rules | 2026-11-27 | `coop-4p.md` + `coop-4p-simulation.md`；零安装位 0% |
| T-069 | 《共谋》2p 原型 | play + rules | 2026-11-27 | `tools/coop-prototype/**`；17/17；本地 smoke |
| T-072 | 2p《共谋》Web 领域层 | rules | 2026-11-28 | `src/games/coop-station/**`；9 单测 + 2 集成；120 seeds；`t-072-073-coop-web-acceptance.md` |
| T-073 | 2p《共谋》正式 Web UI | play | 2026-11-28 | 真实双人房间/开局/SSE/结算/rematch；375 无溢出；`t-072-073-coop-web-acceptance.md` |
| T-074 | 2p《共谋》多人安全 | platform | 2026-11-28 | 4/4；权限/并发/重复/撤销/结束态；`t-074-coop-multiplayer-security.md` |
| T-075 | 上线前置本地部分 | platform + play | 2026-11-28 | 反馈入口 3/3；三条迁移升级/回滚；`t-075-feedback-entry.md`、`t-075-local-migration-compatibility.md` |
| T-077 | RC 验证 + 回滚文档 | 总设计师 | 2026-11-28 | `t-077-release-candidate-verification.md`；57/313；聚焦安全 52；无生产变更 |
| T-078 | 管理员 TOTP 首次绑定本地演练 | 总设计师 | 2026-11-28 | `t-078-admin-totp-browser-drill.md`；11 步全过；恢复码一次性；生产未变更 |
| T-079 | 反馈链路可靠性验收 | 总设计师 | 2026-11-28 | `t-079-feedback-reliability.md`；房间成员校验 + requestId 幂等；57/319 |
| T-080 | 管理台 + 邀请码页面 | 总设计师 | 2026-11-28 | `t-080-admin-invites.md`；修复创建响应缺失摘要；57/320 |
| T-081 | 个人站内容更新 | 总设计师 | 2026-11-28 | `t-081-personal-site-content.md`；4 个 GitHub 项目；音乐外链；未部署 |
| T-082 | 管理员用户管理 | 总设计师 | 2026-11-28 | `t-082-admin-users.md`；安全字段列表；角色/状态/会话；59/325 |
| T-083 | 我的对局 | 总设计师 | 2026-11-28 | `t-083-my-games.md`；本人参与；公开结果；cursor 分页 |
| T-084 | 管理员审计日志 | 总设计师 | 2026-11-28 | `t-084-admin-audit.md`；只读；动作筛选；cursor 分页 |
| T-085 | 长期游戏管理 UI | 总设计师 | 2026-11-28 | `t-085-admin-games.md`；暂停/恢复/锁定/预览；结算/回滚不做 |
| T-086 | 长期游戏创建流程 | 总设计师 | 2026-11-28 | `t-086-long-game-creation.md`；先修服务端幂等；创建页；61/332 |
| T-087 | 《共谋》首次试玩准备包 | 总设计师 | 2026-11-29 | `docs/playtesting/coop-first-playtest-kit.md`；四部分材料；未改规则/迁移；未部署；待用户复核 |
| T-088 | 个人站视觉系统与首页体验升级 | ui | 2026-11-29 | `t-088-personal-site-visual-upgrade.md`；Hero/4 GitHub 项目/音乐/About/Footer；61/332；未部署 |
| T-089 | 页面转场与微交互细化 | ui | 2026-11-29 | `t-089-motion-microinteractions.md`；CTA/卡片/导航/箭头/触屏重置/reduced motion；61/332 |
| T-090 | Projects 项目详情页与技术展示 | ui | 2026-11-29 | `t-090-project-detail-pages.md`；5 页案例模板；真实内容；pager 循环；61/332 |
| T-091 | 个人站 SEO / 无障碍 / 性能专项 | ui | 2026-11-29 | `t-091-seo-accessibility-performance.md`；11 页元数据/OG；标签拆分；Label in Name；性能基线；61/332 |
| T-092 | 个人站星庭视觉升级 | ui + 总设计师 | 2026-11-29 | `t-092-celestial-garden.md`；M 角色/星海/星花轨道；v3 年轻版；61/332 |
| T-093 | 个人站新版上线 | 总设计师 | 2026-11-29 | `t-093-personal-site-deploy.md`；生产 0.1.4 healthy；备份；root/H1/asset 200；play 404 |
| T-094 | Hero V2：星庭轨道与角色关系 | ui + 总设计师 | 2026-11-29 | `t-094-hero-v2.md`；生产 0.1.5 healthy；备份；两段弧/星花光路/环境光/星尘；play 404；LCP 212/208/204ms；61/332 |
| T-095 | 游戏与音乐内容升级 | 总设计师 | 2026-11-29 | `t-095-games-music.md`；生产 0.1.6 healthy；10 首封面/播放；4 个游戏/官方图/雷达图；sitemap；play 404；61/332 |
| T-014 | SSE 重连与权限一致性盘点 | play | 2026-11-26 | `docs/verification/p4-sse-reconnect-inventory.md`；四问 + 11 项风险 + 3 方案 |

## 决策记录

- 2026-11-26 团队形态：单窗口持久子会话 + 点名制；先本项目，跑通后再抽通用模板。
- 2026-11-26 分工：platform / rules / ui，按项目三层边界划分所有权。
- 2026-11-26 工作模式：用户只对接总设计师；总设计师负责分类、分派、验收、汇报；轻量任务直接做，跨层任务拆单。
- 2026-11-26 入职验收：三人均完成边界复述；发现 T-005~T-008。
- 2026-11-26 恢复机制：`/team` 命令 + `docs/team/START.md`；sessionID 失效时按文件三件套重建。
- 2026-11-26 角色拆分：`team/ui` 收窄为个人站 UI；新增 `team/play` 负责游局 UI；`src/games/**/ui/**` 归 play；总设计师不直接改 UI 代码。
- 2026-11-26 play 盘点：确认 `availableActions` 全库不存在、`globals.css` 金色泄漏到个人站、SSE 重连不重投影。P0 已登记，未擅自开工。
- 2026-11-26 `availableActions`：确认 `ARCHITECTURE.md` 5.2 已定义、代码未实现。采用短期文档澄清 + ADR，正式字段待正式游戏接入前补齐（T-020）。
- 2026-11-26 T-009 验收：1440/375 无溢出；`site.localhost` 控制台 0 错误；hover -4px；7 层背景 `pointer-events:none`；reduced motion 3 条规则；通过，遗留 T-021/T-022。
- 2026-11-26 个人站视觉收尾：按 T-013 → T-021 → T-022 串行；完成后冻结视觉 v1，只修 bug，不做风格微调；T-014 单独排期，不混入 UI。
- 2026-11-26 三线并行：个人站 T-013→T-021→T-022；游局 T-014 先只读盘点再方案/实施；总设计师只协调/验收；P4-3（T-023）、P4-1 后续，play 保持 404。
- 2026-11-26 T-013 验收：个人站 body 无渐变、selection/focus 紫；游局金色渐变/焦点保留；375 无溢出；通过。
- 2026-11-26 T-021 验收：`aria-current` 首页/子页/前缀匹配正确；软导航 `/`→`/projects` 正常；首屏星点 7→10，375 可见 3；通过。
- 2026-11-26 T-014 验收：SSE-01（Session 撤销不断连）、SSE-02（重连不重投影）为 P0；方案 A 先行，方案 B 需 P4-2 批准，方案 C 后置。
- 2026-11-26 T-022 验收：brand 44px、header 总高不变、nav 焦点环完整、faint 对比度 5.3/4.38；通过。
- 2026-11-26 个人站视觉冻结 v1：T-009/T-013/T-021/T-022 完成；后续只修 bug，不做风格微调。
- 2026-11-26 T-024 验收：9/9 定向测试；真实停服重连后重新 GET 房间/消息；多标签第 3 连接提示不足，转 T-027。
- 2026-11-26 T-025：用户批准提案阶段，不批准实施；platform 只读分析 + 文档，不改代码/DB/migration。
- 2026-11-26 T-025 提案验收：7 项完整；推荐方案 A（A1–A5）；待用户确认 60s 延迟、精确断连、仅 close；未批准实施。
- 2026-11-26 T-023 方案验收：P0 日志+requestId / P1 health+全量日志+SSE 脚本 / P2 告警轮转；待确认 health 阈值、飞书、Caddy 日志。
- 2026-11-26 用户批准 T-028 A1–A5、T-029 P0；顺序 A1+A2 → A3（单独验收）→ A4/A5 → T-029；60s 为兜底上限，P4-2 重新验收前不宣称安全收尾完成。
- 2026-11-26 T-028 A1+A2 验收：3 文件/20 项通过；精确断连、多设备隔离、封禁全断证据齐；A3–A5/T-029 未做；P4-2 未重新验收。
- 2026-11-26 用户批准 A3（T-030）：只做建连续验，不提前 A4/A5；重点验收校验与 ready 间竞态、失败清理。
- 2026-11-26 T-030 A3 验收：11/11 定向通过；verify 38/212 + build 通过；竞态/清理/终态/DB 降级证据齐；A4/A5 未做。
- 2026-11-26 用户批准 A4（T-031），暂不批准 A5（T-032）；A4 单独验收后再批 A5。
- 2026-11-26 T-031 A4 验收：9/9 定向通过；verify 39/221 + build 通过；60s 兜底/精确隔离/DB 3 次收敛/1000 timer 评估齐；A5 未做。
- 2026-11-26 用户批准 A5（T-032）：只覆盖 HTTP sign-out；完成后先做 P4-2 全量重新验收，不追加新功能。
- 2026-11-26 A5 验收：7/7；sign-out 精确断连、失败不断连、响应/Cookie 保持；P4-2 重点 31/31。
- 2026-11-26 T-033 P4-2 重新验收通过（40/228 + build），认证/权限/SSE 撤销链路正式冻结；后续修改需重新验收。
- 2026-11-26 用户批准 T-029 P4-3 P0（logger/requestId/15 处迁移）；P1/P2、Caddy、生产均不做；游局 UI 暂缓。
- 2026-11-26 T-029 P0 验收：14/14 定向通过；verify 44/242 + build 通过；logger/requestId/迁移/脱敏完成；P1 未做。
- 2026-11-26 用户批准 P4-3 P1，分两阶段：阶段一 health + SSE 脚本；阶段二 42 route 日志。P2/Caddy/生产暂缓。
- 2026-11-26 T-034 阶段一验收：health 6/6、verify 45/248；SSE 脚本补 content-type/失败清理后实际运行 5 ready/429/ping/reconnect；阶段二未做。
- 2026-11-27 用户批准 T-035 阶段二，按 auth→admin→rooms→games 分批；每批暂停报告，最终全量静态检查。
- 2026-11-27 auth 批次验收：6/6；verify 47/254；10 文件/11 handler；异常去重、响应透传、敏感检查通过；admin 待批准。
- 2026-11-27 用户批准 admin 批次，但只覆盖有排障价值的接口；不追求日志数量，已有足够结构化日志可跳过；完成后暂停，不进 rooms/games。
- 2026-11-27 admin 批次验收：6/6；verify 48/256；12/18 handler 按价值覆盖；6 个未包有理由；暂停等 rooms。
- 2026-11-27 用户批准 rooms 批次：创建/加入/离开/关闭/开始/发送消息纳入；只读与 SSE 跳过；删除消息由 admin 覆盖；完成后暂停，games 重新评估。
- 2026-11-27 rooms 批次验收：6/6；verify 49/258；6 个 mutation 覆盖；SSE 未包；敏感/失败/响应检查通过；games 待评估。
- 2026-11-27 用户批准 games 仅 2 个 handler（actions/submissions POST）；完成后 T-035 DONE、P4-3 P1 冻结；不再追加只读、不启动 P2。
- 2026-11-27 games 批次验收：6/6；verify 50/260；仅 actions/submissions POST；P4-3 P1 冻结；P2 暂缓。
- 2026-11-27 游局 UI P1 盘点完成：A 连接与反馈（T-016+T-027+静默失败）、B loading、C a11y、D 首页文案、E 排版；建议 A→B→D→C→E；未改代码，等批准。
- 2026-11-27 用户批准首批 A：T-027、T-018 静默失败并入 T-016；非幂等操作不得盲目自动重试；B/C/D/E 后续逐项批准。
- 2026-11-27 A 浏览器验收：离线/恢复、T-027、复制失败、离开失败单请求均通过；发现 RoomLobby 缺手动重试按钮（补丁中）与游客昵称更新 Unauthorized（T-037，P4-2 范围）。
- 2026-11-27 T-016 P1-A 验收通过：12/12 + verify 50/263；补丁刷新按钮；浏览器交互通过；B/C/D/E 待批准。
- 2026-11-27 用户批准 B（loading）与 T-037 只读诊断；T-037 暂不批准修复；分开执行、分开报告。
- 2026-11-27 T-037 诊断完成：Unauthorized 来自 updateUser sessionMiddleware 找不到 Session；本机未复现；确认 200 吞错与昵称不一致；修复方案 A 待批准。
- 2026-11-27 T-018 B 验收：6 个 loading；verify 50/263；375/1440 延迟导航骨架实测通过；D/C/E 待批准。
- 2026-11-27 用户批准 T-038：A1 失败语义（200 + 实际名 + nameUpdated:false）；允许有限诊断日志；D/C/E 暂不启动。
- 2026-11-27 T-038 后端验收：8/8 定向 + verify 51/273；失败分支已改为 resolvedName；UI 提示 T-039 进行中。
- 2026-11-27 T-038/T-039 最终验收通过：本地游客昵称正常更新；UI 失败提示/清除/375 通过；P4-2 有限例外关闭；D/C/E 待批准。
- 2026-11-27 用户批准 D（首页文案）：只改 `src/app/page.tsx`，清理过期阶段文案与 dev 链接；不改 API/Health/路由/生产/视觉；完成后暂停。
- 2026-11-27 T-019 D 验收：文案/dev 入口清理；verify 51/273；1440/375 无溢出；链接仅 /rooms；C/E 待批准。
- 2026-11-27 C 只读盘点完成：危险色 4.45:1、40px 控件、聊天/下拉缺 label、live region 缺口；建议 C1 认证管理 → C2 房间 → C3 游戏 → C4 对比度/焦点收尾；未改代码。
- 2026-11-27 用户批准 C1（认证+管理）：C1→C2→C3→C4；不改 globals.css 危险色、首页触控、根级错误页；C1 完成后暂停。
- 2026-11-27 T-040 C1 验收：51/273；模式按钮 44px、aria-pressed、错误 alert、焦点 2px/3px、375 通过；C2/C3/C4 待批准。
- 2026-11-27 用户批准 C2（房间）：聊天可访问名称、动态播报、44px、焦点；C2 后暂停，不自动 C3。
- 2026-11-27 T-041 C2 验收：51/273；复制 status 单条、聊天错误 alert 单条、5 按钮/输入 44px、焦点 2px/3px、375/1440 通过；首次游客创建受旧端口 Cookie 影响触发 T-038 残留失败，重试成功，非 C2 回归；C3/C4 待批准。
- 2026-11-27 用户批准 C3（游戏）：DemoQuickBoard 错误/结果未知/连接播报、44px、焦点；C3 后暂停，不自动 C4。
- 2026-11-27 T-042 C3 验收：51/273；真实 4 人局；error alert 单条、actionUncertain 单条无重复、刷新确认 44px、手牌 96px+aria-label、真实出牌成功、焦点 2px/3px、375/1440 通过；C4 待批准。
- 2026-11-27 T-043 C4 最终验收：C1～C4 全部 DONE；51/273；实际背景 4.698～4.945:1；焦点统一品牌金；真实 4 人局 3 轮，揭晓 live + 结算 status 通过；已知结算页 0/4 展示问题留后续产品 UI。
- 2026-11-27 用户批准并行产品体验批次：T-044 结算修复+结束页、T-045 大厅/房间/对局巡查（同一 play owner）；T-046 个人站/游局视觉冲突只读审计（ui）；文件不重叠，集中验收；不部署/commit。
- 2026-11-27 T-044/T-045 验收：真实 4 人局 3 轮；结束页无 0/4/等待；FINISHED 房间结果入口 44px；verify 51/273；P1-1（游戏列表失败静默）留下一批；T-046 进行中。
- 2026-11-27 T-046 验收：C1～C4 未污染个人站；唯一实际 P2 为共享根级 error 使用游局品牌；排版/触控/焦点常量为规范偏差或维护风险；下一批建议 P1-1 + 站点级 error（需批准）。
- 2026-11-27 用户批准产品体验 2：T-047 房间游戏列表失败/重试、T-048 房间 P2、T-049 焦点常量、T-050 对比度采样、T-051 个人站错误页；E 先修订规范再盘点实施；44px 独立控件/行内链接例外正式确定；不部署/commit。
- 2026-11-27 产品体验 2 验收：T-047～T-053 全部 DONE；verify 51/273；房间失败/重试、长名 375/1440、焦点、对比度、个人站错误页生产故障注入通过；E 规范/盘点完成、未实施；根级 error 旧 reset 为已知残余。
- 2026-11-27 用户批准产品体验收尾：T-054 E1/E2/E3 排版、T-055 游局 44px、T-056 根级中性错误页、T-057 个人站触控；两位设计师并行，文件不重叠；完成后只交一份综合报告。
- 2026-11-27 产品体验收尾验收：T-054～T-057 全部 DONE；verify 51/273；E 首页/enter/rooms/房间/对局实测；根级错误页生产故障注入；个人站 nav/文字链 44 高；footer 宽度例外记录。
- 2026-11-27 用户宣布 UI 基础建设收尾；下一阶段转向游戏内容/核心玩法/大厅体验；P4-1 仍为开放朋友测试硬前置；play 404、不部署、不 commit。
- 2026-11-27 用户批准 A+B 并行：A 再来一局/快速开局由 play；B 2～3 个新游戏概念由总设计师；同房间再来一局需平台生命周期/API 提案，UI 窗口不直接改；新游戏正式开发待概念选定。
- 2026-11-27 B 概念完成：`new-game-concepts.md`；《暗流》隐藏身份、《共谋》合作解谜、《落槌》竞拍；推荐共谋首发、暗流社交旗舰、落槌补充；待用户选型。
- 2026-11-27 A+B 验收：快速开局 DONE（成功/失败 375/1440）；rematch 方案完成但平台未实施；B 三概念/依赖/风险完成；verify 51/273；待用户批准 rematch 与选型。
- 2026-11-27 用户选定 Rematch 方案 A +《共谋》首发；P2 ADR 增补第 9 节；Platform/Play/Rules 三工作流并行；《共谋》先规则/模拟，不正式实现；P4-1 冻结。
- 2026-11-27 Rematch + Coop 验收：Rematch 真实 4 人连续开局通过，旧局可查；Coop 1000 seeds 模拟完成，单人独解 0%、合作价值 +50pp，但真人 playtest 未执行；verify 52/282。
- 2026-11-27 用户决策：批准 Rematch 专项 P4-2 矩阵；4p 重新设计、拒绝纯支持位；下一阶段先做 2p 本地原型 + 3–5 场真人测试；正式实现等测试结果；暗流/落槌暂缓；模拟不作为好玩证明；尚未启动下一批。
- 2026-11-27 用户启动下一批：T-067/T-068/T-069 并行；T-067 不重开整个 P4-2；T-068 不牺牲决策价值；T-069 隔离正式项目；T-070/T-071 等前置；不连 VPS、不部署、不 commit。
- 2026-11-27 T-067～T-069 验收：Rematch 专项矩阵 11/11；4p 4 模块/4 目标零安装位 0%；2p 原型 17/17、本地可玩；verify 53/293；T-070 真人试玩待执行。
- 2026-11-28 用户报告级验收通过 T-072～T-074；下一步集中 T-075，不扩 3P/4P；P4-1 硬门禁不变。
- 2026-11-28 用户报告级验收 T-075 本地部分 DONE；生产门禁拆为 T-076 BLOCKED（P4-1/生产 migration/上线需授权）；play 仍 404。
- 2026-11-28 授权 A 只读审计；尝试 SSH `ubuntu@106.55.31.152` 返回 `Permission denied (publickey)`；本机无可用 SSH key/agent，A 未开始；未执行 VPS 写操作。
- 2026-11-28 用户明确 T-076 **A→B→C→D→E 顺序授权、自动执行、最后统一报告**；E 仅在 D 通过后开放，D 失败则停止；A 仍被 SSH key/agent 阻塞。
- 2026-11-28 T-076 A-D 完成：VPS 审计；真实 age 备份+离线副本；WSL2 独立恢复；生产迁移到 10 条 migration、app 0.1.1 healthy；备份 cron 已装。E 未执行：生产管理员 TOTP 未绑定，play 仍 404。
- 2026-11-28 生产管理员 `kacyraho@163.com`/`Kacyraho` 已创建（ADMIN/ACTIVE/TOTP 未绑定）；**ICP 个人备案已提交、审核中**（用户最新口径）；`play` 子域被 DNSPod webblock 拦截，临时 IP 白名单已恢复 404；E 仍需备案通过 + TOTP。
- 2026-11-28 T-077 RC 验收：全量 verify 57/313；聚焦安全 8 文件/52 项；生产 `youju:0.1.2` healthy、10 migrations；回滚文档完成；无生产变更、无 commit/push。
- 2026-11-28 T-078 管理员 TOTP 本地浏览器演练：独立 e2e 库 + 本地 dev，11 步全过（未登录/玩家/首次绑定/错误码/启用/重登录/恢复码一次性/反馈页）；375 无溢出；生产/Caddy/DNS/Git 未变更；e2e 库与临时脚本、浏览器上下文已清理。
- 2026-11-28 T-079 反馈可靠性验收：修复 `roomCode` 未校验房间成员、响应丢失重试重复写入（客户端 requestId + 主键幂等，无新迁移）；重放不占限流；分页并列时间/权限/隐私全过；全量 57/319；生产/Git 未变更。
- 2026-11-28 T-080 管理台/邀请码：新增 `/admin` 与 `/admin/invites`；创建/复制/撤销/刷新持久化浏览器验收；修复创建接口缺 `remaining/redemptions` 导致客户端错误页；全量 57/320；生产/Git 未变更。
- 2026-11-28 T-081 个人站：接入 4 个真实 GitHub 项目、音乐曲目外链、About/首页/页脚/空态更新；桌面与 375 截图验证；未部署、未新增依赖/迁移。
- 2026-11-28 T-082 管理员用户管理：新增 `GET /api/admin/users` 与 `/admin/users`；搜索/筛选/角色/封禁/撤销会话；当前账号不可自操作；59/325；生产/Git 未变更。
- 2026-11-28 T-083 我的对局：新增 `/me` 与 `listUserGames`；只查本人参与、只返回公开结果、cursor 分页；375 无私有数据泄漏；59/325。
- 2026-11-28 T-084 管理员审计日志：新增 `GET /api/admin/audit` 与 `/admin/audit`；只读、动作筛选、详情折叠、cursor 分页；60/327；生产/Git 未变更。
- 2026-11-28 T-085 长期游戏管理 UI：新增 `/admin/games` 列表与详情；暂停/恢复/锁定/预览；结算/回滚未实现未暴露；补 `gameName`；60/327；生产/Git 未变更。
- 2026-11-28 T-086 长期游戏创建：先补 requestId 幂等（无迁移）与输入指纹冲突检测；新增 `/admin/games/new`、类型/JSON Schema 接口；创建/审计/重放浏览器验收；61/332；生产/Git 未变更。
- 2026-11-28 用户调整策略：不做试玩专用 Tailscale/远程原型/staging；本地验证规则/安全，上线后真实玩家反馈。T-072/T-073 2p《共谋》Web 垂直切片完成；T-074 安全专项 4/4；T-075 本地迁移兼容/回滚演练 + 站内反馈表/管理员列表完成；verify 57/311；T-076 生产门禁仍阻塞；play 仍 404、不部署、不 commit。
- 2026-11-29 用户验收 T-086（含响应丢失重试幂等）；确认 `persistent-fixture` 生产默认关闭、创建页空态是正确行为。T-087 试玩包完成：`docs/playtesting/coop-first-playtest-kit.md`；未改规则/UI/迁移。
- 2026-11-29 阶段决定：T-087 后进入等待，不继续开发；重启条件为 ICP 通过、生产管理员 TOTP 绑定、至少一组真实玩家完成试玩、拿到可依据的反馈。此前不做 3P/4P、不做正式长期游戏、不扩张管理台。
- 2026-11-29 ChatGPT 规划回路：游局 T-087 后明确“等待”，个人站可独立继续。游局不接入 C0–C4 UI、不开发 3P/4P 或正式长期游戏、不部署/改生产/绕 ICP；个人站启动 T-088 视觉升级，不部署、不编造内容。
- 2026-11-29 T-087 复查：修正“提前修好 3 个区即胜”的误述；实际是第 8 回合结束才结算，期间压力到 3 仍失败。补朝向数字 0–3 与箭头的映射、游戏页无内置语音/聊天说明；未改代码。
- 2026-11-29 T-088 启动：个人站视觉系统与首页体验升级（LOCAL ONLY）；重点 Hero、4 个 GitHub 项目展示、音乐外链、About/Footer；不编造 Games/Journal，不部署/commit。
- 2026-11-29 T-088 验收：个人站视觉升级通过；4 个 GitHub 项目在首页索引与 Projects 2×2 卡片双处展示；音乐保持网易云外链 + CSS 封面占位；375/768/1440 无溢出；全量 verify 61 文件/332 项；未部署/commit。项目卡 14px 例外已写入 `DESIGN-SYSTEM.md`。
- 2026-11-29 T-089 启动：页面转场与微交互细化（LOCAL ONLY）；只做轻量 CSS 反馈/焦点/active/reveal 节奏，不改 T-088 布局；完成后先停，不自动进 T-090。
- 2026-11-29 T-089 验收：路由 ViewTransition 实测 757–1530ms，已放弃并回退；保留原生即时切换。CTA/卡片/导航/箭头/触屏 `(hover:none)`/reduced-motion 通过；全量 verify 61 文件/332 项；未部署/commit。
- 2026-11-29 T-090 启动：Projects 项目详情页与技术展示（LOCAL ONLY）；首批 4 个真实 GitHub 项目 + YouJu；不虚构内容/指标/演示地址；完成后评估 SEO/无障碍/性能，不预定 T-091。
- 2026-11-29 T-090 验收：5 个详情页统一 HERO + 01–04 + 循环 pager；真实内容，kind 5 条来自现有事实；5 页 200、unknown 404、1 H1/4 H2、三档无溢出、焦点/reduced-motion/控制台正常；全量 verify 61/332；未部署/commit。
- 2026-11-29 T-091 启动（Phase A / Phase B）：Phase A 做 SEO/元数据/OG/sitemap/robots + status/version/license/tags 语义拆分；Phase B 做无障碍/性能审计与修复；不新增页面/依赖，不部署/commit。
- 2026-11-29 T-091 验收：11 个公开页 title/canonical/OG/Twitter 正确；`/hub/og.png` 1200×630；robots/sitemap/404 正常；status/version/license/tags 拆分；`--hub-faint #8d8ea6` 达 AA；4 处 Label in Name 修复；性能基线 LCP 408ms/CLS 0，未做高风险改动；全量 verify 61/332；未部署/commit。P2：OG 图由 1091×573 放大。
- 2026-11-29 用户要求替换主页 H1：原“写代码，做游戏，也听音乐”尴尬；经两版中文口号后，最终定为 **Kacyra Garden M**（两行：Kacyra / Garden M）。维护性文案调整，不新开任务；1440/768/375 无溢出，全量 verify 61/332。
- 2026-11-29 T-092 启动：个人站星庭视觉升级；用户授权找图/生成图并最终部署。方向 `M — 星庭守望者`，原创二次元角色；非御姐非萝莉，过膝袜+中长裙，高定幻想制服；深空紫/银白/星花；只上 Hero/局部，不做全站壁纸；先出图筛选再交给 ui 集成。
- 2026-11-29 T-092 验收：v3 年轻版角色（过膝袜+中长裙；用户明确“偏幼可以、v6 太御”，改用 v3）+ 深空星海背景 + 星花轨道；桌面/移动端无溢出，H1/CTA 清晰；全量 verify 61/332；Caddy/DNS/play 未动。
- 2026-11-29 T-093 启动：个人站新版上线（`youju:0.1.3`）；需生产备份、镜像切换、线上验收与回滚；当前 BLOCKED：本机无可用 SSH key（`ubuntu@106.55.31.152` publickey denied），等待用户加载 key 或授权使用已有生产 key。
- 2026-11-29 T-093 完成：用户提供 key 后部署；先备份（11,297 B），切 `youju:0.1.3`，用户反馈角色太御；换 v3 年轻版后重建 `youju:0.1.4` 并重新部署。生产 app 0.1.4 healthy；root/H1/角色图 200；play/root API 404；Caddy/DNS 未动；回滚镜像 0.1.3/0.1.2。
- 2026-11-29 T-094 启动：用户认为 v3 角色「放在那里很突兀」；与 GPT 讨论后选择方案 B——保留 v3，只改角色与场景的关系，作为独立 Hero V2，不扩大全站；当前本地完成，待用户确认后部署。
- 2026-11-29 T-094 本地验收：轨道改两段弧 + 四节点 `data-nav` 映射；法杖星花到 Projects 节点的渐变光路；角色后方冷紫环境光、底部星尘光晕、三个前景星尘；取消 36s 整圈旋转；reduced-motion 关闭节点/星尘动画。1440/768/375 无溢出，LCP 212/208/204ms、CLS 0；全量 verify 61/332。
- 2026-11-29 T-094 部署：备份（11,297 B）→ 构建/传 `youju:0.1.5` → 切 app；生产 0.1.5 healthy；root/H1/角色图 200，HTML 含 `hub-hero-tether` 与 4 节点；projects/详情页/robots/sitemap 200；未知路径/root API/play 404；Caddy/DNS 未动；回滚 0.1.4。未 commit/push。
- 2026-11-29 T-095 完成：音乐换为用户歌单 10 首，9 首网易云封面 + 点击加载官方 iframe，Honey Jam 无网易云版权只展示封面；新增 4 个游戏（人狼村之谜/死月妖花/丑小鸭与文字祸/夏日口袋），官方图本地化、8 维雷达图、评分留空；线上 0.1.6 healthy，sitemap 含 4 个游戏页。verify 61/332；未 commit/push。
- 2026-11-29 T-096 方案：play 域全路径 404，现有 /admin 不可用；与 GPT 讨论后选根域 `/studio` + Better Auth 第二实例（共享 DB/secret/TOTP，独立 host-only Cookie），/studio/api 管理 API，/media/:id 读 `/app/data/media`，SQLite 内容表 + 媒体表 + 审计；先认证/媒体，再游戏/文章 CRUD，最后公开页读 DB。详见 `docs/decisions/personal-site-studio.md`。
- 2026-11-29 T-096 认证落地：`youju:0.1.8` 根域 `/studio` + 第二 Better Auth 实例；管理员密码曾不匹配，重置为用户提供的密码；生产 TOTP 未绑定，新增 `/studio/security` 复用 TOTP 绑定；确认 `twoFactorEnabled=1`、verified TOTP 1 条。认证/权限链路可用。
- 2026-11-29 T-097 角色 v4：ChatGPT 两次生图，第一张头被裁，第二张全身黑长直；ChatGPT 移除背景；资产 `m-archivist-v4.webp` 832×1248/166KB；Hero 光路起点/mask 调整；`youju:0.1.9` 上线，asset 200、HTML 含新图与 `M29.7 13`。
- 2026-11-29 T-098 Studio 编辑：文件型内容库 `data/studio/games.json`/`posts.json`，Zod + 原子写；`/studio/games`、`/studio/posts` 表单；Server Actions 强制 ADMIN+TOTP、限流、审计；公开 `/games`、`/games/[slug]`、`/journal`、`/journal/[slug]`、sitemap 改为动态读文件；`youju:0.1.10` 上线 healthy；未做图片上传/自动备份。
- 2026-11-29 T-099 音乐音量：网易云 `height=66` iframe 的 `player-mid` 模板没有音量控件，内部默认 0.8，父页面跨域无法控制；改为点击封面/曲名在新标签打开网易云，站内不再加载 iframe/audio；`youju:0.1.11` 已上线。
- 2026-11-29 T-100 音乐元数据：删除 10 首主观 `note`，只保留艺人 + 专辑来源；`MusicRow` 渲染 `artist · 《album》`；`youju:0.1.12` 上线 healthy；线上 10 行 meta 正确、旧点评 0 处、0 iframe/audio。
- 2026-11-29 T-101 「随记」改「更新日志」：导航 Changelog（URL 仍 /journal）；标题/文案/空状态/返回链接；分类改 site/content/fix/dev；首页列表改读 `posts.json` 并 60s revalidate；Studio 文案同步；`youju:0.1.13` 上线 healthy；线上旧「随记」0 处。
- 2026-11-29 T-102 Hero 动效：与 GPT 讨论后按「静态角色 + 缓慢星系」实现；星花→轨道 8% 光段 9s 循环（1.8s 移动）、角色 12s ±2px 浮动、节点 8s/相位 1.5s、星尘 20s/3px；轨道不旋转；reduced-motion 全部关闭；`youju:0.1.14` 上线 healthy。
- 2026-11-29 T-103 Apple Music：10 首外链全换 Apple Music；9 首用中国区条目，鹿乃《優しさの記憶》只有日区、国区会跳首页；站内仍不出声；`youju:0.1.15` 上线 healthy；线上 10 个 Apple 外链、0 网易云旧链接。
- 2026-11-29 T-104 整站氛围：用统一 `SiteAtmosphere` 替代首页 `DeepSpace`；星云 140s、极光 90s、远近星场、8 近星、10 浮尘、3 流星、颗粒；桌面光标光晕；页面 intro 星环、section 渐变线、kicker 呼吸、卡片光扫/封面缩放、About 玻璃面板；reduced-motion 全部关闭；`youju:0.1.16` 上线 healthy；LCP 1440 376ms/375 224ms，CLS 0。
- 2026-11-29 T-105 音乐 Studio：与 GPT 讨论后做 M1；music.json version=1 + id/sortOrder，删除 neteaseId；`/studio/music` 列表/编辑/新增/删除/上移下移；公开 `/music` force-dynamic，`moment` 显示为「推荐」胶囊，key 改用 id；坏 JSON 公开回退 seed、Studio 阻止覆盖；封面上传留 M2；`youju:0.1.18` 上线 healthy，六页 200、10 行、0 iframe/audio。
- 2026-11-29 T-106 音乐 Studio E2E：生产无登录会话且不向所有者索要凭证；用同一套 migration 新建隔离库 + `0.1.18` standalone + 临时 ADMIN，正常绑定 TOTP；清 Cookie 后密码 + TOTP 二次登录通过；新增 11 行、编辑持久化、上移 index 10→9、推荐胶囊 1 个、未确认删除返回 500 且数据不变、确认删除恢复 10 行；375 无横向溢出；生产 `music.json` 仍不存在、audit 仍 4 行、镜像 0.1.18 healthy；临时数据已销毁。验收结论：隔离管理链路通过；生产管理员账号/反向代理待实际确认。发现：拒绝删除落到通用错误页，转 STUDIO-MUSIC-02；Windows 本地一次 EPERM 为测试取消/文件锁，非生产 Linux 路径。
- 2026-11-29 STUDIO-DATA-01 备份：新增 `studio:backup`/`studio:restore`/`studio:validate`；JSON + `.bak` 独立 tar.gz + age，manifest/SHA-256/Zod/Store 读取校验，30 daily / 8 weekly；VPS 用 `youju-tools:0.1.2` + `/opt/youju/studio-tools` 只读挂载，安装 03:20 cron；生产首份快照 2162B（当前仅 games.json）；临时 age 密钥恢复演练 `games=4/posts=0/music=10`，临时密钥已删除；真实恢复仍需 owner 的 age identity。
- 2026-11-29 运维发现：VPS ubuntu crontab 之前为空，`youju_backups/daily` 的 DB 快照是手工/验收产物，P4-1 每日 `db:backup` cron 未安装。已开 `P4-1-OPS` 并收口：新增 `/opt/youju/db-backup.sh`，tools 容器只读数据卷/无网络/flock，03:00 cron 与 Studio 03:20 分开；手动备份 age 头/哈希/meta 正常，临时 age 身份恢复到独立库通过 22 表/10 migrations/基础 Smoke；生产 identity 仍在离线环境，未改 P4-1 脚本。
- 2026-11-29 STUDIO-MUSIC-02：删除 Action 改 `useActionState` 结构化错误；未确认返回 CONFIRMATION_REQUIRED、写拒绝审计、不写文件；损坏 store / 未知 id 也有内联错误；隔离 UI E2E 响应 200、无错误页、公开页仍 10 行、music.json 未创建；4 个单测 + 全量 verify 63/345；`youju:0.1.19` 上线 healthy；六页 200、Studio 307、play 404。
- 2026-11-29 STUDIO-MEDIA-02（M2）：`data/media/<uuid>.<jpg|png|webp>` + `data/studio/media.json`；`/studio/api/media` 原始二进制上传（5MiB，魔数+尺寸，JPEG/PNG/WebP，禁 SVG/GIF），`/media/:id` 长缓存公开读取，删除被引用返回 409；`/studio/media` 媒体库 + MediaPicker 接入 Games/Music；媒体文件纳入 03:20 快照与恢复；隔离 E2E 上传/选择/公开引用/引用删除 409/未引用删除 200；全量 verify 64/349；`youju:0.1.20` 上线 healthy。
- 2026-11-30 M2 生产备份确认：同步 `/opt/youju/studio-tools` 媒体备份代码后手动执行 Studio 备份，2173B age 快照，manifest 含 `mediaSourceDir=/app/data/media` 与 `appImage=youju:0.1.20`；当前无媒体，files 仍只有 games.json。
- 2026-11-30 Git 交付：提交 `ac8f2d5`（M2 媒体库 + 生产硬化快照），私有远端 `Aknpa-Kacyraho/YouJu`，分支 `main`，tag `youju-0.1.20`；`0.1.19` 镜像仍是回滚点。M2 状态改为 Implemented & Deployed, Pending Production Acceptance。
- 2026-11-30 M2 生产验收尝试：Agent 浏览器访问生产返回 `ERR_CONNECTION_CLOSED`，VPS 本机 curl 正常；生产 Studio 无可用管理员会话，未执行真实上传/媒体备份/恢复，状态保持 Pending Production Acceptance。
