# 游局（YouJu）项目计划

> 状态：P3 已正式验收；P4-0 部署形态已确认（VPS + Docker + Caddy）；P4-1 本机真实 age 31/31（2026-11-26 复验）且本机恢复演练通过；等待 VPS/真实电脑离线副本/独立恢复验收；P4-HUB Phase 0/1/2 已通过，Phase 2.5.1 视觉与文案报告级验收通过并冻结；Phase 3 已配置 Social 三个真实链接，完成 YouJu 介绍与三张真实界面截图、Music 10 首真实曲目；About 保留简短页面；Games 已移出 Phase 3 交付目标；Phase 3.1 已验收冻结，截图 caption/alt、Open Graph 与 Home 音乐描述均已修正；Phase 3.2 轨道 A 决策已冻结；ICP / DNSPod / SSH 已按负责人确认；P4-1 本机 WSL2 + Docker Engine 已安装（Ubuntu 26.04 在 D:，Docker Engine 29.1.3），youju-tools 镜像已构建（age 1.1.1）；VPS/真实电脑离线副本/独立恢复待验收；生产密钥方案 B（简化）已确定（单 identity；单份电脑离线副本），本机测试备份恢复演练已通过（31/31）；生产 identity 已生成并本地验证（2026-11-26）；未接入 VPS；保存路径 `D:\YouJu-Secrets`（ACL 仅当前用户）；真实电脑加密备份副本待建立；多 recipient / 轮换本机 7/7 作为未来 C 参考；P4 轻量生产标准已冻结（不采购对象存储；单份电脑离线副本；飞书告警可选或每周人工检查）；基础镜像 digest 上游核对通过，Dockerfile 未改；仓库根 `Opencode.pem` 已移出、副本核验完成、腾讯云已绑定，轮换暂不要求；YouJu 公开仓库/演示链接与 Journal 待补充；P4-HUB 轨道 A 已部署并通过线上验收（2026-11-26）：`kacyraho.site` 个人站、`play` 全路径 404、www 301、根域 API 404；VPS Docker/Caddy 已运行，80/443 已放通；P4-1 生产备份/独立恢复仍未验收；未 commit/push。
> 2026-11-28 更新：P4-1 VPS 真实 age 备份、`D:\YouJu-Backups` 离线副本、WSL2 独立恢复、生产 migration 已完成；app `youju:0.1.2` healthy、10 条 migration；每日 03:15 备份 cron + logrotate 已装；生产管理员 `kacyraho@163.com` 已创建但 TOTP 未绑定；ICP 个人备案已提交、审核中，`play` 子域被 DNSPod 拦截，`play` 仍 404；E 待 ICP 审核通过 + TOTP。
> 日期：2026-11-23
> 负责人：项目负责人（产品/运营/最终决策）
> 实现：AI 开发工程师

---

## 1. 项目定位

游局是一个由个人运营的网页多人游戏平台。玩家通过浏览器直接游玩，不下载客户端。平台同时支持两类节奏完全不同的游戏：

| 模式 | 交互节奏 | 结算方式 | 第一阶段游戏 |
| --- | --- | --- | --- |
| 快速游戏 | 实时，几分钟一局 | 服务器实时判定 | 示例快速游戏（规则待定；后续密令 4～8 人） |
| 长期游戏 | 异步，每天提交有限行动 | 管理员手动触发服务器结算 | 示例长期游戏（规则待定；后续群岛 4～20 人） |

第一阶段的目标不是做“大而全的游戏门户”，而是建立一个**可持续加游戏**的最小平台：身份、房间、对局引擎、实时通知、长期游戏日循环、管理员结算、审计与备份。密令和群岛的完整规则尚未确定，因此第一阶段用**可运行的示例游戏**验证平台，而不是提前实现玩法细节。

### 1.1 产品原则

1. **服务器权威**：所有规则判定、随机数、计时、胜负都在服务端。客户端只提交“意图”和渲染“我可见的视图”。
2. **隐藏信息优先**：密令是信息不对称游戏。任何接口、页面、日志、实时消息都不得把玩家不该知道的信息发到该玩家的浏览器。
3. **模块自包含**：新增一款游戏应主要是“新增一个目录 + 注册”，而不是修改平台核心。
4. **不过度工程**：单实例、SQLite、进程内推送，先把平台跑稳；多实例、消息队列、微服务是验证过需求后的演进项。
5. **可维护优先于炫技**：类型安全、明确边界、自动化测试、可恢复的数据操作。
6. **数据不丢**：玩家提交、游戏状态、结算与暂停状态必须落库；服务器重启后从数据库恢复，不依赖内存。

### 1.2 第一阶段成功标准

- 一名新玩家能在 60 秒内以游客身份进入一个快速游戏房间并完成一局示例游戏。
- 示例快速游戏可以完整进行，无卡死、无泄密、断线可恢复、重启后可继续。
- 示例长期游戏可以完成至少 10 个游戏日的“提交 → 锁定 → 预览 → 结算 → 下一天”循环。
- 管理员可以暂停/恢复游戏日；暂停期间提交与结算被拒绝。
- 结算失败后可以安全重试；进程在结算中崩溃后，重启可将该日安全恢复为可重试状态。
- 管理员误结算可以在不丢数据的前提下回滚。
- 所有管理员高风险操作都有审计记录。
- 数据库每日自动备份，且完成过一次真实恢复演练。
- 新增第三款游戏时，不需要改动 `platform/engine`、`platform/realtime`、数据库主模型。

---

## 2. 第一阶段范围

### 2.1 平台能力（必须有）

- 认证：游客身份 + 邀请码注册 + 登录/登出 + 会话管理（Better Auth）
- 角色：玩家、管理员；长期游戏要求注册用户
- 邀请码：管理员生成、撤销、设置使用次数；注册强制校验
- 快速游戏大厅：房间列表、创建房间、房间码/邀请码加入、准备、开局、房主踢人
- 房间文字聊天：纯文本、长度/频率限制、管理员可删除；不做公共聊天室
- 对局壳：玩家列表、阶段/倒计时、公共日志、断线重连、移动端适配
- 服务端游戏引擎：动作校验、状态持久化、按玩家投影、幂等、审计
- 实时通知：SSE 单向推送 + HTTP 动作提交
- 长期游戏：游戏列表、查看自己参与的对局、每日行动提交/修改、暂停/恢复、锁定、管理员预览与结算、失败重试、结算历史
- 管理后台（最小集）：长期游戏管理、暂停/恢复、锁定/预览/结算/回滚、审计日志
- 结算可靠性：事务保护、SETTLING 落库、幂等 attemptId、启动恢复、快照回滚
- 基础安全：限流、CSRF/Origin 校验、安全响应头、权限校验
- 运维：健康检查、结构化日志、SQLite 备份/恢复脚本、启动恢复、部署说明

### 2.2 游戏

**第一阶段不实现密令/群岛的完整玩法。** 规则未定，先用两个示例游戏验证平台抽象：

| 示例 | game id | 模式 | 规模 | 目的 |
| --- | --- | --- | --- | --- |
| 示例快速游戏 | `demo-quick` | 快速 | 2～4 人 | 验证房间、动作流水线、投影、SSE、幂等、断线重连 |
| 示例长期游戏 | `demo-persistent` | 长期 | 4～20 人 | 验证游戏日、提交、暂停/恢复、预览、结算、失败重试、快照回滚 |

示例游戏规则应极小（例如“提交一个数字/资源分配，结算比较大小”），不追求趣味性，只用于技术验证。它们必须遵守与正式游戏相同的契约、测试与投影要求。

**密令（game id: `cipher`，后续阶段）**

