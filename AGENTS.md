# AGENTS.md — 游局开发规范

> 本文件对**所有**参与本项目的人与 AI 生效。开始任何任务前必须先读本文件，以及任务相关的 `PROJECT_PLAN.md`、`ARCHITECTURE.md` 和 `docs/rules/*.md`。
> 规范冲突时优先级：**安全与数据完整性 > 本文件 > ARCHITECTURE > 其他文档**。发现冲突先报告，不自行取舍。

---

## 0. 项目速览

- **项目**：游局（YouJu），个人运营的网页多人游戏平台。
- **第一阶段目标**：游戏平台、房间系统、基础游戏引擎、一个快速示例游戏、一个长期示例游戏；密令/群岛规则确认后再实现完整玩法。
- **后续游戏**：密令（`cipher`，4～8 人快速社交推理）、群岛（`archipelago`，4～20 人，管理员手动结算）。
- **技术栈**：Next.js 16（App Router）+ React 19 + TypeScript + Tailwind CSS 4 + Prisma 7 + SQLite + Zod 4 + Vitest 5 + Better Auth 1.7.27。
- **运行形态**：单台服务器、单个 Node 进程、SQLite 文件、SSE 长连接。**不是 Serverless。**
- **核心约束**：服务器权威；玩家只拿到自己的投影视图；平台与游戏模块严格分离；数据库是唯一真相；长期游戏只由管理员手动推进。

### 文档索引

| 文档 | 何时读 |
| --- | --- |
| `PROJECT_PLAN.md` | 了解范围、阶段、验收、待确认决策 |
| `ARCHITECTURE.md` | 改架构、数据模型、接口、部署前必读 |
| `AGENTS.md` | 每次任务开始 |
| `docs/rules/<game>.md` | 实现/修改对应游戏前 |
| `docs/decisions/*.md` | 涉及架构选择时 |
| `docs/verification/p0.md` | P0 技术验证记录 |
| `docs/verification/p1-better-auth-spike.md` | P1 Better Auth Spike 报告 |
| `docs/verification/p1-acceptance.md` | P1 正式认证验收报告 |
| `docs/verification/p1-rooms-acceptance.md` | P1 房间子阶段验收报告 |
| `docs/verification/p1-ui-acceptance.md` | P1 UI 人工验收记录 |
| `docs/ops.md` | 部署、备份、恢复 |

---

## 1. 工作方式

1. **先理解再动手**。读相关代码与文档，确认现有模式，不凭印象改。
2. **区分讨论与执行**。分析/评审/诊断时不自动改代码；明确要求实现时才动手。
3. **重大决策先提案**。数据模型、认证、实时方案、部署形态、游戏规则、平台契约的变更，必须先给方案与理由，等负责人确认。
4. **规则歧义不猜**。密令/群岛的具体规则没写清楚时，停下来提问；不要用“合理默认”实现规则。
5. **不擅自扩大范围**。修 bug 不顺手重构无关模块；加功能不做未要求的“顺便优化”。
6. **小步交付**。每次改动可独立验证、可回滚；避免一次改十几个文件却说不清边界。
7. **发现更好的方案要直说**。给出理由、代价和推荐，不盲从，也不擅自替换已确认的设计。

---

## 2. 命令与环境

### 2.1 Windows / PowerShell

