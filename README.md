# 游局（YouJu）

个人运营的网页多人游戏平台。第一阶段目标：平台、房间系统、基础游戏引擎、一个快速示例游戏、一个长期示例游戏。

## 本地开发

Windows PowerShell 执行策略可能禁止 `npm.ps1`，请使用 `npm.cmd` / `npx.cmd`。

```powershell
npm.cmd install
npm.cmd run dev
```

打开 http://localhost:3000 。

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm.cmd run dev` | 开发服务器 |
| `npm.cmd run build` | 生产构建（Prisma Client + Next standalone + 静态文件） |
| `npm.cmd start` | 运行 standalone 生产构建 |
| `npm.cmd run lint` | ESLint |
| `npm.cmd run typecheck` | TypeScript |
| `npm.cmd run test` | Vitest |
| `npm.cmd run verify` | lint + typecheck + test + build |
| `npm.cmd run db:migrate` | 开发迁移 |
| `npm.cmd run db:deploy` | 生产迁移（先一致性备份，再 migrate deploy） |
| `npm.cmd run db:deploy:raw` | 仅本地/测试库直接 migrate deploy |
| `npm.cmd run db:backup` | 一致性备份 + gzip + age + 校验 + 保留/异地 |
| `npm.cmd run db:restore` | 解密 + 完整性校验 + 恢复目标库 |
| `npm.cmd run db:restore:smoke` | 恢复库业务数据 Smoke Test |
| `npm.cmd run db:verify` | 验证 SQLite JSON 读写 |
| `npm.cmd run rooms:retention` | 房间保留期 dry-run；加 `-- --apply` 才删除空 CLOSED 房间 |
| `npm.cmd run admin:create` | 创建/提升管理员（需 `ADMIN_PASSWORD`） |
| `npm.cmd run admin:reset-2fa` | 清除管理员 TOTP 与全部 Session（CLI） |

## 文档

- `PROJECT_PLAN.md`：范围、阶段、验收、决策
- `ARCHITECTURE.md`：架构、目录、数据模型、接口、安全、运维
- `AGENTS.md`：开发规范与完成定义
- `docs/verification/p0.md`：P0 技术验证记录
- `docs/verification/p1-better-auth-spike.md`：P1 Better Auth Spike 报告
- `docs/verification/p1-acceptance.md`：P1 正式认证验收报告
- `docs/ops.md`：Session/Secret/备份/部署安全手册
- `docs/decisions/p4-hub-routing.md`：P4-HUB Phase 0 双入口路由设计
- `deploy/README.md`：VPS Docker/Caddy 部署手册

## 环境

- Node.js 26 LTS（见 `.nvmrc`）
- SQLite 文件位于 `data/`（不提交）
- 复制 `.env.example` 为 `.env` 后使用
- 认证需要 `BETTER_AUTH_SECRET`（至少 32 字节随机值）；本地可用 `openssl rand -base64 32` 生成，切勿提交
- `APP_URL` 必须与浏览器访问地址一致（Better Auth 的 baseURL 与 Origin 校验依赖它）

## P1、P2-A 与 P2-B 状态

**P1 认证与房间子阶段已完成；P2-A 引擎基础设施与 P2-B 示例游戏完成，等待负责人审查。**
- 认证报告：`docs/verification/p1-acceptance.md`
- 房间报告：`docs/verification/p1-rooms-acceptance.md`
- UI 验收：`docs/verification/p1-ui-acceptance.md`（功能通过；真实 1280/375 视口建议负责人复核）
- P2-A 决策：`docs/decisions/p2-room-game-lifecycle.md`
- P2-A 验收：`docs/verification/p2a-acceptance.md`（65 项 Vitest、64 项 HTTP 验收，`npm run verify` 通过）
- P2-B 验收：`docs/verification/p2b-acceptance.md`（74 项 Vitest、73 项 HTTP 验收、桌面/窄屏 UI 验收，`npm run verify` 通过）
- 归档示例游戏：`docs/rules/demo-quick.md`（暗牌竞速，4～6 人；代码保留，不再从 `/api/games` 暴露）
- 已接入 2p 游戏规则：`docs/rules/coop.md`（共谋，2 人合作解谜）
- P3 设计提案：`docs/decisions/p3-persistent-game-design.md`（长期游戏状态机、结算恢复与截止时间设计；待审查，未实现）
- P3-1 计划：`docs/decisions/p3-1-implementation-plan.md`（仅 Schema、契约与纯测试；待审查，未实现）
- P3-1 验收：`docs/verification/p3-1-acceptance.md`（完成 Schema/契约/注册表/夹具，82 项 Vitest，等待审查）
- P3-2 设计：`docs/decisions/p3-2-service-design.md`（长期游戏创建、Day、Submission、权限、API；待审查，未实现）
- P3-2 计划：`docs/decisions/p3-2-implementation-plan.md`
- P3-2-1 验收：`docs/verification/p3-2-1-acceptance.md`（创建服务 + 管理员创建/列表 API，86 项 Vitest）
- P3-2-2 验收：`docs/verification/p3-2-2-acceptance.md`（GameDay 查询/暂停/恢复，91 项 Vitest）
- P3-2-3 验收：`docs/verification/p3-2-3-acceptance.md`（Submission/幂等/并发，95 项 Vitest）
- P3-2-4 验收：`docs/verification/p3-2-4-acceptance.md`（玩家投影/公开历史/SSE，100 项 Vitest）
- P3-2 总验收：`docs/verification/p3-2-acceptance.md`（端到端安全/权限/QUICK 兼容，106 项 Vitest）
- P1-AUTH 审计：`docs/verification/p1-auth-audit.md`（直接注册端点绕过已修复，111 项 Vitest）
- P3-3 设计：`docs/decisions/p3-3-settlement-design.md`（设计已通过；LOCK/PREVIEW/SETTLE/ROLLBACK/RECOVERY）
- P3-3 计划：`docs/decisions/p3-3-implementation-plan.md`
- P3-3-1 验收：`docs/verification/p3-3-1-acceptance.md`（LOCK/PREVIEW + rulesVersion 固化；121 项 Vitest，已通过）
- P3-3-2 验收：`docs/verification/p3-3-2-acceptance.md`（SETTLE/Snapshot/下一 Day/失败恢复；128 项 Vitest，已通过）
- P3-3-3 验收：`docs/verification/p3-3-3-acceptance.md`（RECOVERY/ROLLBACK/LOCKED 暂停/Snapshot migration；140 项 Vitest；已通过）
- P3-3-4 最终验收：`docs/verification/p3-3-4-acceptance.md`（HTTP E2E 52/52、真实重启 17/17、Vitest 141/141；等待最终验收）
- P4 规划：`docs/decisions/p4-risk-register.md`（风险清单、优先级与实施顺序）
- P4-4 部署准备：`docs/decisions/p4-4-vps-deployment-plan.md`（轨道 A 已部署；VPS Ubuntu 26.04、Docker/Caddy 已运行；80/443 已放通；P4-1 生产备份/独立恢复待验收）
- P4-HUB 轨道 A 部署验收：`docs/verification/p4-hub-track-a-deployment-acceptance.md`（HTTPS、play 404、根域 API 404、静态资源；P4-1 冻结）
- P4-HUB 线上维护基线：`docs/verification/p4-hub-operations-baseline.md`（现状、人工检查、已知限制；不接 P4-1、不加监控服务）
- P4-2 / P4-3 范围决策：`docs/decisions/p4-2-p4-3-scope.md`（开放 play 前的安全/日志范围与 P4-1 依赖；P4-2.3 TOTP 已实施，其余未实施）
- P4-2.1 认证与权限盘点：`docs/verification/p4-2-1-auth-inventory.md`（P4-2.1 时点差距；TOTP 已由 P4-2.3 补齐；环境开关已由 P4-2.4.2 清理）
- P4-2.2 权限测试矩阵：`docs/verification/p4-2-2-permission-matrix.md`（4 项补测通过；当前全量 179/179；SSE 权限撤销、管理员 TOTP、管理端点限流已修复）
- P4-2.2.1 SSE 权限撤销：`docs/verification/p4-2-2-1-sse-revocation.md`（离房/关房/封禁/多房间/重连 5 项测试通过）
- P4-2.3 管理员 TOTP 设计：`docs/decisions/p4-2-3-totp-design.md`（Better Auth 内置插件；设计与实现记录）
- P4-2.3 管理员 TOTP 验收：`docs/verification/p4-2-3-admin-totp.md`（服务端强制、旧 Session 撤销、恢复码一次性、CLI 重置；P4-2.3 时点 172/172，当前全量 179/179；报告级验收通过）
- P4-2.4.1 管理端点限流与配置口径盘点：`docs/verification/p4-2-4-1-admin-rate-limit-config-inventory.md`（9 个管理处理函数原无限流；`ALLOW_GUEST`/`REGISTRATION_MODE` 原未读取；已按方案 A 清理并按表补齐）
- P4-2.4.2 管理限流与配置清理：`docs/verification/p4-2-4-2-admin-rate-limit-config.md`（9 个端点补齐限流、4 项测试；P4-2.4.2 时点 176/176；报告级验收通过）
- P4-2.5 安全收尾盘点：`docs/verification/p4-2-5-security-closeout.md`（只读；未发现越权主路径；低风险加固项与 P4-1/P4-3/P4-4 归属已汇总；报告级验收通过）
- P4-2.6 安全小范围加固：`docs/verification/p4-2-6-security-hardening.md`（审计邮箱清理、TOTP 辅助端点 no-store、logout/close/leave 限流；当前全量 179/179；报告级验收通过）
- P4-2.7 最终回归与冻结：`docs/verification/p4-2-final-acceptance.md`（35/179 全量 + 7 文件/31 项重点回归；42/46 路由复核；migration 无差异；P4-2 认证与权限范围冻结；报告级验收通过）
- P4-3.1 可观测性只读盘点：`docs/verification/p4-3-1-observability-inventory.md`（现有 15 处 console 事件、无 requestId；health/备份/恢复通知与轮转现状；SSE 5 连接短测缺口；只读盘点）
- P4-HUB Phase 0：`docs/decisions/p4-hub-routing.md`（方案 B；`kacyraho.site` 个人站、`play.kacyraho.site` 游局）
- P4-HUB Phase 1：`docs/verification/p4-hub-phase-1-acceptance.md`（Host 路由、个人站骨架、Home/Social）
- P4-HUB Phase 2：`docs/verification/p4-hub-phase-2-acceptance.md`（内容结构、项目详情、375/640/1280 响应式）
- P4-HUB 视觉语言：`docs/decisions/p4-hub-visual-language.md`
- P4-HUB 视觉与文案实现：`docs/verification/p4-hub-visual-language-implementation.md`（Quiet, Sharp & Celestial；报告级验收通过，视觉/文案冻结）
- P4-HUB 内容计划：`docs/decisions/p4-hub-content-plan.md`（Phase 3；Social 已配置，YouJu 介绍与三张截图、Music 10 首曲目已完成；About 保留简短页面，Games 已移出交付目标；轨道 A 不依赖 YouJu 仓库/Journal）
- P4-HUB Phase 3.1 验收：`docs/verification/p4-hub-phase-3-1-screenshot-audit.md`（截图公开安全审计）、`docs/verification/p4-hub-phase-3-1-content-audit.md`（全站内容完整性）、`docs/verification/p4-hub-phase-3-1-content-fixes.md`（Open Graph 与 Home 音乐描述修正；报告级通过）
- P4-HUB Phase 3.2 发布决策：`docs/decisions/p4-hub-phase-3-2-release-readiness.md`（轨道 A 已冻结；ICP/DNSPod/SSH 负责人确认；P4-1 本机真实 age 31/31（复验）且本机恢复演练通过；生产 identity 已生成并本地验证；未接入 VPS；VPS/真实电脑离线副本/独立待验收；个人站最小面；play 统一维护/404；`Opencode.pem` 已移出/绑定，轮换暂不要求）
- P4-1 真实 age 执行清单：`docs/verification/p4-1-real-age-execution-checklist.md`（本机 WSL2 + Docker Engine；tools 镜像已构建、age 1.1.1；本机真实 age 31/31（复验）且本机恢复演练通过；VPS/真实电脑离线副本/独立待验收）
- P4-1 本机真实 age 验收：`docs/verification/p4-1-real-age-local-acceptance.md`（31/31 两次，external-age；本机恢复演练通过；证据 `p4-1-real-age-local-evidence.json`、`p4-1-acceptance-evidence.json`）
- P4-1 生产密钥管理决策：`docs/decisions/p4-1-production-key-management.md`（方案 B（简化）：生产 identity 已生成并本地验证（2026-11-26）；未接入 VPS；单份电脑加密备份副本待建立；本机测试备份恢复演练已通过（31/31）；多 recipient 7/7 作为未来 C 参考）
- P4 个人项目轻量生产标准：`docs/decisions/p4-lightweight-production-standard.md`（已冻结：不采购对象存储；单份电脑离线副本；飞书告警可选或每周人工检查；同地点灾害风险已记录）
- P4 对象存储/告警未来选型参考：`docs/decisions/p4-1-production-infrastructure-selection.md`（当前不采购、未创建凭据）
- P4-1 基础镜像来源核验：`docs/verification/p4-1-image-provenance-verification.md`（Docker Hub 上游 digest 一致；Dockerfile 未改）
- P4-1 多 recipient / 轮换检查：`docs/verification/p4-1-multi-recipient-check.md`（7/7；取回+恢复本机通过；真实离线副本待验证；当前不采购对象存储）
- 本机 WSL2 + Docker 构建环境：`docs/verification/wsl2-docker-local-build-environment.md`（已安装记录：WSL 3.0.1、Ubuntu 26.04、Docker Engine 29.1.3）
- P4-1 验收：`docs/verification/p4-1-acceptance.md`（一致性备份/age/恢复/迁移保护；本地编排 31/31，本机真实 age 31/31（复验）且本机恢复演练通过；2026-11-28 VPS 真实备份/离线副本/WSL2 独立恢复/生产迁移已完成；T-076 E 待生产管理员 TOTP）
- T-076 生产切换记录：`docs/verification/t-076-production-cutover-20261128.md`（A-D 完成；app 0.1.1 healthy、10 条 migration；备份 cron；管理员已创建但 TOTP 未绑定；用户尚未申请 ICP 备案，`play` 被 DNSPod 拦截；play 仍 404）

Session 策略采用方案 A（Better Auth 默认存储 + 7 天 + 权限/备份/撤销补偿）；P4 部署前必须完成 HTTPS/Secure/备份加密验证。管理员 TOTP 已在本机实现并通过测试；生产管理员绑定、CSP 与生产 Cookie 实测仍待完成。

管理员初始化：

```powershell
$env:ADMIN_PASSWORD="至少10位密码"
npm.cmd run admin:create -- admin@example.com "管理员昵称"
```

管理员首次登录后进入 `/admin/security` 绑定 TOTP；验证器或恢复码丢失时：

```powershell
npm.cmd run admin:reset-2fa -- admin@example.com
```