- 4～8 人快速社交推理。
- 具体角色、阶段、发言/投票、超时、胜负规则尚未确定；规则文档确认后再实现。
- 平台先具备通用能力：私密身份、按玩家投影、阶段状态机、计时器、投票、淘汰、结算。

**群岛（game id: `archipelago`，后续阶段）**

- 多人异步策略，目标规模 4～20 人，每个游戏日由管理员手动结算。
- 地图、资源、行动类型、行动上限、结算公式、胜利条件尚未确定。
- 平台先具备通用能力：长期对局、游戏日、每日提交、暂停/恢复、锁定、确定性结算、快照/回滚。

### 2.3 明确不做（第一阶段）

- 密令/群岛的完整玩法（规则未定，等规则文档）
- 自动匹配算法/天梯/排行榜（先做房间制 + 房间码/邀请）
- 支付、订阅、广告
- 移动 App、桌面客户端
- 多语言（界面仅中文，代码标识英文）
- 多实例部署、Redis、消息队列、微服务
- 好友、私信、语音、图片上传、平台公共聊天室等复杂社交
- 第三方 OAuth 登录（可后置）
- 观战系统（接口预留，不实现 UI）
- 按现实时间自动锁定/自动结算长期游戏
- 自动化游戏平衡性分析

---

## 3. 用户与核心流程

### 3.1 角色

| 角色 | 能力 |
| --- | --- |
| 游客 | 浏览大厅、玩快速游戏、房间文字聊天、拥有临时昵称与 30 天会话；不能进入长期游戏/管理接口 |
| 注册玩家 | 游客全部能力 + 长期游戏、历史对局、稳定身份 |
| 房主 | 创建/关闭房间、踢出未开局玩家、开始游戏 |
| 管理员 | 生成/撤销邀请码、创建长期游戏、暂停/恢复游戏日、查看提交进度、锁定/预览/结算/重试/回滚、封禁用户、查看审计 |

### 3.2 快速游戏主流程

```
进入首页 → 选择示例游戏（或规则确认后的「密令」）→ 创建房间 / 输入房间码加入
→ 等待室（准备、房间文字聊天）→ 房主开局
→ 服务端创建 Game（含初始状态与随机种子）
→ 各玩家只拿到自己的投影视图
→ 阶段推进：提交动作 → 服务端校验/应用 → SSE 通知版本变化 → 客户端拉取新视图
→ 结束 → 结算页 → 可再来一局
```

### 3.3 长期游戏主流程

```
注册/登录 → 进入「群岛/示例长期游戏」→ 查看管理员把自己加入的对局
→ 当前游戏日 OPEN：提交有限行动（锁定前可修改）
→ 管理员可随时暂停（PAUSED）或恢复
→ 管理员锁定（LOCKED）→ 预览结算（previewHash）
→ 管理员确认结算：LOCKED → SETTLING → SETTLED
   - 失败：SETTLING → LOCKED，提交保留，可重试
   - 进程崩溃：启动时 SETTLING → LOCKED，管理员重新结算
→ 开启下一游戏日 → 玩家收到通知 → 查看结算报告 → 提交下一天行动
```

### 3.4 关键体验约束

- 首次进入不需要邮箱密码即可试玩快速游戏。
- 所有倒计时以服务器时间为准，客户端只做展示；长期游戏不按现实时间自动结算。
- 移动端 375px 宽度可完整操作；关键按钮触控目标 ≥ 44px。
- 断网/切后台恢复后，视图必须自动校正到服务端最新状态。
- 服务器重启后，玩家已提交的行动和游戏状态不得丢失；不做“内存里等着写库”的提交。
- 任何“我能不能做这个操作”的提示都只是 UI 提示，服务端必须独立校验。

---

## 4. 技术栈与选型

### 4.1 版本基线（2026-11-23 核实）

| 组件 | 选择 | 说明 |
| --- | --- | --- |
| 运行时 | Node.js 26 LTS | 开发机已验证 26.7.0；生产锁定同一大版本 |
| 框架 | Next.js 16.4.6（App Router） | 自托管 Node 长驻进程，不使用 Serverless |
| UI | React 19.3.1 | 与 Next 16 配套 |
| 语言 | TypeScript 5.9.3（保守） | 当前 latest 为 7.0.2（原生编译器）；P0 验证兼容后再评估升级 |
| 样式 | Tailwind CSS 4.3.5 | CSS-first `@theme`，无 `tailwind.config.js` |
| ORM | Prisma 7.10.1 + `@prisma/adapter-better-sqlite3` 7.10.1 | **不要用 npm `latest`**：当前 latest 指向 8.0.0-rc |
| 数据库 | SQLite（WAL 模式） | 单文件、单写者，适合回合制与个人规模 |
| 校验 | Zod 4.6.7 | 所有外部输入与游戏动作 payload |
| 测试 | Vitest 5.1.1 + `@vitest/coverage-v8` 5.1.1 | 纯规则单测 + 临时 SQLite 集成测试 |
| 认证 | Better Auth 1.7.27 | 邮箱密码 + anonymous 游客 + session；P1 先 spike |
| 密码哈希 | Better Auth 默认（P1 记录算法/参数） | 回退方案才使用 `@node-rs/argon2` 2.2.2 |
| 图标 | lucide-react 1.78.0 | 按需引入 |
| 包管理 | npm 11.19.0 | 提交 `package-lock.json` |

> Windows 注意：本机 PowerShell 执行策略禁止运行 `npm.ps1`，所有命令使用 `npm.cmd` / `npx.cmd`。

### 4.2 关键选型说明

**为什么自托管长驻 Node，而不是 Vercel/Serverless**

SQLite 需要持久文件系统，SSE 需要长连接，管理员结算和定时扫描需要常驻进程。Serverless 三者都不成立。第一阶段明确按“单台 VPS + 反向代理 + 一个 Node 进程”设计。若未来流量增长，再评估 Postgres + 多实例 + Redis，而不是现在提前抽象。

**为什么实时通道用 SSE，而不是 WebSocket**

- 密令是阶段制：服务端广播“状态变了”，客户端拉取自己的投影视图。上行只有低频动作提交，用 POST 足够。
- SSE 由浏览器原生 `EventSource` 支持，自带重连；Next.js Route Handler 直接返回 `ReadableStream` 即可，不需要自定义 server、不需要 Socket.IO。
- 代理层只需关闭缓冲；HTTP/2 下多路复用可规避 HTTP/1.1 的 6 连接限制。
- 若未来出现高频双向玩法（实时操作类），再引入 WebSocket；当前不需要。

**为什么用 Better Auth，而不是完全自建认证**

- 需求包含游客、邮箱密码、邀请码、RBAC、SSE Cookie 鉴权，自建需要正确处理会话固定、CSRF、密码哈希、限流、Cookie 属性等高风险细节。
- Better Auth 1.7.27 的 peer 明确支持 Next 16 / React 19 / Prisma 7 / Vitest 5，官方提供 `anonymous` 插件与 Prisma adapter，正好覆盖游客与邮箱密码。
- Auth.js 的 npm `latest` 仍是 4.x，v5 需额外确认；且没有官方游客能力。
- P1 第一步做 Better Auth + SQLite + anonymous + 邀请码 spike；失败则按 ARCHITECTURE §7.9 回退自建薄层，不并行维护两套。
- 不引入 tRPC / GraphQL：REST + Zod + 显式服务层足够，减少框架耦合和调试成本。

**为什么长期游戏只由管理员手动推进**

- 运营节奏由负责人控制；现实时间自动结算会带来时区、错过结算、玩家争议等复杂度。
- 结算状态机 `OPEN → LOCKED → SETTLING → SETTLED` + `PAUSED` 落库，支持暂停/恢复、失败重试和崩溃恢复。
- 可选截止时间只做 UI 提示，不自动改变状态。

