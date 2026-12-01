# AGENTS.md — 游局 / Kacyraho

> 冲突优先级：**安全与数据完整性 > 本文件 > `ARCHITECTURE.md` > 其他文档**。发现冲突先报告，不自行取舍。
> 默认中文交流、写文档和提交说明。任务真相与冻结状态以 `docs/team/BOARD.md`、`PROJECT_PLAN.md` 为准；`README.md` 的阶段状态段是历史快照。

## 0. 当前硬边界（2026-11-30）

- `play.kacyraho.site` 仍全路径 404：ICP 备案已通过（`蜀ICP备2026076032号`），play 仍是 Caddy 轨道 A 的主动关闭，未授权开放。**不得用隧道、镜像、临时 DNS/白名单绕过备案开放 play**；任何开放动作需逐项授权。
- 未明确授权：不连接/修改 VPS、不部署、不执行生产 migration、不改 Caddy/DNS、不 commit/push、不删除数据或备份。
- 已验收的 P4-1 备份/恢复、P4-2 认证/权限/TOTP/限流、P4-3 P0/P1 视为冻结范围；修改前先说明理由并重新验收。
- UI 基础建设已收尾：不主动重开视觉规范重构或反复调焦点/字号/间距，只修实际 bug。
- 游戏只注册了 2p `coop-station`《共谋》；3p/4p 未实现，等真实 2p 反馈。长期游戏只有 internal `persistent-fixture`；生产创建页显示“没有可创建的长期游戏”是预期，不要把 fixture 开到生产。
- 长期游戏的**执行结算、回滚、失败恢复**没有 UI，是刻意边界；`生成预览` 不是结算。新增这些操作需单独审查权限、状态机、审计与不可逆影响。
- FINISHED 房间只读；仅房主可 `POST /api/rooms/:code/rematch`。旧 Game 保留 URL，但 `roomCode=null`，UI 回大厅。
- 个人站 Studio：生产管理员 TOTP 已绑定；音乐 M1（T-105 / STUDIO-MUSIC-01）已验收。M2 媒体库（0.1.20；0.1.21 为移动端修复）功能与隔离 E2E 通过，但**生产管理员真实上传、反向代理链路、真实媒体恢复仍未验证**；状态是 Pending Production Acceptance，不要把 64/349 写成生产闭环。T-106 同样只完成隔离 E2E。
- **Studio M2 验收冻结**：不开发 M2.1、不重构媒体存储；只有真实管理员上传、首次含媒体备份、VPS 外 age identity 恢复演练都完成后，才允许把 M2 标为 `DONE / Production Accepted`。
- 未确认的音乐删除会由服务端拒绝；0.1.19 起通过 `useActionState` 在编辑页内联提示，不再 500。服务端确认检查必须保留，不要只依赖 checkbox。
- `data/studio` JSON/`.bak` 与 `data/media/*` 已纳入每日 03:20 age 加密备份（STUDIO-DATA-01 + M2）；但截至 2026-11-30 生产快照只有 `games.json`（尚未上传媒体；已验证 manifest 含 `mediaSourceDir=/app/data/media`），`audit.log` 不在快照；真正异地副本不做，同机副本见 `D:\YouJu-Backups`；真实恢复需要 VPS 外的 age identity。证据见 `docs/verification/studio-data-01.md`、`studio-media-m2.md`。
- P4-1 SQLite `db:backup` cron 已于 2026-11-29 安装（03:00，flock + tools 容器只读数据卷）；手动备份和临时身份恢复/基础 Smoke 已通过。生产 age identity 仍不在 VPS，完整恢复仍需离线演练。
- **备份与联系方式范围（2026-12-01）**：真正异地/离线副本与专用联系邮箱明确不做；公开联系继续用 GitHub，`D:\YouJu-Backups` 只作为同机 VPS 外副本。不要再把这两项列为待办。

## 1. 命令与环境

Windows PowerShell 禁止 `npm.ps1`；始终用 `npm.cmd` / `npx.cmd`。Node 版本见 `.nvmrc`（26.7.0）。

```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run verify          # lint -> typecheck -> test -> build
npm.cmd run test -- tests/integration/foo.test.ts
npm.cmd run test -- tests/integration/foo.test.ts -t "case name"
npm.cmd run test:coverage
npm.cmd run build           # prisma generate + next build + standalone 静态文件
npm.cmd start               # 运行 standalone（scripts/start-standalone.mjs）
npm.cmd run studio:backup   # data/studio JSON + data/media 快照
npm.cmd run studio:restore -- --snapshot <archive> --target <dir>
npm.cmd run studio:validate # 按 STUDIO_DATA_DIR 实际读取 Store
```