本机执行策略禁止 `npm.ps1`。**始终使用 `npm.cmd` / `npx.cmd`**：

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run verify
npx.cmd prisma migrate dev
```

### 2.2 标准脚本（P0 建立）

| 命令 | 作用 |
| --- | --- |
| `npm.cmd run dev` | 本地开发 |
| `npm.cmd run build` | 生产构建 |
| `npm.cmd start` | 运行生产构建 |
| `npm.cmd run lint` | ESLint |
| `npm.cmd run typecheck` | `tsc --noEmit` |
| `npm.cmd run test` | Vitest（单次） |
| `npm.cmd run test:watch` | Vitest watch |
| `npm.cmd run test:coverage` | 覆盖率 |
| `npm.cmd run verify` | lint + typecheck + test + build，**交付前必须通过** |
| `npm.cmd run db:migrate` | `prisma migrate dev`（仅开发） |
| `npm.cmd run db:deploy` | `prisma migrate deploy`（部署） |
| `npm.cmd run db:generate` | `prisma generate` |
| `npm.cmd run db:verify` | 验证 SQLite JSON 读写 |
| `npm.cmd run db:studio` | Prisma Studio（仅本地） |
| `npm.cmd run admin:create` | 创建/提升管理员（P1 实现） |
| `npm.cmd run admin:revoke-sessions` | 撤销全部 Session（应急/Secret 轮换） |

### 2.3 禁止的命令

- 生产环境执行 `prisma migrate reset`、`prisma db push`、删除 `data/`。
- 对生产数据库直接跑 `prisma studio` 并修改数据。
- 未经确认执行 `npm install <新依赖>`（见 §9）。
- 在工作区外创建/修改文件。

---

## 3. 架构红线（不可协商）

### 3.1 服务器权威

- 客户端提交的是**意图**：`{ actionId, type, payload }`。
- 所有合法性判断、状态变更、随机、计时、胜负、结算都在服务端。
- 客户端传来的 `userId`、`seat`、`role`、`gameId`、`gameType`、`revision` 一律不可信；只从会话和数据库读取。
- 客户端显示的 `availableActions` 只是提示，不能作为授权依据。

### 3.2 信息隐藏

- 完整游戏状态**永远不**发给客户端，包括：API 响应、SSE、RSC props、HTML、日志、错误详情、Source Map（生产关闭）。
- 每个玩家只能通过 `project(state, viewer)` 获取自己的视图。
- 对局页的 Server Component 只传 `gameId`/`gameType`，不加载原始 `Game.state`。
- 新增任何视图字段，必须补投影泄漏测试。
- 管理员后台默认也不展示玩家秘密；排障走受控脚本 + 审计。

### 3.3 依赖方向

```
app/ → platform/ → games/contract + games/registry
games/* → games/contract + games/shared（不得反向依赖 platform/app/next/prisma/react）
```

- `src/games/**/rules/**`、`definition.ts`、`projection.ts` 不得 import `next/*`、`react`、`@prisma/*`、`@/platform/*`、`@/app/*`。
- `src/platform/**` 不得 import 具体游戏实现，只能通过 registry/contract。
- Route Handler 只做解析、鉴权、调用 service、映射响应；不写规则。
- 数据库访问只在 `platform/**`。

ESLint 已配置边界规则。若规则误报，先讨论修改规则，不要用 `eslint-disable` 绕过。

### 3.4 单实例假设

- SSE Hub、限流器、截止调度器是进程内状态。**不要**写“看起来支持多实例”的代码（如依赖内存广播却假设跨进程）。
- 需要横向扩容时，先做 ADR，替换实现，再改部署。
- 不引入 Redis/消息队列/微服务，除非负责人明确批准。

### 3.5 数据库是唯一真相

- 玩家提交、游戏状态、结算状态、暂停状态必须写库后才算成功；禁止“先返回成功、稍后异步写库”。
- 进程内存只能做缓存/通知；重启后必须能从数据库完整恢复。
- 启动时必须扫描并恢复中断的长期结算（`SETTLING` → `LOCKED` + 审计），不自动应用未完成结算。
- SSE 只是通知通道；断线后的视图必须从数据库重新投影。

### 3.6 长期游戏推进

- 只由管理员手动锁定、预览、结算；**不按现实时间自动结算**。
- 状态机：`OPEN → LOCKED → SETTLING → SETTLED`，支持从 `OPEN`/`LOCKED` 进入 `PAUSED` 并恢复到 `pausedFrom`。
- 结算必须：事务保护、`previewHash` 确认、幂等 `settleAttemptId`、失败回滚到 `LOCKED`、写审计。
- 暂停/恢复、锁定、结算、失败、回滚都必须写 `AdminAuditLog`。

### 3.7 状态与持久化

- 游戏状态必须是 JSON 可序列化：只允许 string / number / boolean / null / array / plain object。
- 禁止 Date、Map、Set、BigInt、类实例、函数、`undefined` 进入 state/view。
- 游戏内禁止 `Math.random()`、`Date.now()`、`new Date()`；使用注入的 seed/now。
- 状态结构变更必须提升 `stateVersion` 并提供 `migrateState` + 迁移测试。
- 不做未经确认的数据库结构变更。

### 3.8 房间（Lobby）规则

- 第一版房间状态只有 `LOBBY` → `CLOSED`；不提前增加 `IN_GAME/FINISHED`。
- 房间码随机生成（Crockford Base32，8 位），不得使用数据库自增 ID；唯一约束 + 冲突重试。
- 房主判断只读数据库 `Room.hostId`，绝不信任客户端。
- 房主离开：按 `joinedAt ASC, id ASC` 转移给最早加入且仍有效的成员；无人则关闭房间。
- 加入：事务内选最小空座位 + 唯一约束；满员/关闭/重复加入必须明确处理。
- 关闭：仅房主；关闭后拒绝加入、聊天、管理写操作；允许成员只读历史。
- 聊天：纯文本、≤500 字、限频、成员可读、非成员 403、关闭后拒绝；管理员删除写审计。
- SSE 只发房间信号，不发送消息正文/隐藏数据；频道为 `room:<code>`，禁止跨房间广播。
- 所有房间状态变更必须在事务提交后发布 SSE。

---

## 4. 编码规范

### 4.1 TypeScript

- `strict: true`；禁止 `any`。不确定时用 `unknown` + Zod 收窄。
- 禁止 `@ts-ignore`；确需时用 `@ts-expect-error` 并写明原因，且需评审。
- 公共函数/导出类型写显式返回类型（至少模块边界）。
- 使用 `type` 导入：`import type { ... }`。
- 不写“为了类型好看”的复杂泛型；以可读为先。
- 枚举值/常量用 `as const` 或 Prisma enum，不散落字符串字面量。
- 不在组件里写业务规则；规则只在 `games/*/rules`。

### 4.2 命名与文件

| 对象 | 规范 | 示例 |
| --- | --- | --- |
| 文件/目录 | kebab-case | `create-game.ts`、`rate-limit/` |
| React 组件 | PascalCase | `GameShell.tsx` |
| 类型/接口 | PascalCase | `GameDefinition` |
| 函数/变量 | camelCase | `requireUser` |
| 常量 | UPPER_SNAKE_CASE | `MAX_PAYLOAD_BYTES` |
| 数据库模型 | PascalCase 单数 | `GameAction` |
| 游戏 ID | 小写稳定标识 | `cipher`、`archipelago` |
| 错误码 | UPPER_SNAKE_CASE | `INVALID_ACTION` |

- 游戏 ID 一旦上线不得更改（数据库、规则文档、URL 都依赖）。
- 中文用于展示文案与文档；代码标识、文件名、数据库字段用英文。
- 注释解释“为什么”，不复述“是什么”；不写与代码重复的废话注释。

### 4.3 模块与文件规模

- 一个文件只承担一个清晰职责。
- 组件/服务超过约 300 行，考虑拆分；规则文件按阶段/职责拆分。
- 不建立 `utils.ts` 垃圾桶；工具按领域放置。
- 不提前抽象“未来可能用”的接口；但平台/游戏契约例外（已确认的扩展点）。

### 4.4 错误处理

- 业务错误用 `AppError` / `GameRuleError`，带稳定 code；不要抛字符串。
- 不吞异常；不把内部错误原样返回客户端。
- 预期内的玩家错误（非法动作、房间满）用返回值/4xx，不用 500。
- 未预期错误记录 requestId + 堆栈到服务端日志，客户端只看到通用信息。
- 每个 catch 必须解释为什么可以继续，或向上抛出。

### 4.5 时间与随机

- 服务器内部统一 UTC；数据库存 UTC。
- 展示使用 `Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai" })`。
- 截止时间用绝对时间（epoch ms / DateTime），不用“剩余秒数”落库。
- 游戏随机只用 `games/shared/rng.ts`；每次抽取推进状态内 counter。
- 平台级随机（token、房间码、seed）用 `crypto.randomUUID()` / `crypto.getRandomValues()`，禁止 `Math.random()`。