**为什么不用 Server Actions 处理游戏动作**

游戏动作需要稳定的 HTTP 接口、幂等键、可测试的服务层、SSE 配套和未来的客户端解耦。Route Handler + service 更合适。认证相关表单使用 Better Auth 的 API/客户端，不混入游戏动作层。

**为什么状态用 JSON 而不是拆成大量表**

游戏状态因游戏而异，拆表会让平台核心与具体规则耦合。平台只持久化不透明的 `state` JSON（由游戏模块的 Zod schema 解析），平台级查询字段（状态、版本、时间、玩家）单独建列。群岛状态可能较大，但每天只结算一次，读写成本可接受。

**为什么单实例 + 进程内 Hub**

个人运营规模下，单进程足够。进程内 EventEmitter 实现简单、无额外运维。明确记录“单实例假设”，多实例演进路径见架构文档。

---

## 5. 开发阶段与验收标准

> 时间估算按“熟悉代码库的 AI + 一名负责人验收”计算，仅用于排期参考，不作为承诺。
> 每个阶段结束必须通过 `npm run verify`（lint + typecheck + test + build）并完成该阶段验收清单。

### P0 项目基座与技术验证（约 1～2 天）

**任务**

- `git init`，建立 `.gitignore`、`.nvmrc`、`.env.example`、`README.md`
- 初始化 Next.js 16.4.6（App Router + src 目录 + TypeScript + Tailwind + ESLint）
- 接入 Prisma 7.10.1 + `@prisma/adapter-better-sqlite3`，建立 Prisma 7 config
- 用最小 `SystemCheck` 模型验证 SQLite JSON 字段、迁移、读写；不提前落地业务表
- 接入 Vitest、路径别名、基础测试脚本
- 建立目录骨架、全局深色主题、根布局、错误页、404
- 建立 `npm run verify` 与 `npm run db:*` 脚本
- `/api/health`：检查数据库可用性
- 开发用 SSE 路由，验证流式输出
- 记录技术验证结果到 `docs/verification/p0.md`

**验收**

- [x] `npm run dev` 可启动，首页为深色大厅占位页
- [x] `npm run build` 成功，`npm start` 可运行
- [x] `npm run test` 运行通过（至少一个真实断言）
- [x] `npm run lint`、`npm run typecheck` 无错误
- [x] `prisma migrate dev` 能创建数据库；`prisma generate` 产物路径正确
- [x] SQLite `Json` 字段写入/读取通过
- [x] `/api/health` 返回 200 且包含数据库状态
- [x] SSE 路由能持续输出心跳/事件
- [x] 目录边界 ESLint 规则生效
- [x] 仓库无 `.env`、数据库文件、密钥被提交

> P0 结果：通过。详细记录见 `docs/verification/p0.md`。发现并处理：Prisma 7.10 使用 `prisma7.config.ts`；Next 16 `cacheComponents` 与 SSE 的 `runtime`/`dynamic` 冲突，已关闭；`output: standalone` 与 `next start` 冲突，延后到 P4。

### P1 认证、访问控制与房间（约 4～6 天）

> **Spike 状态（2026-11-23）**：Better Auth 1.7.27 实际 HTTP Spike 通过（28/28 + 4/4），报告见 `docs/verification/p1-better-auth-spike.md`。等待负责人审阅并决定 Session token 存储策略后，才开始正式认证。

**开发顺序（不得跳步）**

1. **Better Auth Spike**：实际跑通兼容性、注册/登录、session、Cookie、anonymous、游客升级、Origin/CSRF、限流、schema 生成/迁移、Next 16 App Router 运行。输出 `docs/verification/p1-better-auth-spike.md`，等负责人审阅。
2. **正式认证**：注册、登录、登出、session、游客、用户资料、管理员角色、邀请码注册、邀请码管理、权限检查、基础限流、管理员初始化。仅在 Spike 通过后开始。
3. **权限系统**：普通用户/游客/管理员边界，服务器端 Session + 数据库校验。
4. **基础房间**：创建、邀请码加入、人数限制、房主、玩家列表、离开、状态、关闭、房间文字聊天、SSE 房间事件、刷新恢复。

**任务**

- Better Auth 1.7.27 + Prisma 7 + SQLite Spike（先做）
- `anonymous` 插件：游客创建、昵称、后续注册/绑定的 `onLinkAccount` 迁移
- 邀请码注册（强制；管理员生成/撤销/设置次数）
- User 扩展字段 `role`/`status`；`requireUser` / `requireRegistered` / `requireAdmin`
- 登录/注册/游客创建/聊天限流
- 全局布局：顶部导航、用户菜单、移动端导航
- 统一 API 响应与错误模型、请求日志、基础审计
- 房间：创建、随机房间码、名称、人数上限、房主、成员列表、加入、离开、关闭；仅 `LOBBY/CLOSED`
- 房主转移（最早加入者）、空房关闭、非房主关闭失败、关闭后写操作拒绝
- 房间成员并发加入/座位分配测试
- 房间文字聊天：纯文本、长度/频率限制、分页、管理员删除、软删除 + 审计
- 房间 SSE：成员/状态/房主/聊天/关闭信号；刷新/重连恢复；跨房间隔离
- 最小 UI：创建、加入、Lobby、成员列表、邀请码复制、聊天、离开/关闭

**验收**

- [x] Better Auth Spike 报告已提交并获确认
- [x] 游客创建、昵称、Session 持久化（API；页面 UI 随房间阶段实现）
- [x] 注册必须使用有效邀请码；无邀请码/失效邀请码被拒绝
- [x] 管理员可生成、撤销邀请码并设置使用次数；次数用尽后不可用
- [x] 注册 → 登出 → 登录，Session 保持（API）
- [x] 游客升级注册时，迁移事务与 GuestLink 幂等框架完成；P2-A 已补房间/游戏/聊天/行动外键迁移与冲突回滚
- [x] 未登录访问需要注册的 API 返回 401；普通用户访问管理 API 返回 403
- [x] 游客不能访问长期游戏/管理接口；只能执行明确允许的操作（守卫已实现）
- [x] 错误密码不区分“账号不存在/密码错误”
- [x] 连续失败登录/注册触发 429；限流窗口过后恢复
- [x] Cookie 具备 HttpOnly、SameSite=Lax、Path、Max-Age=604800；Secure 待 P4 HTTPS 实测
- [x] Session 7 天；`logout-all`、管理员撤销指定用户/全量撤销
- [x] 管理员初始化 CLI；管理员角色/状态变更受服务器权限控制
- [x] 认证/邀请码/权限/游客迁移自动化测试通过（25 项）
- [x] 独立验收库真实 HTTP 验收通过（25 项）
- [x] 房间创建/加入/离开/关闭流程通过集成测试
- [x] 房间码错误、房间已关闭、房间满、重复加入均有明确结果
- [x] 房主离开后转移给最早加入者；空房自动关闭；非房主关闭 403
- [x] 座位唯一约束在并发加入时不重复，人数不超过上限
- [x] 房间文字聊天：纯文本、超长/超频被拒绝、非成员/关闭后发送失败、管理员删除 + 审计
- [x] 消息分页有上限，删除消息不返回正文
- [x] 房间 SSE 收到成员/状态/房主/聊天/关闭信号；非成员 403；跨房间不泄漏；刷新/重连恢复
- [x] 游客与注册用户均可创建/加入/聊天；不能伪造 hostId/userId
- [x] 最小房间 UI 可用；刷新后恢复房间
- [x] 集成测试覆盖房间操作、聊天、SSE 资源清理
- [ ] 全局布局：顶部导航、用户菜单、移动端导航