- **不要用 `next start`**：`output: "standalone"` 不兼容；生产启动走 `npm.cmd start`。
- 本机看个人站必须带 Host：`http://site.localhost:3000`；游局用 `http://play.localhost:3000`。直接 `localhost:3000` 会绕过 `Host` 路由，命中的是 `src/app/page.tsx`（游局首页）。
- `data/test.db` 由 `tests/global-setup.ts` 每次删除并 `prisma migrate deploy`；Vitest `fileParallelism: false`。不要与其他进程/agent 并发访问 `test.db`，也不要边跑测试边 build。
- 并行跑测试/verify 前先建 `docs/team/locks/test.lock` 或 `verify.lock`，结束删除。
- `data/youju.db` 是有状态开发库；跑 `dev` 前用 `npx.cmd prisma migrate status` 确认，需要时 `npm.cmd run db:migrate`，不要删除。
- DB/管理：`db:migrate` 开发迁移；`db:deploy` 先备份再迁移；`db:deploy:raw` 只用于可丢弃库；`db:backup`/`db:restore`/`db:restore:smoke`；`admin:create`/`admin:revoke-sessions`/`admin:reset-2fa`。
- Studio 备份/恢复逻辑在 `src/lib/studio-backup.ts` + `scripts/studio-*.ts`；生产由 `youju-tools` 容器 + `/opt/youju/studio-tools` 只读挂载运行，**不是 app 容器**。改脚本后同步 VPS 源文件，不要因此重建 app 镜像。
- 媒体由 `src/lib/media.ts` 读取；新增媒体字段/格式必须同步 `MediaItem` schema、公开路由和备份 manifest 的媒体白名单。
- Studio 备份默认读 `data/studio`、写 `backups/studio`；生产用 `STUDIO_DATA_DIR`/`STUDIO_BACKUP_DIR` 覆盖，age 加密由 `BACKUP_AGE_RECIPIENT` 控制。
- 禁止对真实数据库执行 `prisma migrate reset`、`prisma db push` 或直接编辑 SQLite；禁止 `docker compose down -v`、删除 `data`/`backups` 卷。
- `npm.cmd run build` 生成 `src/generated/prisma` 与 `.next/standalone`；生成物不提交、不手改。Prisma 只从 `src/generated/prisma` 导入，不从 `@prisma/client` 默认导入。
- 依赖固定版本，不要 `npm install <pkg>@latest`（Prisma latest 可能指向 8 RC）；认证固定 `better-auth@1.7.27`。升级 Next/React/Prisma/Tailwind/Better Auth 需单独立项并跑通完整验证。

## 2. 入口与依赖方向

- `src/app/**`：页面、Route Handlers、Server Actions；只做解析、鉴权、调用 service、映射响应。
- `src/platform/**`：auth、db、rooms、engine、persistent、realtime、rate-limit、audit；业务 DB 访问应留在这里。旧路由直接 import `prisma`，新代码不要模仿。
- `src/games/**`：纯游戏契约、注册表与实现；不得依赖 Next/React/Prisma/platform/app。ESLint 对 `definition.ts`、`rules/**`、`projection.ts` 强制边界与禁用 `Math.random()`/`Date.now()`。
- `src/app/site/**`：个人站只读页面；不得 import `@/platform/*`、`@prisma/*`，不接数据库/Cookie/游局认证。ESLint 暂未对 site 强制该边界，仍必须遵守。
- `src/app/studio/**`：根域 Studio 页面与 Route Handler；媒体上传在 `/studio/api/media`，必须保持 `requireStudioAdmin` + 同源校验，不要改成公开或 Server Action。
- `src/proxy.ts`：Host 路由（Next 16 用 `proxy.ts`，不是 `middleware.ts`）；`src/lib/host-routing.ts` 是纯规则。
- `src/platform/db/client.ts` 用 `@prisma/adapter-better-sqlite3`；`prisma7.config.ts` 读取 `DATABASE_URL`。
- `deploy/`、`Caddyfile`、`docker-compose.yml`：生产部署；修改前读 `deploy/README.md` 与 `docs/decisions/p4-hub-routing.md`。
- `tools/coop-prototype/**`：独立本地规则原型；不要接入 `src/**` 或当正式实现。

## 3. 架构红线