### 4.6 日志

- 使用 `lib/logger.ts`，输出结构化 JSON。
- 必带：timestamp、level、requestId、route、code、durationMs。
- 禁止记录：密码、密码哈希、session token、Cookie、完整 state、动作 payload、聊天正文、邮箱明文。
- 用户标识用内部 ID 或哈希；不记录 IP 原文。
- 生产日志级别默认 `info`；调试信息用 `debug`，不长期开启。

---

## 5. 游戏模块规范

### 5.1 必须遵守

- 每个游戏实现 `GameDefinition`，通过 `defineGame` 导出 `AnyGameDefinition`。
- `meta.modes` 与 `act`/`settle` 必须一致：quick → `act`；persistent → `settle`。
- `act`/`settle` 是纯函数：无 IO、无网络、无数据库、无时间/随机副作用。
- 非法操作返回 `{ ok: false, error }`，不抛异常。
- `project` 必须覆盖每个 viewer，且只返回该 viewer 可见的信息。
- 状态、视图、事件都必须 JSON 可序列化；通过 `assertJsonSerializable`（开发/测试）。
- 新增/修改规则必须同步更新 `docs/rules/<game>.md`。
- 每个游戏必须有：
  - 规则单测（分支覆盖 ≥ 90%）
  - 投影泄漏测试（每个 viewer）
  - 固定 seed 完整局模拟（快速：至少 100 局；长期：至少 10 天）
  - 状态迁移测试（若 `stateVersion` > 1）