> **P1 房间子阶段完成（2026-11-23）**：报告见 `docs/verification/p1-rooms-acceptance.md`。P1 房间状态为 `LOBBY/CLOSED`，未实现游戏玩法；P2-A 已扩展为 `LOBBY/IN_GAME/FINISHED/CLOSED`。UI 功能验收见 `docs/verification/p1-ui-acceptance.md`；桌面 1280/真实手机 375 视口建议负责人复核。

### P2 游戏引擎、SSE 与示例快速游戏（约 4～6 天）

> **P2 分两段**：P2-A 引擎基础设施（契约、注册表、持久化、Action、投影、事件、房间关联）；P2-B 示例游戏。不要同时设计引擎和完整游戏。
> **状态（2026-11-24）**：P2-A 引擎与 P2-B 示例游戏完成，等待负责人审查；P3 未开始。验收报告见 `docs/verification/p2a-acceptance.md`、`docs/verification/p2b-acceptance.md`。

**任务（P2-A 已完成）**

- [x] `GameDefinition` 契约、`defineGame` 校验、注册表、确定性 RNG。
- [x] `Game / GamePlayer / GameAction` 持久化与迁移。
- [x] 房间 `LOBBY → IN_GAME → FINISHED → CLOSED`；事务开局、玩家快照、幂等/并发保护。
- [x] Action 流水线：Session + GamePlayer 身份、`(gameId, actionId)` 幂等、`(gameId, seq)` 保序、revision 乐观并发。
- [x] 按玩家投影；不返回 `Game.state` 或他人秘密；投影泄漏测试。
- [x] 结束后 Game/Room 同事务 FINISHED；IN_GAME/FINISHED 房间行为。
- [x] 对局 SSE 版本通知，只发信号。
- [x] 65 项 Vitest、64 项独立 HTTP 验收、`npm run verify` 通过。

**P2-B（已完成，等待审查）**

- [x] 原创 4～6 人快速游戏 `demo-quick`「暗牌竞速」：3 轮、私有手牌、暗牌、公开胜局与揭晓。
- [x] 对局 UI：手牌、出牌状态、公开胜局、已揭晓轮次、规则、公开日志、结束结果。
- [x] 房间侧栏：游戏列表、人数校验、房主开始、进入对局/查看结果。
- [x] 规则单测、固定 seed 重放、投影泄漏、平台集成、独立 HTTP 验收与桌面/窄屏 UI 验收。
- [x] 74 项 Vitest、73 项独立 HTTP 验收、`npm run verify` 通过。
- [x] 规则文档：`docs/rules/demo-quick.md`；验收报告：`docs/verification/p2b-acceptance.md`。


### P3 长期游戏框架与示例长期游戏（约 5～7 天）

> **P3 设计提案（2026-11-24）**：`docs/decisions/p3-persistent-game-design.md`。P3-1 已完成并通过架构审查；P3-2 服务层设计：`docs/decisions/p3-2-service-design.md`，实施计划：`docs/decisions/p3-2-implementation-plan.md`（待审查，未实现）。

**任务**

- GameDay 状态机 `OPEN/LOCKED/SETTLING/SETTLED/PAUSED` 与迁移
- Submission 多版本、`invalidatedAt`、有效提交查询
- 玩家每日提交/修改；锁定后冻结
- 管理员：创建对局（指定玩家名单，4～20 人）、查看提交进度、暂停/恢复、锁定、预览、结算、重试、回滚
- 结算三阶段：`beginSettle` / `compute` / `applySettle`；失败 `failSettle`
- `previewHash` 确认令牌；同 seed 预览与结算一致
- 启动恢复：SETTLING → LOCKED；结算中断不自动应用
- GameSnapshot、rollback、AdminAuditLog
- 示例长期游戏 `demo-persistent`（4～20 人，极小资源规则）
- 10 天连续模拟、失败注入、崩溃恢复、4～20 人规模测试

**验收**

- [ ] 模拟 10 个游戏日完整循环，状态与资源不变量成立
- [ ] 玩家锁定后不能修改提交；管理员锁定后所有提交冻结
- [ ] 预览结果与正式结算结果一致（同一 seed）
- [ ] 重复结算请求幂等，不重复推进
- [ ] 结算失败后回到 LOCKED，提交保留，可重试且结果一致
- [ ] 人为在 SETTLING 中终止进程，重启后该日回到 LOCKED 并写审计
- [ ] 暂停期间提交/结算被拒绝；恢复后回到暂停前状态
- [ ] 回滚到结算前快照后，游戏状态与版本一致；下一天受影响提交被标记作废且可追溯
- [ ] 非管理员无法调用暂停/恢复/锁定/结算/回滚接口
- [ ] 每次暂停、恢复、锁定、结算、失败、回滚都有审计记录
- [ ] 结算页展示每个玩家的变化摘要（不泄露他人私有行动）
- [ ] 4～20 人提交与结算在可接受时间内完成

### P4 上线加固（约 2～3 天）

**任务**

- Docker/Standalone 构建、Caddy/Nginx 反代（HTTP/2、SSE 不缓冲）
- 数据库迁移执行策略、每日备份、恢复脚本、备份失败告警
- 安全响应头、CSP（先 Report-Only 或 nonce 方案验证）
- 健康检查、日志轮转、磁盘监控
- 错误页、维护模式
- 轻量验证：5 SSE 连接短测、慢查询；真实压力出现后再扩展
- 隐私说明/服务条款最小版本

**验收**

- [ ] 生产构建在容器中运行，重启后数据完整
- [ ] HTTPS + HTTP/2 生效；SSE 经反代不缓冲
- [ ] 备份文件可在全新环境恢复并通过 smoke test
- [ ] 50 个并发 SSE 连接稳定 10 分钟，无内存持续增长
- [ ] 20 个并发动作无丢失、无重复、无 500
- [ ] 结算中断模拟后，重启恢复流程符合预期
- [ ] 安全头检查通过；无明文密钥进入日志
- [ ] 运维手册包含启动、停止、迁移、备份、恢复、回滚步骤

### P4-HUB 个人网站与游局双入口（Phase 2.5.1 已验收冻结，Phase 3 内容待启动）

**定位**

- `kacyraho.site`：Kacyraho Personal Hub，六个栏目：Home、Projects、Games、Music、Journal、About。
- `play.kacyraho.site`：游局，现有路径不变。
- `www.kacyraho.site`：301 到根域。
- 方案 B：一个 Next.js 应用、一个 Node 进程；个人站页面静态化，不接数据库、Cookie 和游局认证。

**Phase 0 已完成（仅文档）**

- 双入口 Host 路由优先级、`/games` 不重定向约束、根域 `/api/*` 404、play `/site/*` 跳转。
- Caddy / Next Proxy / Service 职责矩阵。
- 静态资源契约（`icon.png`、`robots.ts`、`sitemap.ts`、`public/hub`）。
- 路由、认证、静态资源、RSC、SSE、SEO 测试矩阵。
- 详细设计：`docs/decisions/p4-hub-routing.md`。

**Phase 1 已完成（本地）**

- `src/proxy.ts` + Host 路由单元测试（16/16）。
- 个人站 layout、Home、Social、六个栏目占位页。
- 生产 standalone HTTP 验证 92/92；浏览器导航/后退/前进通过。
- 未修改 P3 引擎、数据库、游局 API/认证路径。
- Caddy/Compose 的实际双入口修改留到 P4-4。
- Phase 1 报告：`docs/verification/p4-hub-phase-1-acceptance.md`。

**Phase 2 已完成（本地）**