- **服务器权威**：客户端只提交意图；合法性、状态、随机、计时、胜负、结算全在服务端。客户端传来的 `userId/seat/role/gameId/revision` 不可信。
- **信息隐藏**：完整 `Game.state` 永不进入 API、SSE、RSC props、HTML、日志、错误详情或生产 Source Map。每个 viewer 只通过 `project(state, viewer)` 取视图；新增视图字段必须补投影泄漏测试。
- **数据库唯一真相**：提交、状态、结算、暂停先写库再返回成功；SSE 只是通知，断线后从 DB 重新投影；进程重启必须能恢复。
- **单实例**：SSE Hub、限流器、截止调度器是进程内状态；不要引入 Redis/队列/微服务/多实例假设，除非先做 ADR 并获批准。
- **状态与随机**：state/view/event 必须 JSON 可序列化（string/number/boolean/null/array/plain object）；禁止 Date、Map、Set、BigInt、类实例、函数、undefined。游戏内用注入 seed/now；平台随机用 `crypto.randomUUID()`/`getRandomValues()`。
- 状态结构变更提升 `stateVersion` 并提供 `migrateState` + 测试。
- **长期游戏状态机**：管理员手动 `LOCK → PREVIEW → SETTLE`；`OPEN → LOCKED → SETTLING → SETTLED`；SETTLING 只能恢复/重试，SETTLED 不能暂停；结算确定性、幂等、快照 + 审计、失败回 `LOCKED`；启动时把遗留 SETTLING 恢复为 LOCKED，不自动 apply。

## 4. API、前端与安全

- API 统一 `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`；全部 `Cache-Control: no-store`；写请求先用 `assertSameOrigin`；不返回堆栈、SQL、路径或内部错误。
- 外部输入用 Zod；限制 body 大小；昵称 2–16 字，聊天 ≤500 字纯文本；用户内容不做 HTML 注入。
- Next 16 动态路由参数是 Promise：`const { id } = await params`。
- SSE：`runtime = "nodejs"`、`dynamic = "force-dynamic"`、`X-Accel-Buffering: no`、`no-store`；只发信号/版本，不发状态或秘密；连接必须跟随权限撤销。
- 前端默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`；不在客户端做规则判断；可执行操作以服务端返回为准；不做乐观状态变更。
- UI：加载/空/错误/离线四态；键盘可操作；独立控件 ≥44px；375px 可完整操作；颜色不是唯一信息载体；尊重 `prefers-reduced-motion`；用 `@theme` token。
- 移动端：`html:has(.hub-shell)` 必须是深色底；不要移除 `.hub-shell` 的 tap-highlight 关闭和 coarse 指针下隐藏 `.hub-atmosphere-grain`。T-111 只是缓解，真实 iPhone/Safari 仍待确认。
- 错误用 `AppError` / `GameRuleError` 与稳定错误码；预期玩家错误用 4xx/返回值；未预期错误记服务端日志，客户端只看通用信息。
- 日志用 `src/lib/logger.ts` + requestId；禁止记录密码/哈希、session token、Cookie、完整 state、动作 payload、聊天正文、邮箱明文、IP 原文。
- 新接口必须复用 `platform/rate-limit`；管理端点全部限流；登录/注册/房间加入/动作/聊天/SSE 都要有上限与退避提示。
- 认证：Better Auth 统一管理邮箱密码/匿名游客/Session；公开注册只走 `/api/auth/register` + 邀请码；`requireUser` 允许游客，`requireRegistered` 拒绝匿名，`requireAdmin` 要求 ADMIN+ACTIVE+TOTP 已验证。不要并行维护自建 Session；改认证/权限先写 ADR 并重新验收。
- 管理员 TOTP 重置只走 `npm.cmd run admin:reset-2fa -- <email>`；`/two-factor/disable` 与旧恢复码查看端点不可公开使用。管理员页面与 API 一样要求 TOTP 已验证；不要只靠前端隐藏。
- Studio 内容库：`data/studio/{games,posts,music,media}.json` 是独立于 Prisma 的运行时真相；写入用临时文件 + atomic rename，写前 `.bak`；公开页 `force-dynamic`。改字段必须同步 `studioContentSchemas`、备份/恢复校验和测试。
- 音乐：`music.json` version 1；`sortOrder` 是唯一排序；`moment` 只显示「推荐」，不置顶；封面 URL、外链 Apple Music；站内不加载 audio/iframe。
- 媒体：文件 `data/media/<uuid>.<jpg|png|webp>`，索引 `data/studio/media.json`；上传走 `/studio/api/media` 原始 body（5 MiB，JPEG/PNG/WebP，禁 SVG/GIF），公开读取 `/media/:id`；删除被 Games/Music 引用时 409。旧 URL 继续有效。
- 游局生产认证地址只用 `https://play.kacyraho.site`；Studio 用根域 `/studio/api/auth`，两套 Better Auth 实例共享 DB/secret 但 Cookie 不跨子域。`APP_URL` 必须与浏览器地址一致；生产 Cookie 必须 `Secure`、`HttpOnly`、`SameSite=Lax`，不设跨子域 Domain；根域不得访问游局 `/api`。
- `.env`、数据库、备份、`*.pem`/`*.key` 不提交；不读取、不回显、不复制私钥（含 `D:\YouJu-Secrets`）。发现泄露立即停止并报告；轮换 `BETTER_AUTH_SECRET` 会使全部 Session 失效，并要求 `admin:reset-2fa` 后重新绑定 TOTP。