- 新增游戏只加目录 + 两处注册，不改引擎。若必须改引擎，先说明抽象缺口。

### 5.2 视图要求

- 视图继承 `BaseGameView` 的通用字段（由平台合并 `revision`、连接状态）。
- 不返回其他玩家的私有字段（身份、手牌、夜间行动、未公开投票、长期游戏提交）。
- 公共日志只放已公开信息；不得把“谁做了什么”在未公开阶段写进日志。
- `availableActions` 仅是 UI 提示。
- 视图大小控制：单次响应 < 256 KB；超出考虑分页/裁剪日志。

### 5.3 长期游戏

- 提交只存不结算；结算只由管理员触发。
- 状态机必须严格按 `OPEN → LOCKED → SETTLING → SETTLED`，暂停只允许从 `OPEN`/`LOCKED` 进入并记录 `pausedFrom`。
- 结算必须确定性：同一 `settlementSeed` + 同一组提交 → 同一结果。
- 提交按 `userId`/`seat` 稳定排序后再传入 `settle`，不依赖对象键顺序。
- 结算逻辑不得读取当前时间以外的环境状态。
- 预览与正式结算必须调用同一函数、同一 seed；不允许两套逻辑。
- 结算分三阶段：`beginSettle`（短事务提交 SETTLING）→ `compute`（事务外纯计算）→ `applySettle`（单事务应用）；失败必须 `failSettle` 回 `LOCKED`。
- 启动时必须把遗留的 `SETTLING` 恢复为 `LOCKED` 并写审计；不自动应用。
- 回滚只能通过快照恢复 + 审计，不物理删除历史；下一天受影响提交软作废（`invalidatedAt`）。
- 暂停/恢复、锁定、结算、失败、回滚都必须写 `AdminAuditLog`。

### 5.4 测试数据

- 禁止把真实玩家数据复制进测试/快照。
- 测试昵称、聊天、邮箱使用明显的假数据。
- 测试中的秘密状态要覆盖“最坏情况”（所有秘密都在 state 里），再断言投影不含它们。

---

## 6. 数据库规范

### 6.1 迁移