- Projects 详情补充 YouJu 架构与开发状态；Games/Music/Journal/About 内容结构与空状态。
- 375px iframe 逐页无水平溢出；640/1280 生产构建截图检查。
- robots 单一实现 `public/site/robots.txt`；play trailing-slash/API 回归测试补齐。
- 验收报告：`docs/verification/p4-hub-phase-2-acceptance.md`。

**Phase 2.5 视觉与文案（已验收冻结）**

- 按 `docs/decisions/p4-hub-visual-language.md` 重构 Home、Projects、Games、Music、Journal、About。
- 采用 Quiet, Sharp & Celestial 文案：中文标题、英文氛围标签/状态、`In Development`。
- 移除编号眉题、英文口号、空状态卡片、Social 卡片和大部分装饰。
- 375px 逐页无水平溢出；640/1280 截图与灰度检查通过。
- 验收报告：`docs/verification/p4-hub-visual-language-implementation.md`。
- 视觉与文案冻结；下一阶段只补真实内容，计划见 `docs/decisions/p4-hub-content-plan.md`。
- `OFF SCREEN` 暂时保留；Music 已有真实内容，Games 已移出交付目标，后续只按实际观感判断是否仍然合适。

**Phase 3 内容填充（进行中）**

- Social：GitHub / Steam / 网易云音乐三个真实链接已接入。
- YouJu：介绍、架构、进度完成；三张真实界面截图（入口 / 房间 / 对局）已接入项目页；未发现公开 YouJu 仓库，在线体验待部署。
- Music：网易云公开歌单中的 10 首真实曲目已接入，不使用封面、不嵌入播放器。
- About：保留简短自我介绍与社交入口，不再扩展。
- Games：已移出 Phase 3 交付目标；保留现有页面与空状态「还没有整理。」，不公开 Steam 游戏库。
- Journal：仍为空状态，等待真实文章。

**Phase 3.1 内容收尾（已验收冻结）**

- YouJu 截图公开安全审计：通过，无高/中风险；房间截图 caption/alt 已修正。
- 全站内容完整性验收：通过；七个页面、内部/外部链接、图片、空状态、375/640/1280 排版和基础 SEO 均通过。
- 两项建议已修正：Open Graph 改为 per-page（7/7 对齐）；Home 音乐描述与 Music 页同步。
- H1/H3 标题层级暂不处理，保留为可选观察。
- 阶段结论：2026-11-25 报告级验收通过，内容与视觉冻结。
- 验收报告：`docs/verification/p4-hub-phase-3-1-screenshot-audit.md`、`docs/verification/p4-hub-phase-3-1-content-audit.md`、`docs/verification/p4-hub-phase-3-1-content-fixes.md`。

**Phase 3.2 发布决策（轨道 A 已冻结）**

- 决策已冻结；ICP / DNSPod / SSH 已按负责人确认；P4-1 本机真实 age 31/31（复验）且本机恢复演练通过，VPS/真实电脑离线副本/独立恢复待验收；仍未获部署授权。
- P4-1 本机 WSL2 + Docker Engine 已安装（Ubuntu 26.04 在 D:，Docker 29.1.3）；youju-tools 镜像已构建（age 1.1.1）；VPS/真实电脑离线副本/独立恢复待验收；生产密钥方案 B（简化）已确定（单 identity；单份电脑离线副本），本机测试备份恢复演练已通过（31/31）；生产 identity 已生成并本地验证（2026-11-26）；未接入 VPS；保存路径 `D:\YouJu-Secrets`（ACL 仅当前用户）；真实电脑加密备份副本待建立；多 recipient / 轮换本机 7/7 作为未来 C 参考；P4 轻量生产标准已冻结（不采购对象存储；单份电脑离线副本；飞书告警可选或每周人工检查）；基础镜像 digest 上游核对通过，Dockerfile 未改；VPS Docker/Caddy 已运行，80/443 已放通；P4-1 生产备份/独立恢复待验收。
- 轨道 A：`kacyraho.site` 公开；`play.kacyraho.site` 由 Caddy 对所有路径统一维护/404；YouJu 不提供在线体验链接。
- 发布门禁收敛为个人站最小发布面；P4-1 真实 age 等既有 S0 保留，不豁免。
- 轨道 B（游局公开）暂缓，P4-2～P4-4 全量门禁保留。
- 公开面：内容、链接、SEO、OG 已就绪；YouJu 仓库/在线体验不阻塞 A。
- `Opencode.pem`：已移出、副本核验完成、腾讯云已绑定；轮换暂不要求，如未来发现暴露再撤销/轮换。
- 阻塞项：80/443 与 HTTPS、P4-1 VPS/真实电脑离线副本/独立恢复未验收、个人站 Caddy/Compose/env、P4-2 公开面安全、P4-3 最低可观测性。
- 详细清单：`docs/decisions/p4-hub-phase-3-2-release-readiness.md`。

**验收方向**

- 根域 `/games` 与 `/games/*` 永不重定向到 play。
- 根域 `/api/*` 404；play 现有 API/SSE 正常。
- 未配置 Social 链接显示“链接待配置”，不生成假 URL。
- 真实生产构建下 RSC 导航、刷新、前进/后退正常。

### P5 密令完整玩法（规则确认后，约 5～8 天）

**任务**

- 规则文档落地：角色配置、阶段机、行动、投票、胜负、超时
- 状态模型、动作 schema、投影、结算
- 游戏面板 UI（身份卡、阶段操作、投票、日志）
- 服务端计时器/截止时间推进（若规则需要）
- 规则单测、完整对局模拟、投影泄漏测试
- 移动端适配与可访问性检查

**验收**

- [ ] 4～8 人配置均可完成整局
- [ ] 规则文档中的每条规则至少有一个对应测试
- [ ] 100 局脚本化模拟无异常、无卡死、必然终止
- [ ] 每个玩家的 API/页面/SSE 均不包含他人秘密
- [ ] 超时/掉线按规则推进，不依赖客户端
- [ ] 管理员可在不读取秘密的情况下处理卡局（或明确恢复流程）
- [ ] 375px 宽度无横向滚动，关键操作可单手完成
- [ ] 真人对局验收：无规则歧义、无“按钮没反应”

### P6 群岛完整玩法（规则确认后，约 5～8 天）

**任务**

- 规则文档落地：地图、资源、行动、冲突、随机事件、胜负
- 4～20 人长期对局配置与平衡
- 每日行动 schema、投影、确定性结算
- 地图/资源/行动 UI、结算报告
- 10～30 天模拟、冲突与边界测试

**验收**

- [ ] 4～20 人完整对局可推进 30 天
- [ ] 规则文档每条规则有测试
- [ ] 同 seed 结算可复现
- [ ] 玩家不能看到他人未公开行动
- [ ] 管理员预览与正式结算一致
- [ ] 结算报告清晰、无泄密
- [ ] 真实玩家试玩验收

### P7 运营迭代（持续）

- 第三款游戏验证模块化
- 对局历史、玩家资料、简单统计
- 邀请体系、观战、公开匹配
- 多实例演进（Postgres + Redis）——仅在真实压力出现后

---

## 6. 测试与质量门槛

| 层级 | 范围 | 工具 | 门槛 |
| --- | --- | --- | --- |
| 单元 | 游戏规则、投影、RNG、工具函数 | Vitest | 游戏规则分支覆盖 ≥ 90% |
| 集成 | 引擎事务、幂等、权限、房间、结算 | Vitest + 临时 SQLite | 关键路径全覆盖 |
| 端到端 | 注册 → 开局 → 完成一局；管理员结算 | 可选 Playwright（P3 起） | 主流程无阻断 |
| 安全 | 投影泄漏、越权、CSRF、限流 | Vitest + 手工清单 | 每次涉及权限/投影的改动必须补测试 |
| 构建 | 类型、lint、生产构建 | `npm run verify` | 零错误 |