## 5. 测试与 DoD

- 每个游戏：`GameDefinition`/`PersistentGameDefinition` + 对应 define 函数；`meta.modes` 与 `act`/`settle` 一致；规则文档 `docs/rules/<game>.md`。
- `act`/`settle` 是纯函数：无 IO、网络、DB、时间/随机副作用；非法操作返回 `{ ok: false, error }`，不抛异常。
- 每个游戏至少：规则单测（分支覆盖 ≥90%）、每个 viewer 的投影泄漏测试、固定 seed 完整局模拟（快速 ≥100 局，长期 ≥10 天）、`stateVersion > 1` 的迁移测试。
- 测试用明显假数据；秘密状态按最坏情况构造，再断言投影不含秘密；不为通过测试放宽断言。
- 事务内禁止网络、文件 IO、SSE、长计算；并发用 `revision` 条件更新 + 唯一约束，冲突重试一次后 409；提交写库成功后才发 SSE。
- 新迁移：`prisma migrate dev --name <english-kebab>`；生产只 `migrate deploy`；已提交迁移不改，修正用新迁移；新增字段优先可空/默认值。
- 列表查询分页；避免 N+1；不为“以后可能查”加索引；外键显式；审计日志只追加；关键数值用整数。
- Better Auth CLI 会重写 schema；重新生成前审查 diff，不要覆盖 `role`、`status`、`isAnonymous`、`twoFactorEnabled` 等平台字段。
- DoD：需求/规则一致；服务端校验完整；权限/投影/恢复/并发有对应测试；数据库走迁移；`verify` 通过；UI 检查 375px/键盘/对比度/reduced motion；文档同步；报告如实说明已验证/未验证。

## 6. 部署与协作

- 双入口：`kacyraho.site` 个人站，`play.kacyraho.site` 游局；根域 `/games`、`/games/*` 永不跳 play；根域 `/api/*` 404；play `/site/*` 跳根域；未知 Host 不进入应用。
- 只信任 Caddy 规范化后的 `Host`，不用 `X-Forwarded-Host` 选择入口；`next.config.ts` 的 `skipTrailingSlashRedirect` 必须保留。
- play 开放前必须完成 ICP 备案、真实备份/独立恢复、P4-3/P4-4 门禁，并逐项授权；生产管理员 TOTP 已绑定。2GB VPS 不在机器上 `npm ci`/`next build`，本地构建后传输。
- **VPS 上不要运行 `docker compose config` / `--format json`**：会把 `BETTER_AUTH_SECRET`、数据库 URL 等 env 明文输出。查状态用 `docker compose ps`、`docker inspect`、`docker exec`；必须看 env 时先脱敏。
- 内容库备份：`/opt/youju/studio-backup.sh` + ubuntu crontab `20 3 * * *`；输出 `youju_backups/studio`；`/opt/youju/studio-tools` 是只读源码挂载，改动后从本地同步。生产当前 `youju:0.1.25`（备案名展示），回滚 `0.1.24`；备份脚本变更不需要重建 app。
- **版本对应**：生产镜像 `youju:X.Y.Z` 必须有同版本 Git tag `youju-X.Y.Z`，且 tag 指向实际部署的代码提交；回滚镜像也保留对应 tag。远端是私有 `Aknpa-Kacyraho/YouJu`，不要改成公开或强推。
- Studio E2E 按 `docs/team/E2E-GUIDE.md`：不要向所有者索要生产密码/TOTP，不在生产建临时管理员；隔离库 + 临时 ADMIN + 正常 TOTP 绑定；Server Action 要等 POST 响应，不能只等 URL。
- 协作流程见 `docs/team/PROTOCOL.md`；任务真相在 `docs/team/BOARD.md`，会话注册在 `docs/team/sessions.json`，设计规范在 `docs/design/DESIGN-SYSTEM.md`；新窗口先读 BOARD。`/team` 由全局 `team-orchestrator` skill 驱动，仓库只保留 `docs/team/` 差异。
- 讨论 vs 执行：分析/评审/诊断不自动改代码；明确要求实现才动手。重大决策（数据模型、认证、实时方案、部署形态、游戏规则、平台契约）先提案等确认。
- 不擅自扩大范围；不写未使用抽象；不静默修改已确认规则；不新增运行时依赖（先说明用途、替代方案、体积/维护风险并获确认）。
- 不自动 commit/push；提交信息用 Conventional Commits；提交前 `npm.cmd run verify`。
- 交付报告说明：改了什么、为什么、影响范围、验证命令/结果、未验证部分、风险，以及是否涉及迁移/权限/投影/规则。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