- 开发：`prisma migrate dev --name <描述>`；描述用英文短横线，如 `add-game-snapshots`。
- 生产：只执行 `prisma migrate deploy`，**不**执行 `migrate dev/reset/db push`。
- 已提交的迁移文件不得修改；修正用新迁移。
- 迁移前必须备份（生产）。
- 迁移必须可前滚；不写破坏性删除列/表的迁移，除非有明确数据迁移方案并获确认。
- 新增字段优先可空或带默认值，避免锁表/失败。

### 6.2 查询

- 使用 Prisma Client；禁止拼接 SQL 字符串。
- Prisma 7 专用约束：Client 从 `src/generated/prisma` 导入，使用 `@prisma/adapter-better-sqlite3`；不从 `@prisma/client` 默认导入；生成产物不提交，构建/运行前显式 `prisma generate`。
- 需要原生 SQL 时（如 `PRAGMA`、备份），必须参数化、限定在 `platform/db`，并注释原因。
- 列表查询必须分页；禁止无上限 `findMany()` 返回给客户端。
- 不在循环里发 N+1 查询；用 `include/select` 明确字段。
- 不为“以后可能查”加索引；按真实查询路径加，并在迁移中说明。

### 6.3 事务与并发

- 动作/结算必须放在事务中；事务尽量短。
- 事务内禁止网络、文件 IO、SSE 发布、长时间计算。
- 结算分两段事务：`beginSettle` 只改状态为 SETTLING 并提交；`applySettle` 在一个事务内完成快照、状态更新、SETTLED、下一天、审计。
- 并发更新用 `revision` 条件更新 + 唯一约束兜底；冲突重试一次，仍失败返回 409。
- 不在事务内调用限流器（事务前做）。
- 发布实时通知必须在事务提交后。
- 玩家提交必须同步写库成功后才返回 200；禁止先发 SSE 再落库。

### 6.4 数据完整性

- 外键必须显式；删除策略明确（用户不物理删除；对局子表可 Cascade）。
- 金额/资源等关键数值用整数；避免浮点累计误差（如确需浮点，规则文档说明精度）。
- 密码/Token 只存哈希；不存明文。
- 审计日志只追加，不更新/删除。
- 快照保留策略要明确（最近 N 个/最近 30 天），清理脚本需可审计。

---

## 7. 安全规范

### 7.1 认证与授权

- 认证使用 **Better Auth 1.7.27**：邮箱密码、anonymous 游客、session cookie 都由它管理。不得同时维护自建 session；回退方案见 ARCHITECTURE §7.9，且必须先写 ADR。
- **初期不开放公开注册**：注册必须使用有效邀请码；管理员可生成/撤销邀请码并设置使用次数。
- **role/status 非空**：默认 `PLAYER` / `ACTIVE`；客户端注册/update-user 不得指定；只能通过管理员 API 或 CLI 修改。
- 快速游戏允许游客；长期游戏、管理接口要求注册账号（`isAnonymous=false`）。
- 每个受保护 API 必须调用 `requireUser()`/`requireRegistered()`/`requireAdmin()`，不能只靠页面跳转。
- `getSession()` 后必须检查 `User.status === ACTIVE`；封禁用户立即删除其 session。
- 游客/注册/邀请码通过平台包装端点调用 Better Auth API；不得绕过限流与审计。
- 邀请码次数在事务内条件占用；注册失败必须回滚，不消耗次数。
- 游客升级注册时，`onLinkAccount` 必须在事务内迁移 `GamePlayer`/`GameAction`/`Submission` 等外键；失败必须抛错以保留匿名用户，不能静默丢数据。
- 不启用 Better Auth 的 impersonation（管理员模拟用户）。
- 资源级权限在每个 service 内校验：成员、房主、对局玩家、长期游戏参与者。
- 不用客户端传入的角色/座位做判断。
- 管理员接口必须写审计，包含 actor、action、target、时间、结果；邀请码生成/撤销、暂停/恢复/锁定/结算/失败/回滚/封禁全部包含。
- 管理员即使不参与对局，也不通过玩家接口获得额外秘密视图；排障只能走受控脚本 + 审计。管理员作为玩家参与时，必须使用玩家投影。