**投影泄漏测试要求**：任何新增游戏或新增视图字段，必须用“包含全部秘密的状态”对每个 viewer 投影并序列化，断言结果不包含禁止出现的键/值。不能只靠人工检查。

**规则模拟测试要求**：游戏必须支持用固定 seed 重放。测试用脚本玩家跑完整局，断言终止性、不变量、状态可序列化。

---

## 7. 风险摘要

完整分析见 `ARCHITECTURE.md` §13–15。摘要：

| 类别 | 最高风险 | 缓解 |
| --- | --- | --- |
| 安全 | 隐藏信息经 API/SSE/RSC/日志泄露 | 按玩家投影、白名单序列化、泄漏测试、RSC 不传原始 state |
| 安全 | 越权替他人行动/管理员误操作 | 每请求服务端鉴权、归属校验、RBAC、审计、二次确认 |
| 安全 | 认证库集成/配置错误 | Better Auth P1 spike；审查 Cookie/session/密码配置；失败回退自建薄层 |
| 数据 | SQLite 单文件损坏/误删 | WAL、每日备份、恢复演练、迁移前备份 |
| 数据 | 手动结算错误/中断 | 预览 + previewHash、SETTLING 落库、快照、启动恢复、幂等、回滚、审计 |
| 数据 | 服务器重启丢提交/状态 | 提交即写库；业务状态全部落库；启动恢复；禁止内存作为唯一真相 |
| 技术 | 单实例假设被打破 | 明确约束；未来 Redis/Postgres 演进路径 |
| 技术 | Prisma 7 预发布误导（latest 指向 8 RC） | 固定 7.10.1，CI 锁定 lockfile |
| 技术 | SSE 被代理缓冲/连接泄漏 | 心跳、`X-Accel-Buffering: no`、清理测试、压测 |
| 产品 | 密令/群岛规则未定导致返工 | 第一阶段只做示例游戏；规则文档确认后再实现完整玩法 |

---

## 8. 已确认方向与待确认决策

> 以下为 2026-11-23 负责人确认后的状态。未标记“已确认”的内容仍是默认假设，需继续确认。

### 8.0 状态总览

| 编号 | 状态 | 说明 |
| --- | --- | --- |
| D1 | 待规则，第二阶段（P5） | 密令规则未定；第一阶段不实现完整玩法 |
| D2 | 待规则，第二阶段（P6） | 群岛 4～20 人已确认；规则与参与方式待定 |
| D3 | 单实例已确认；VPS/域名/正式部署延后到 P4 | 单实例、SQLite、手动结算已确认 |
| D4 | 已确认 | SSE + POST |
| D5 | 已确认 | 邀请码注册，不开放公开注册；管理员管理邀请码；游客快速游戏；长期需注册 |
| D6 | 已确认 | 保留房间内文字聊天；不做好友/私信/语音/图片/公共聊天室 |
| D7 | 能力已确认；安全强度部分待定 | 审计、暂停/恢复、失败重试、TOTP 上线前必需 |
| D8 | 待定（有默认方案） | 深墨黑 + 暖铜金；可先用 token 推进 |
| D9 | 待定（有默认方案） | 数据保留/删号/隐私说明 |
| D10 | 已确认 | 第一阶段免费、无广告、无支付 |
| D11 | 已评估，P1 验证 | 采用 Better Auth 1.7.27，失败回退自建薄层 |
| D12 | 已确认 | 第一阶段只做示例快速/长期游戏 |
| D13 | 已确认 | 长期游戏日状态机 OPEN/LOCKED/SETTLING/SETTLED/PAUSED |
| D14 | 已确认 | 管理员手动推进，不按现实时间自动结算 |

### D1. 密令规则（第二阶段 P5，暂不阻塞当前开发）

需要你提供或一起确定：

1. 支持人数与角色板子（4/5/6/7/8 人分别有哪些角色、阵营）。
2. 游戏阶段顺序（例如：夜间行动 → 白天讨论 → 投票 → 结算），每阶段时限。
3. 玩家交流方式：平台内文字？外部语音？是否需要私聊？
4. 投票规则：公开/秘密、平票处理、能否弃票、能否改票。
5. 死亡/淘汰后的参与方式（是否可观战、是否可发言）。
6. 胜负条件与特殊结算。
7. 掉线/超时/中途退出的处理。
8. 是否需要“房主自定义角色配置”。

### D2. 群岛规则（第二阶段 P6，4～20 人已确认）

需要你提供或一起确定：

1. 地图/区域结构与玩家初始位置。
2. 资源种类、产出、消耗、上限。
3. 每个游戏日允许的行动类型与数量上限。
4. 行动结算顺序与冲突处理（同一区域争夺、同时攻击等）。
5. 随机事件与随机性来源（是否接受固定 seed 的可复现随机）。
6. 胜利条件与游戏结束判定。
7. 玩家间交互（交易、结盟、攻击）与信息可见性。
8. 一个游戏日现实时间多长；提交截止如何定义（管理员手动锁定是否足够）。
9. 参与者如何进入对局：管理员创建时指定玩家名单（推荐，简单可控），还是玩家自行报名（需要额外的报名/候补模型）？

### D3. 部署形态

**已确认**：单实例架构、Next.js + TypeScript + SQLite、管理员手动推进。**VPS、域名与正式部署暂不考虑，留到 P4。**

| 选项 | 说明 | 推荐 |
| --- | --- | --- |
| A. 单台 VPS + Docker + Caddy | SQLite 持久卷、SSE 长连接、完全可控 | ✅ P4 采用 |
| B. 自有 Windows 机器 + 反向代理 | 成本低，但可用性/备份/安全需自己保证 | 可行，不推荐长期 |
| C. Vercel + 托管数据库 | 与 SQLite/SSE/常驻结算冲突，需要改架构 | ❌ 不采用 |

**P4 前需要确认**：VPS、域名、预算。

### D4. 实时通道

**已确认：SSE + POST。**

| 选项 | 优点 | 缺点 | 结论 |
| --- | --- | --- | --- |
| SSE + POST | 原生支持、简单、自动重连、无额外依赖 | 单向；HTTP/1.1 有连接数限制 | ✅ 采用 |
| WebSocket（Socket.IO） | 双向、房间抽象成熟 | 需要自定义 server/额外运维 | 未来高频玩法再考虑 |
| 轮询 | 最简单 | 延迟与请求量差 | ❌ |

### D5. 账号与开放策略

**已确认（2026-11-23）**：

- 初期采用**邀请码注册，不开放公开注册**。
- 管理员可以生成、撤销邀请码，并设置使用次数。
- 快速游戏支持游客身份，不要求注册。
- 长期游戏需要注册账号。
- 第一版采用房间制，不做自动匹配。

| 选项 | 说明 | 状态 |
| --- | --- | --- |
| 邀请码注册 | 控制规模、减少滥用；管理员管理 | ✅ 已确认 |
| 公开注册 | 增长快，但审核/滥用成本高 | ❌ 第一阶段不做 |
| 游客快速游戏 | 降低试玩门槛 | ✅ 已确认 |
| 长期游戏需注册 | 稳定身份与数据归属 | ✅ 已确认 |

**待确认**：游客是否允许创建房间（推荐允许）、游客数据保留多久（建议 30 天无活动清理）。

### D6. 交流与内容

**已确认（2026-11-23）**：

- 第一版保留**房间内文字聊天**。
- 暂不开发好友、私信、语音、图片上传、平台公共聊天室。
- 聊天按纯文本渲染，限长/限频，管理员可删除。
- 昵称允许重复，房间内用座位号/用户标识区分。

### D7. 管理员与安全强度

**已确认（2026-11-23）**：