### 7.2 输入与输出

- 所有外部输入（body/query/params/headers 中使用的字段）用 Zod 解析；解析失败 400。
- 限制请求体大小（全局 64 KB；结算/大 payload 单独限制）。
- 字符串限制长度；昵称 2～16 字符；聊天 ≤ 500 字符；禁止控制字符。
- 房间聊天只允许纯文本；每用户每 10 秒最多 5 条；管理员删除写审计。
- 不提供公共聊天室、私信、好友、图片/文件上传。
- 输出统一走 `apiOk/apiError`；不返回堆栈、SQL、文件路径。
- 不使用 `dangerouslySetInnerHTML`；用户内容按纯文本渲染。
- URL 参数用于查询时验证格式（cuid/房间码/数字范围）。

### 7.3 Web 安全

- Cookie 由 Better Auth 管理；必须验证并记录 HttpOnly、SameSite=Lax、生产 Secure、Path=/。
- 非 GET 请求校验 Origin 与 `APP_URL` 同源；要求 JSON content-type。
- 安全响应头：nosniff、Referrer-Policy、X-Frame-Options DENY、Permissions-Policy。
- CSP 按 P4 方案实施；在此之前不引入内联脚本/第三方脚本。
- 链接使用 `rel="noopener noreferrer"`（外链）。
- 生产关闭 React 开发工具与详细错误。

### 7.4 密钥与敏感数据

- `.env`、数据库文件、备份、生成的 Prisma Client 不提交（见 `.gitignore`）。
- 不在代码、注释、测试、日志、截图、Issue 中出现真实 token/密码。
- 发现泄露迹象立即停止、报告、轮换（若已上线）。
- 依赖新增必须检查来源、维护状态、许可；运行 `npm audit`。

### 7.5 滥用防护

- 新接口必须考虑限流维度（IP/用户/资源）与阈值，复用 `platform/rate-limit`。
- 房间码加入、登录、注册、游客创建、动作提交必须有上限。
- 注册/邀请码校验、房间聊天必须有独立限流；邀请码错误尝试不可无限重试。
- SSE 每用户每局最多 2 连接；全局上限可配置。
- 不实现“无限重试”的客户端逻辑；失败要有退避与用户提示。

---

## 8. API 与前端规范

### 8.1 API

- 统一响应：`{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`。
- 统一错误码（见 ARCHITECTURE §9.3）；不临时发明同义码。
- 所有 API 响应 `Cache-Control: no-store`；对局视图禁止缓存。
- Route Handler 不承担业务逻辑；调用 `platform/*` service。
- 动态路由参数在 Next 16 是 Promise，必须 `await params`。
- SSE 路由必须 `runtime = "nodejs"`、`dynamic = "force-dynamic"`，设置 `X-Accel-Buffering: no`。
- SSE 只发版本/信号，不发状态与秘密。

### 8.2 前端

- 默认 Server Component；需要状态/事件/浏览器 API 时才 `"use client"`。
- 对局页 Server Component 只做鉴权与 ID 解析；视图由客户端 API 拉取。
- 不在客户端实现规则判断；只根据服务端 `availableActions` 渲染按钮，点击后仍以服务端结果为准。
- 不使用全局状态库；页面级 hooks 足够。
- 所有请求经过统一 `apiFetch`；401 跳登录；429 显示等待时间。
- 加载、空状态、错误、离线、重连都要有 UI，不允许白屏。
- 不做乐观状态变更；只做按钮 pending/disabled。
- 组件必须可键盘操作；触控目标 ≥ 44px。
- 颜色不能是唯一信息载体；深色对比度 ≥ 4.5:1。
- 使用设计 token（`@theme`），禁止散落十六进制颜色和魔法间距。
- 移动端 375px 宽度必须可完整操作；对局操作区考虑 safe-area。
- 动画尊重 `prefers-reduced-motion`。

### 8.3 文案

- 面向玩家的文案用中文，简洁、明确、不责备。
- 错误提示说明“发生了什么 + 可以怎么做”，不暴露内部细节。
- 规则术语与 `docs/rules/*.md` 保持一致，不临时造词。

---

## 9. 依赖管理

- 新增运行时依赖前必须：说明用途、替代方案、体积/维护风险，并获负责人确认。
- 认证依赖固定 `better-auth@1.7.27`；升级前必须跑通游客/注册/SSE/封禁/游客升级测试。
- 优先使用已有依赖与标准库；不为一个小功能引入大包。
- 固定版本（精确或 `~`），提交 `package-lock.json`。
- 禁止 `npm install <pkg>@latest`，尤其 Prisma（latest 指向 8 RC）。
- 升级主版本（Next/React/Prisma/Tailwind/Vitest）必须单独立项，先读升级指南，跑完整验证。
- 不引入 UI 组件库整套；确需时先讨论（第一阶段以 Tailwind + 自建组件为主）。
- 定期 `npm audit`；高危漏洞优先修复，无法修复时记录风险与缓解。

---

## 10. Git 与提交

- 分支：`main` 保持可运行；功能分支 `feat/<short>`，修复 `fix/<short>`。
- 提交信息使用 Conventional Commits：
  - `feat(cipher): add night phase action validation`
  - `fix(engine): keep action idempotency on retry`
  - `docs(plan): record deployment decision`
  - `test(archipelago): cover settlement determinism`
  - `chore(deps): pin prisma 7.10.1`
- 一个提交只做一件事；不混入格式化大范围改动。
- 提交前必须跑 `npm run verify`（或至少 lint + typecheck + 相关测试）。
- 不提交：`.env`、`data/*.db`、备份、`src/generated/`、日志、临时文件、真实用户数据。
- 不 force push 共享分支；不重写已推送历史，除非负责人明确要求。
- 不自动 push；推送/发布需明确授权。

---

## 11. 文档维护

- 改架构/数据模型/接口：更新 `ARCHITECTURE.md`；重大决策加 ADR。
- 改范围/阶段/验收：更新 `PROJECT_PLAN.md`。
- 改规则：更新 `docs/rules/<game>.md` 与测试。
- 改部署/备份/恢复：更新 `docs/ops.md`。
- 文档中的命令、路径、版本必须可执行/可核实；不写“理论上”。
- 不把临时调试笔记留在正式文档；需要时放 `docs/notes/` 并标注日期。

---

## 12. 评审与协作

### 12.1 提交评审时说明

- 改了什么、为什么、影响范围。
- 如何验证（命令/测试/手工步骤）。
- 未验证的部分与已知限制。
- 是否涉及数据迁移、权限、投影、游戏规则。

### 12.2 必须停下来提问的情况

- 游戏规则有歧义或缺失。
- 需要改数据库主模型/认证/实时方案/部署形态。
- 需要新增较大依赖或第三方服务。
- 需要删除/迁移已有数据。
- 发现安全漏洞或数据损坏迹象。
- 需求与现有架构冲突，且没有明确优先级。

### 12.3 不做什么

- 不为了“显得完整”写未使用的抽象、配置、脚本。
- 不为了让测试通过而放宽断言/跳过测试。
- 不静默修改已确认的规则或设计。
- 不掩盖失败；测试失败、验证未做、风险存在都要如实报告。
- 不把“建议”写成“已完成”。

---

## 13. 完成定义（DoD）

一个任务只有同时满足以下条件才算完成：

- [ ] 功能符合已确认的需求与规则文档
- [ ] 服务器端校验完整，客户端无法绕过
- [ ] 权限与资源归属校验有测试
- [ ] 新增/修改视图有投影泄漏测试
- [ ] 涉及长期游戏时，状态机/暂停/结算重试/启动恢复有测试
- [ ] 涉及认证时，Better Auth 配置、Cookie、封禁、游客升级有测试
- [ ] 涉及邀请码时，生成/撤销/次数/并发占用/失败回滚有测试
- [ ] 涉及房间聊天时，长度/频率/权限/删除/SSE 有测试
- [ ] 涉及房间时，并发加入/房主转移/关闭后写操作/非成员访问有测试
- [ ] 数据库变更通过迁移，未修改历史迁移
- [ ] `npm run lint` 通过
- [ ] `npm run typecheck` 通过
- [ ] `npm run test` 通过（新增逻辑有测试）
- [ ] `npm run build` 通过
- [ ] 移动端关键路径手工检查（涉及 UI 时）
- [ ] 文档已更新（规则/架构/运维，按需）
- [ ] 没有遗留的调试代码、`console.log`、临时开关
- [ ] 报告中说明已验证内容、未验证内容、风险