- 管理员操作必须有审计。
- 支持暂停/恢复游戏日。
- 结算失败可重试；进程中断可安全恢复。
- 管理员 TOTP 双因素认证是**游局公开或管理面暴露前的必要安全要求**；轨道 A 仅公开个人站时可延后，不阻塞当前开发。
- **实现状态（2026-11-26）**：P4-2.3 已在本机完成 Better Auth `twoFactor`、服务端强制校验、登录二次验证 UI、管理员安全页、加密恢复码与 CLI 重置；P4-2.4.2 已补齐 9 个管理端点限流并清理假配置；P4-2.5 只读安全收尾盘点完成；P4-2.6 已完成审计邮箱清理、TOTP 辅助端点 no-store 与三个玩家 mutation 限流。当前全量 179/179 测试与构建通过，P4-2.3、P4-2.4.2、P4-2.5、P4-2.6 均已报告级验收通过。生产管理员绑定与部署验收未做。

**待确认**：是否只有你一个管理员、是否需要第二个管理员账号；TOTP 已在本机实现，生产绑定安排在开放 play 前。

**推荐**：初期单管理员 + 强密码；TOTP 已在本机实现，开放 play 前完成生产绑定；结算使用预览 + previewHash + 快照 + 二次确认。

### D8. 视觉方向

- 平台主色/气质：深墨黑 + 铜金（悬疑、老派俱乐部）vs 深蓝黑 + 电光青（海洋、科技）。
- 是否需要 Logo/品牌字？
- 密令与群岛是否使用各自的主题色，而平台保持中性？

**推荐（未确认，可先按此推进）**：平台用深墨黑 + 暖铜金；密令用暗红/琥珀点缀；群岛用青蓝/海绿点缀。先做设计 token，不急于做 Logo。

### D9. 数据与合规

- 对局日志、聊天记录保留多久？
- 是否提供账号删除/数据导出？
- 是否需要隐私政策与服务条款（即使个人运营也建议有）？

**推荐（未确认）**：对局与审计日志保留 180 天；聊天保留 30 天；提供“联系管理员删除账号”；上线前放最小隐私说明。

### D10. 商业化

**已确认**：第一阶段完全免费，无广告，无支付。

### D11. 认证方案

**已确认方向**：采用 Better Auth 1.7.27，先用 Spike 实际验证 Next 16 / React 19 / Prisma 7 / SQLite / anonymous / 邀请码扩展，再正式接入。若 Spike 出现无法绕过的阻断，按 `ARCHITECTURE.md §7.9` 回退自建薄层，并先报告。

### D12. 第一阶段游戏范围

**已确认**：只做平台、房间、基础引擎、一个快速示例游戏、一个长期示例游戏。**禁止提前实现密令和群岛的完整玩法**；规则文档确认后才进入 P5/P6。

### D13. 长期游戏暂停与结算状态

**已确认（2026-11-23）**：

- `OPEN` 和 `LOCKED` 可以暂停。
- `SETTLING` 不允许暂停，但必须能够安全恢复或重试。
- `SETTLED` 不允许暂停。
- `PAUSED` 保存 `pausedFrom`，恢复时返回原状态。
- 暂停期间拒绝提交、锁定、预览、结算；只读。

### D14. 长期游戏时间推进

**已确认**：只由管理员手动锁定、预览、结算；不按现实时间自动结算。`deadlineAt` 只做 UI 提示。

---

## 9. P0 执行记录

> 2026-11-23 开始执行。详细命令、环境与结果见 `docs/verification/p0.md`。
> 约束：固定依赖版本、保留三份规划文档、不提前实现完整游戏、不使用 npm `latest` 安装未确认依赖。
> Windows 下使用 `npm.cmd` / `npx.cmd` 规避 PowerShell 执行策略。

### 9.1 版本锁定

| 依赖 | 版本 |
| --- | --- |
| Next.js | 16.4.6 |
| React / React DOM | 19.3.1 |
| TypeScript | 5.9.3（P0 验证后决定是否升级 7） |
| Tailwind CSS | 4.3.5 |
| Prisma / @prisma/client | 7.10.1 |
| @prisma/adapter-better-sqlite3 | 7.10.1 |
| Zod | 4.6.7 |
| Vitest / coverage | 5.1.1 |
| Better Auth | 1.7.27（P1 接入，P0 不安装） |

### 9.2 执行步骤

1. `git init`，建立忽略规则，确保 `.env`、`data/`、`backups/`、生成的 Prisma Client 不进入版本库。
2. 用 `create-next-app@16.4.6` 在临时子目录生成脚手架，再合并到根目录，保留三份规划文档。
3. 固定 `package.json` 版本，安装 Prisma、adapter、Zod、Vitest 等依赖。
4. 配置 Prisma 7（config 文件、generator output、SQLite adapter）。
5. 建立最小 `SystemCheck` 模型，验证迁移与 SQLite `Json` 字段。
6. 配置 Vitest、路径别名、测试脚本。
7. 建立目录骨架、深色主题、根布局、404/错误页。
8. 实现 `/api/health` 与开发用 SSE 路由。
9. 配置 ESLint 模块边界规则。
10. 运行 `lint`、`typecheck`、`test`、`build`，并实际启动验证 SSE。

### 9.3 结果

P0 已通过（2026-11-23）。实际结果：

| 检查 | 结果 |
| --- | --- |
| Next 16.4.6 + Node 26.7.0 开发/构建/启动 | 通过 |
| Prisma 7.10.1 + SQLite adapter 生成/迁移/CRUD | 通过 |
| SQLite `Json` 字段（JSONB）读写 | 通过 |
| Vitest 5.1.1 | 3 文件 / 8 测试通过 |
| SSE 开发路由流式输出 | 通过（5 个事件，约 1 秒间隔） |
| ESLint 目录边界 | 通过 |
| Git 初始化与忽略规则 | 通过 |
| 进程重启后数据持久化 | 通过（两个独立进程读写） |
| `/api/health` | 200，`db.ok=true` |

主要调整：

- Prisma 7.10 使用 `prisma7.config.ts`，不是 `prisma.config.ts`；CLI 需显式 `import "dotenv/config"`，`migrate dev` 不再自动 generate。
- Next 16 的 `cacheComponents` 与 Route Handler 的 `runtime`/`dynamic` 冲突；已关闭 Cache Components，保证 SSE/健康检查显式动态。
- `output: "standalone"` 与 `next start` 冲突；P0 使用 `next start`，P4 Docker 阶段再启用 standalone。
- Tailwind 使用 Next 16.4 模板的 `@tailwindcss/turbopack` loader（不是 PostCSS），只保留一种集成方式。
- npm 11 的 install-scripts 策略需要批准原生依赖；已写入 `package.json` 的 `allowScripts`。
- `npm audit` 报 Prisma CLI 依赖 `effect` 的 ReDoS（3 high），仅构建/CLI 面，不执行 `audit fix --force`（会降级 Prisma 6），跟踪上游修复。
- 集成测试共享 SQLite 时串行执行；P2/P3 改为独立临时库。

详细命令与输出见 `docs/verification/p0.md`。

---

## 10. 变更控制

- 本计划中的范围、阶段、验收标准变更，由项目负责人确认后更新本文档。
- 架构级决策（实时方案、数据库、认证模型、模块边界）变更必须新增 ADR（`docs/decisions/`），不能只改代码。
- 游戏规则变更必须同步更新 `docs/rules/*.md` 与对应测试。
- 每阶段结束做一次回顾：实际耗时、返工点、遗留风险，更新下一阶段计划。

---

## 附：文档索引