---

## 14. 当前状态与下一步

- 当前阶段：**P1 房间子阶段完成，等待负责人验收**；未进入 P2。
- P1 结果：
  - 认证：Better Auth 1.7.27 + SQLite；Session 7 天；邀请码、游客、游客升级、权限、管理员 CLI、Session 撤销。
  - 房间：`LOBBY → CLOSED`；随机房间码、人数上限、房主转移、关闭、聊天、SSE、刷新恢复、最小 UI。
  - 测试：Vitest 43/43；独立房间 HTTP 验收 42/42；认证 HTTP 25/25；`npm run verify` 通过。
  - 报告：`docs/verification/p1-acceptance.md`、`docs/verification/p1-rooms-acceptance.md`。
- UI 验收：浏览器 MCP 双会话（localhost / 127.0.0.1）完成创建/加入/成员/实时聊天/刷新/房主转移/关闭通知/关闭后禁聊；功能通过。真实 1280 桌面与 375 手机视口建议负责人复核；自动化 Clipboard 权限被拒，复制按钮需人工点一次确认。记录见 `docs/verification/p1-ui-acceptance.md`。
- P2-A 进展：游戏契约、注册表、确定性 RNG 已完成；新增 9 项测试，当前 **52/52**。未修改房间状态/数据库；房间→游戏生命周期提案见 `docs/decisions/p2-room-game-lifecycle.md`，等待确认。
- 里程碑 commit：`52c9760 feat: complete P1 platform milestone`（未 push）。
- 已确认 Session 策略 A：接受 Better Auth token 明文存储；补偿为 7 天、数据库/备份权限、secret 独立、撤销与轮换流程。**P4 必须实际执行并验证备份加密、文件权限、HTTPS/Secure、TOTP。**
- P0/P1 技术约束：
  - Prisma 7.10 使用 `prisma7.config.ts`；`migrate dev` 不自动 generate。
  - Next 16 `cacheComponents` 已关闭；SSE 路由显式 `runtime/dynamic`。
  - `output: "standalone"` 延后 P4；当前 `next start`。
  - 集成测试使用独立 `data/test.db` 串行执行。
  - Better Auth CLI 会重写 schema，重新生成前必须审查 diff。
  - 房间状态只有 `LOBBY/CLOSED`；不提前加 `IN_GAME/FINISHED`。
- 已确认（2026-11-23）：
  - 邀请码注册，不开放公开注册；管理员生成/撤销/设置次数。
  - 快速游戏游客；长期游戏注册。
  - 房间文字聊天保留；不做好友/私信/语音/图片/公共聊天室。
  - VPS/域名/部署留 P4；TOTP 公网前必需。
  - 暂停规则：OPEN/LOCKED 可暂停；SETTLING 不可暂停但可恢复/重试；SETTLED 不可暂停；PAUSED 保存 pausedFrom。
  - 禁止提前实现密令/群岛完整玩法。
- 下一步：负责人确认 `docs/decisions/p2-room-game-lifecycle.md` 的 `IN_GAME/FINISHED` 方案 → 实现 P2-A 持久化引擎与房间开局 → P2-B 示例游戏。**不进入完整密令/群岛玩法。**
- 遗留风险：房间 UI 无 E2E；SSE/限流内存单实例；管理删除仅 API；房间码 40 bits；游客迁移真实游戏表步骤待 P2；P4 安全项未实际执行；Prisma CLI audit 告警。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