| 文档 | 内容 |
| --- | --- |
| `PROJECT_PLAN.md` | 范围、阶段、验收、决策清单 |
| `ARCHITECTURE.md` | 系统架构、目录、数据模型、接口、安全与运维 |
| `AGENTS.md` | 所有开发必须遵守的规范与完成定义 |
| `docs/rules/cipher.md` | 密令规则（待创建，需确认） |
| `docs/rules/archipelago.md` | 群岛规则（待创建，需确认） |
| `docs/verification/p0.md` | P0 技术验证记录 |
| `docs/verification/p1-better-auth-spike.md` | P1 Better Auth Spike 报告 |
| `docs/verification/p1-acceptance.md` | P1 正式认证验收报告 |
| `docs/verification/p1-rooms-acceptance.md` | P1 房间子阶段验收报告 |
| `docs/verification/p1-ui-acceptance.md` | P1 UI 人工验收记录 |
| `docs/decisions/p2-room-game-lifecycle.md` | P2-A 房间→游戏生命周期提案 |
| `docs/verification/p2a-acceptance.md` | P2-A 引擎验收报告 |
| `docs/verification/p2b-acceptance.md` | P2-B 示例游戏验收报告 |
| `docs/rules/demo-quick.md` | `demo-quick` 暗牌竞速规则 |
| `docs/decisions/p3-persistent-game-design.md` | P3 长期游戏架构设计提案 |
| `docs/decisions/p3-1-implementation-plan.md` | P3-1 Schema 与契约实施计划 |
| `docs/verification/p3-1-acceptance.md` | P3-1 实施验收报告 |
| `docs/decisions/p3-2-service-design.md` | P3-2 长期游戏服务层设计 |
| `docs/decisions/p3-2-implementation-plan.md` | P3-2 实施计划 |
| `docs/verification/p3-2-1-acceptance.md` | P3-2-1 创建与管理员 API 验收报告 |
| `docs/verification/p3-2-2-acceptance.md` | P3-2-2 GameDay 服务验收报告 |
| `docs/verification/p3-2-3-acceptance.md` | P3-2-3 Submission 服务验收报告 |
| `docs/verification/p3-2-4-acceptance.md` | P3-2-4 视图/历史/SSE 验收报告 |
| `docs/verification/p3-2-acceptance.md` | P3-2 端到端安全验收报告 |
| `docs/verification/p1-auth-audit.md` | P1-AUTH 注册端点绕过专项审计 |
| `docs/decisions/p3-3-settlement-design.md` | P3-3 结算架构设计 |
| `docs/decisions/p3-3-implementation-plan.md` | P3-3 实施计划 |
| `docs/verification/p3-3-1-acceptance.md` | P3-3-1 LOCK/PREVIEW 验收报告 |
| `docs/verification/p3-3-2-acceptance.md` | P3-3-2 SETTLE 验收报告 |
| `docs/verification/p3-3-3-acceptance.md` | P3-3-3 RECOVERY/ROLLBACK 验收报告 |
| `docs/verification/p3-3-4-acceptance.md` | P3-3-4 最终端到端验收报告 |
| `docs/decisions/p4-risk-register.md` | P4 风险清单与实施顺序 |
| `docs/decisions/p4-4-vps-deployment-plan.md` | P4-4 VPS 部署准备与实施计划 |
| `docs/decisions/p4-hub-routing.md` | P4-HUB Phase 0：个人站与游局双入口路由设计 |
| `docs/verification/p4-hub-phase-1-acceptance.md` | P4-HUB Phase 1：Host 路由与个人站骨架验收报告 |
| `docs/verification/p4-hub-phase-2-acceptance.md` | P4-HUB Phase 2：内容结构与响应式验收报告 |
| `docs/decisions/p4-hub-visual-language.md` | P4-HUB 视觉语言与文案规范 |
| `docs/verification/p4-hub-visual-language-implementation.md` | P4-HUB 视觉语言集中实现验收报告 |
| `docs/decisions/p4-hub-content-plan.md` | P4-HUB Phase 3 内容填充计划 |
| `docs/verification/p4-hub-phase-3-1-screenshot-audit.md` | P4-HUB Phase 3.1 YouJu 截图公开安全审计 |
| `docs/verification/p4-hub-phase-3-1-content-audit.md` | P4-HUB Phase 3.1 全站内容完整性验收 |
| `docs/verification/p4-hub-phase-3-1-content-fixes.md` | P4-HUB Phase 3.1 Open Graph 与 Home 音乐描述修正验收 |
| `docs/decisions/p4-hub-phase-3-2-release-readiness.md` | P4-HUB Phase 3.2 轨道 A 发布决策与验收清单 |
| `docs/verification/p4-hub-track-a-deployment-acceptance.md` | P4-HUB 轨道 A 首次部署与线上验收 |
| `docs/verification/p4-hub-operations-baseline.md` | P4-HUB 线上维护基线（现状、人工检查、限制） |
| `docs/decisions/p4-2-p4-3-scope.md` | P4-2 / P4-3 范围决策与实施状态（P4-2.3 已实施，其余未实施） |
| `docs/verification/p4-2-1-auth-inventory.md` | P4-2.1 认证与权限现状盘点 |
| `docs/verification/p4-2-2-permission-matrix.md` | P4-2.2 资源归属与权限测试矩阵 |
| `docs/verification/p4-2-2-1-sse-revocation.md` | P4-2.2.1 SSE 权限撤销修复与验收 |
| `docs/decisions/p4-2-3-totp-design.md` | P4-2.3 管理员 TOTP 设计与实现记录 |
| `docs/verification/p4-2-3-admin-totp.md` | P4-2.3 管理员 TOTP 实现与验收 |
| `docs/verification/p4-2-4-1-admin-rate-limit-config-inventory.md` | P4-2.4.1 管理端点限流与配置口径盘点 |
| `docs/verification/p4-2-4-2-admin-rate-limit-config.md` | P4-2.4.2 管理端点限流与配置清理实施 |
| `docs/verification/p4-2-5-security-closeout.md` | P4-2.5 安全收尾盘点 |
| `docs/verification/p4-2-6-security-hardening.md` | P4-2.6 安全小范围加固 |
| `docs/verification/p4-2-final-acceptance.md` | P4-2 最终回归与冻结验收 |
| `docs/verification/p4-3-1-observability-inventory.md` | P4-3.1 可观测性只读盘点 |
| `docs/verification/p4-1-real-age-execution-checklist.md` | P4-1 真实 age 执行清单（准备阶段） |
| `docs/verification/p4-1-real-age-local-acceptance.md` | P4-1 本机真实 age 验收报告（31/31） |
| `docs/verification/p4-1-real-age-local-evidence.json` | P4-1 本机真实 age 验收证据 |
| `docs/decisions/p4-1-production-key-management.md` | P4-1 生产 age 密钥管理与恢复决策（方案 B） |
| `docs/decisions/p4-1-production-infrastructure-selection.md` | P4-1 对象存储、告警与镜像来源选型（未来参考） |
| `docs/decisions/p4-lightweight-production-standard.md` | P4 个人项目轻量生产标准（当前验收口径） |
| `docs/verification/p4-1-image-provenance-verification.md` | P4-1 基础镜像 digest 上游核验 |
| `docs/verification/p4-1-multi-recipient-check.md` | P4-1 多 recipient / 轮换本机检查（7/7） |
| `docs/verification/wsl2-docker-local-build-environment.md` | 本机 WSL2 + Docker Engine 构建环境记录 |
| `docs/verification/p4-4-1-acceptance.md` | P4-4-1 部署文件与 standalone 验收报告 |
| `docs/verification/p4-1-acceptance.md` | P4-1 数据安全基线验收报告 |
| `docs/ops.md` | 部署、备份、恢复手册（P4 完善） |
| `docs/decisions/` | 架构决策记录（ADR） |
