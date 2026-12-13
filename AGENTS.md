# AGENTS.md — 游局 / Kacyraho

> 冲突优先级：安全与数据完整性 > 本文件 > 当前代码/配置与 `docs/verification/` > `ARCHITECTURE.md` / `PROJECT_PLAN.md` 等设计历史。发现冲突先报告，不自行取舍。
> 默认中文交流、文档和提交说明。开工先读 `docs/team/BOARD.md`（任务队列）与 `docs/team/START.md`（会话恢复）；`README.md` 阶段状态是历史快照，生产状态以 `docs/verification/` 和线上为准。

## 0. 不可越过的边界

- `play.kacyraho.site` 已公开，Caddy 反代 `app:3000`；公网 `/api/health` 404 是刻意设计（星渡 `/api/health` 200 正常，别混淆）。生产版本以 VPS `/opt/youju/.env` 的 `YOUJU_IMAGE`/`YOUJU_TOOLS_IMAGE` 为准，本文/README 的版本号都可能过期；回滚镜像保留。ICP/公安备案已通过；禁止隧道/镜像/临时 DNS 绕过备案。连接或修改 VPS、部署、停服、回滚、改 Caddy/DNS、生产 migration、删除数据或备份，均需逐项授权。
- P4-1 备份/恢复、P4-2 认证/权限/TOTP/限流、P4-3 P0/P1 是冻结范围；修改前说明理由并重新验收。UI 基础建设已收尾：只修实际 bug，不重开视觉规范重构。
- 快速游戏：`artillery`、`auction`、`reverse-tavern`。`/api/games` 只列无 `internal`/`archived` 标签的定义，注册进 `registry.ts` 不等于公开；`night-rampart` 规则与测试已完成但刻意未注册、未接 UI，不要自行开放。长期游戏只有 internal `persistent-fixture`，生产“没有可创建的长期游戏”是预期。当前主推《落槌》《逆页酒馆》，炮术 v3 已上线但仍缺真实试玩；维护期新增游戏/玩法必须先提案、外部评审并经用户确认。
- 总排行榜只聚合已结束且带 `ranked` 标签的快速游戏，只统计注册玩家；游客、机器人、练习局、取消局不计入。不要为了排行榜改各游戏的结束路径。
- 《星渡公会》是独立部署：`apps/starfall-guild`（Vite SPA）+ `apps/starfall-server`（Node 原生 HTTP + SQLite）。登录游局账号后是**服务器权威存档**：每个有效操作一个事务，客户端只提交意图，禁用本地导入/恢复/重置；未登录仍是 localStorage 游客档，不进排行榜、不保证跨设备。旧同步码云存档已退役：写接口固定 410，GET 仅作旧数据兼容，不要恢复。账号只走一次性授权码接入，不共享游局 Cookie、Session、Prisma、房间制或总排行榜；数据/密钥在 `/opt/starfall/data/`，不要写进游局 `data/` 或数据库。架构见 `docs/design/starfall-authoritative-architecture.md`，部署见第 6 节。
- `reverse-tavern` 是原创 IP，不得引入已出版原作的角色、地名、剧情或设定。六章已按 `docs/design/reverse-tavern-writing-bible.md` 定稿；保持日轻叙事、角色声音分开、选择有代价，禁止机械天降/设定说明会/纯中文网文腔。它是 `lifecycle: "daily"`：全员离线 5 分钟关闭，不按 60 分钟无行动/单玩家离线清理；玩家不能认输，管理员仍可强制结束。
- Studio M2 媒体库仍为 Pending Production Acceptance；不开发 M2.1、不重构媒体存储，三项验收完成前不得标 `DONE / Production Accepted`。
- 备份与联系方式范围已定：不做异地/离线副本和专用联系邮箱；`D:\YouJu-Backups` 只是同机 VPS 外副本，不要重新列为待办。

## 1. 命令与环境

- PowerShell 禁止 `npm.ps1`：始终用 `npm.cmd` / `npx.cmd`。Node 版本见 `.nvmrc`（26.7.0）。开发服务器：`npm.cmd run dev`（默认 3000）。
- `npm.cmd run verify` = lint → typecheck → test → build。根 `typecheck`/`build` 不覆盖 `apps/**`（tsconfig exclude、`.dockerignore`）；根 `lint` 只忽略 `apps/starfall-guild`、`apps/starfall-server`，`starfall-game-core` 会被检查但不构建。三个星渡应用必须各自测试；guild 与 game-core 还要各自 build，server 没有 build 脚本。
- 单测：`npm.cmd run test -- tests/integration/foo.test.ts -t "case name"`；覆盖率 `npm.cmd run test:coverage`。
- `npm.cmd run build` = `prisma generate` + `next build` + `postbuild` standalone 静态文件；`npm.cmd start` 运行 standalone **不是** `next start`。build 前先停掉正在运行的 standalone，否则 `.next/standalone` 中 `better-sqlite3` 原生文件被锁。
- Docker 只在 WSL2（Ubuntu-26.04），Windows PowerShell 没有 `docker`，构建走 `wsl.exe -e bash -lc '...'` 或进入 WSL。本地构建：`docker buildx build --platform linux/amd64 --target runner -t youju:X.Y.Z --load .`；tools 用 `--target tools -t youju-tools:X.Y.Z`，镜像必须能跑 `npx prisma migrate status`。VPS 只 `docker load`，2GB 机器不 build；完整 tools 构建失败时不要在 VPS 上 `npm ci`。
- Prisma 7 使用 `prisma7.config.ts`（不是 `prisma.config.ts`）；CLI 不自动加载 `.env`（配置里 `import "dotenv/config"`）。改 schema 后 `npm.cmd run db:generate`；`migrate dev` 不会自动 generate。只从 `src/generated/prisma` 导入，生成物不提交、不手改；SQLite 走 `@prisma/adapter-better-sqlite3`（`src/platform/db/client.ts`），不要改回默认 engine。
- `data/test.db` 由 `tests/global-setup.ts` 每次删除并 `prisma migrate deploy`；Vitest `fileParallelism: false`，测试文件必须在 `tests/**/*.test.ts`。不要与其他进程/agent 并发访问 `test.db`，不要边跑测试边 build；并行跑测试/verify 前先建 `docs/team/locks/test.lock` / `verify.lock`，结束删除。
- `data/youju.db` 是有状态开发库；跑 `dev` 前 `npx.cmd prisma migrate status`，需要时 `npm.cmd run db:migrate`，不要删除。禁止对真实库执行 `prisma migrate reset`、`prisma db push` 或直接编辑 SQLite；禁止 `docker compose down -v`、删除 `data`/`backups` 卷。
- 改中文文件用 `edit`/`write` 工具；不要用 PowerShell `Get-Content -Raw`/`Set-Content` 写回，本机控制台编码会把 UTF-8 中文变成乱码。
- 依赖固定版本：不要 `npm install <pkg>@latest`，不要 `npm audit fix --force`；认证固定 `better-auth@1.7.27`。升级 Next/React/Prisma/Tailwind/Better Auth 需单独立项并跑通完整验证。
- 星渡：`cd apps/starfall-guild && npm.cmd run dev`（5173，strictPort）/ `npm.cmd run build`（tsc + vite）/ `npm.cmd run test`；`cd apps/starfall-game-core && npm.cmd run test`、`npm.cmd run build`（esbuild 生成 `apps/starfall-server/game-core.mjs`，改共享规则后必须重新 build）；`cd apps/starfall-server && npm.cmd test` 串行跑全部 mjs 套件，单套用 `test:game`、`test:ops`、`test:migrate`、`test:rehearsal`、`test:backup`、`test:kill`。本地联调先 `node server.mjs`（8787）再起 guild，否则 Vite 代理 `/api/auth`、`/api/cloud`、`/api/game` 会 502；生产同源 `/api`。子应用测试脚本复用根 `node_modules`；主数据 `starfall.db`，Session 在 `auth.json`。
- 本机 `D:\Ai Talk` 可直接用于美术/配音/剧情辅助（WanGP2/ComfyUI、AivisSpeech、SillyTavern/LMstudio），但不要修改其安装、模型和配置；生成物只作候选，采用后复制进仓库，并人工检查版权、一致性和体积。

## 2. 目录与依赖方向

- `src/app/**`：页面、Route Handlers、Server Actions；只做解析、鉴权、调用 service、映射响应。
- `src/platform/**`：auth、db、rooms、engine、persistent、realtime、rate-limit、audit、scheduler；业务 DB 访问留在这里。旧路由直接 import `prisma`，新代码不要模仿。
- `src/games/**`：纯游戏契约、注册表与实现；`definition.ts`、`rules/**`、`projection.ts` 禁止依赖 Next/React/Prisma/platform/app，禁用 `Math.random()`/`Date.now()`。
- `src/app/site/**`：个人站只读页面；不得 import `@/platform/*`、`@prisma/*`，不接数据库/Cookie/游局认证。ESLint 尚未强制该边界，但仍必须遵守。
- `src/app/studio/**`：根域 Studio；媒体上传在 `/studio/api/media`，必须保持 `requireStudioAdmin` + 同源校验，不要改成公开或 Server Action。
- `src/proxy.ts`：Next 16 Host 路由（不是 `middleware.ts`）；纯规则在 `src/lib/host-routing.ts`。
- `deploy/`、`Caddyfile`、`docker-compose.yml`：生产部署；修改前读 `docs/ops.md`、`deploy/README.md`（6.1–6.4 是早期模板）和 `docs/decisions/p4-hub-routing.md`。`deploy/starfall/deploy.sh`、`starfall.service`、`Caddyfile` 是早期模板（生产 host 无 Node），不要按它们部署；实际流程见第 6 节。
- `tools/coop-prototype/**`：独立本地规则原型，不接入 `src/**`、不当正式实现。
- `apps/starfall-guild/**` 与 `apps/starfall-server/**`：独立构建/部署，不要塞进 `src/games`、`platform` 或游局 API。首页卡片由 `src/content/starfall-guild.ts` 和 `NEXT_PUBLIC_STARFALL_GUILD_URL` 控制；文案要与账号模式一致（服务器权威），不要写死“进度只保存在本机”。
- `apps/starfall-game-core/**`：星渡共享纯规则/内容，guild 与 server 都引用它。改卡池/数值/角色只改这里，然后 `cd apps/starfall-game-core && npm.cmd run build` 重新生成 `apps/starfall-server/game-core.mjs`；不要直接改 guild 的 re-export 或手改生成物。
- 星渡账号接入：游局授权码表 + `src/app/integrations/starfall` + `src/platform/integrations/starfall.ts`；星渡 `/api/auth/youju/*`。改回调、密钥或 Session 前先读 `docs/design/starfall-account-integration.md`；两侧 `STARFALL_CLIENT_SECRET` 必须一致，回调地址必须完全匹配。旧客户端只拦 `X-Starfall-Client: web/0.x`（426），缺失/未知版本放行；该头是兼容协议版本，不是应用版本，不要每次发版都改。
- 星渡卡池封面：常驻池用常驻角色（当前菲娜），不要复用限定 UR 卡面；SSR 不分限定，只有 UR 是限定，伊芙琳在常驻池。宽幅 banner 用 `bannerArt` 专用横图，不要拿竖版 `art.card` 硬裁。
- 个人站日志：`src/content/journal.ts` 是静态种子；若生产 `data/studio/posts.json` 存在会覆盖它。改日志必须重建/部署 app，不是只改 Studio。

## 3. 架构红线

- **服务器权威**：客户端只提交意图；合法性、状态、随机、计时、胜负、结算全在服务端。客户端传来的 `userId/seat/role/gameId/revision` 不可信。
- **信息隐藏**：完整 `Game.state` 永不进入 API、SSE、RSC props、HTML、日志、错误详情或生产 Source Map。每个 viewer 只通过 `project(state, viewer)` 取视图；新增视图字段必须补投影泄漏测试。
- **数据库唯一真相**：提交、状态、结算、暂停先写库再返回成功；SSE 只是通知，断线后从 DB 重新投影；进程重启必须能恢复。
- **单实例**：SSE Hub、限流器、截止调度器是进程内状态；不要引入 Redis/队列/微服务/多实例假设，除非先做 ADR 并获批准。
- **状态与随机**：state/view/event 必须 JSON 可序列化（string/number/boolean/null/array/plain object）；禁止 Date、Map、Set、BigInt、类实例、函数、undefined。游戏内用注入 seed/now；平台随机用 `crypto.randomUUID()`/`getRandomValues()`。状态结构变更提升 `stateVersion`，提供 `migrateState` + 测试。
- **长期游戏状态机**：管理员手动 `LOCK → PREVIEW → SETTLE`；`OPEN → LOCKED → SETTLING → SETTLED`。SETTLING 只能恢复/重试，SETTLED 不能暂停；结算确定性、幂等、快照 + 审计，失败回 `LOCKED`；启动时把遗留 SETTLING 恢复为 LOCKED，不自动 apply。

## 4. 游戏、API、认证与 Studio

- 快速游戏：`GameDefinition` + `defineGame`（`src/games/contract.ts`），注册到 `gameRegistry`，`meta.modes` 含 `"quick"`。顺序游戏实现纯函数 `act`；同时行动游戏声明 `meta.turnMode = "simultaneous"` 并实现 `resolveRound`（可以没有 `act`）。非法操作返回 `{ ok: false, error }`，不抛异常。
- 同时行动：平台把每座位行动写入 `GameActionSubmission`（`gameId+round+seat` 唯一，`round = game.revision`）；未结算时只暴露 `submittedSeats`；全员提交后才调用一次 `resolveRound`，`revision+1`，提交转 `GameAction` 审计并清空本轮。重复提交 409；没有每轮自动截止，60 分钟无行动由生命周期清理。
- 退出/结束：`departurePolicy` 默认 `cancel`，2p 竞技可用 `forfeit-opponent`。`endGame()` 必须在同一事务把 Game 置 `FINISHED`，结束原因写 `outcome.endReason` / `outcome.result`；取消时 Room 置 `CLOSED`，认输/正常结束置 `FINISHED`。只改 Room 不改 Game 会让“我的对局”永久显示进行中。
- 机器人练习：`POST /api/practice/auction` 创建真人 + `bot-auction`；游戏可选纯函数 `botAction`。练习局隐藏赛后评价；清理只把真人算在线；退出按取消处理；不要给机器人建可登录账号。
- 长期游戏：`PersistentGameDefinition` + `definePersistentGame`（`src/games/persistent-contract.ts`），注册到 `persistentGameRegistry`；必须实现确定性 `settle`、`submissionSchema`、`cycleDefaults`；`rulesVersion` 创建时固化，结算使用该版本。不要把 `settle` 混进快速游戏。平台层不要按 `gameType` 写 if/else，走注册表。
- 新游戏同时补 `docs/rules/<game>.md`，并在 `src/games/ui.tsx` 映射对局 UI；`meta.modes` 必须与实际实现一致。fixture 只由 `ENABLE_ENGINE_FIXTURE` / `ENABLE_PERSISTENT_FIXTURE` 开启，默认 false，不要开到生产。
- API 统一 `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`；全部 `Cache-Control: no-store`；写请求先 `assertSameOrigin`；不返回堆栈、SQL、路径或内部错误。外部输入用 Zod，限制 body；昵称 2–16 字，聊天 ≤500 字纯文本；Next 16 动态路由参数是 Promise：`const { id } = await params`。
- SSE：`runtime = "nodejs"`、`dynamic = "force-dynamic"`、`X-Accel-Buffering: no`、`no-store`；只发信号/版本，不发状态或秘密；连接必须跟随权限撤销。
- 前端默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`；不在客户端做规则判断；可执行操作以服务端返回为准；不做乐观状态变更。
- 房间：FINISHED 是赛后房间，仍可聊天/离开；仅房主可 rematch/关闭/在 LOBBY/FINISHED 移出成员，禁止新成员加入和重新开局；IN_GAME 必须走游戏内认输/取消。旧 Game 保留 URL 但 `roomCode=null`。对局中不能直接 leave/close，用 `POST /api/games/:gameId/forfeit`；全员离线 90 秒或 60 分钟无行动由 instrumentation + 内部 `/api/health` 节流清理，单人离线宽限 5 分钟，重连宽限 2 分钟；`daily` 剧情（reverse-tavern）例外：全员离线 5 分钟关闭，不按 60 分钟无行动/单玩家离线清理。
- UI：加载/空/错误/离线四态；键盘可操作；独立控件 ≥44px；375px 可完整操作；颜色不是唯一信息载体；尊重 `prefers-reduced-motion`；用 `@theme` token。移动端 `html:has(.hub-shell)` 必须是深色底；不要移除 `.hub-shell` 的 tap-highlight 关闭和 coarse 指针下隐藏 `.hub-atmosphere-grain`。T-111 只是缓解，真实 iPhone/Safari 仍待确认。
- 错误用 `AppError` / `GameRuleError` 与稳定错误码；预期玩家错误用 4xx/返回值；未预期错误记服务端日志，客户端只看通用信息。日志用 `src/lib/logger.ts` + requestId；禁止记录密码/哈希、session token、Cookie、完整 state、动作 payload、聊天正文、邮箱明文、IP 原文。
- 新接口必须复用 `platform/rate-limit`；管理端点全部限流；登录/注册/房间加入/动作/聊天/SSE 都要有上限与退避提示。
- 认证：Better Auth 管理邮箱密码/匿名游客/Session；公开注册只走 `/api/auth/register` + 邀请码；`requireUser` 允许游客，`requireRegistered` 拒绝匿名，`requireAdmin` 要求 ADMIN+ACTIVE+TOTP 已验证。游局内不要并行维护自建 Session；星渡的独立 Session 是刻意例外（一次性授权码接入，不共享 Cookie/DB）。改游局认证/权限先写 ADR 并重新验收。
- 管理员 TOTP 重置只走 `npm.cmd run admin:reset-2fa -- <email>`（另有 `admin:revoke-sessions`）；`/two-factor/disable` 与旧恢复码查看端点不可公开使用。管理员页面与 API 一样要求 TOTP 已验证，不要只靠前端隐藏。`trustDevice` 只减少重复输入，不替代 `requireAdmin`。401 是码不匹配/过期，429 是限流。
- Studio 内容库：`data/studio/{games,posts,music,media}.json` 是独立于 Prisma 的运行时真相；写入用临时文件 + atomic rename，写前 `.bak`；公开页 `force-dynamic`。改字段必须同步 `studioContentSchemas`、备份/恢复校验和测试。
- Studio 备份/恢复：`npm.cmd run studio:backup`、`studio:restore -- --snapshot <archive> --target <dir>`、`studio:validate`；生产由 `youju-tools` 容器 + `/opt/youju/studio-tools` 只读挂载运行，不是 app 容器。
- 音乐：`music.json` version 1；`sortOrder` 是唯一排序；`moment` 只显示「推荐」，不置顶；封面 URL、外链 Apple Music；站内不加载 audio/iframe。未确认删除由服务端拒绝，不要只依赖 checkbox。
- 媒体：`data/media/<uuid>.<jpg|png|webp>`，索引 `data/studio/media.json`；上传走 `/studio/api/media` 原始 body（5 MiB，JPEG/PNG/WebP，禁 SVG/GIF），公开读取 `/media/:id`；删除被 Games/Music 引用时 409，旧 URL 继续有效。新增字段/格式必须同步 `MediaItem` schema、公开路由和备份 manifest 白名单。
- 生产认证地址只用 `https://play.kacyraho.site`；Studio 用根域 `/studio/api/auth`，两套 Better Auth 共享 DB/secret，但 Cookie 不跨子域。星渡 Session 只在 `starfall.kacyraho.site`，不要设父域 Domain。`APP_URL` 必须与浏览器地址一致；生产 Cookie 必须 `Secure`、`HttpOnly`、`SameSite=Lax`；根域不得访问游局 `/api`。
- `.env`、数据库、备份、`*.pem`/`*.key` 不提交；不复制、不回显私钥内容（含 `D:\YouJu-Secrets`）；SSH 部署只使用用户明确给出的 key 路径（如 `D:\Game\Opencode.pem`）并在授权范围内操作。发现泄露立即停止并报告；轮换 `BETTER_AUTH_SECRET` 会使全部 Session 失效，并要求 `admin:reset-2fa` 后重新绑定 TOTP。

## 5. 测试与 DoD

- 每个游戏至少：规则单测（分支覆盖 ≥90%）、每个 viewer 的投影泄漏测试、固定 seed 完整局模拟（快速 ≥100 局，长期 ≥10 天）、`stateVersion > 1` 的迁移测试。同时行动游戏另测：并发提交、重复 `actionId`/座位、未全员提交不结算、投影只含 `submittedSeats`、结算后提交清空、重启后 pending 可恢复。
- 测试用明显假数据；秘密状态按最坏情况构造，再断言投影不含秘密；不为通过测试放宽断言。模拟/单测只证明规则自洽，不等于好玩；玩法迭代以真实玩家反馈为准，不要用机器人对局替代真实试玩结论。
- 事务内禁止网络、文件 IO、SSE、长计算；并发用 `revision` 条件更新 + 唯一约束，冲突重试一次后 409；提交写库成功后才发 SSE。
- 新迁移：`prisma migrate dev --name <english-kebab>`；生产只 `migrate deploy`；已提交迁移不改，修正用新迁移；新增字段优先可空/默认值。Better Auth CLI 会重写 schema；重新生成前审查 diff，不要覆盖 `role`、`status`、`isAnonymous`、`twoFactorEnabled` 等平台字段。
- DoD：规则/服务端校验/权限/投影/恢复/并发有对应测试；数据库走迁移；`npm.cmd run verify` 通过；UI 检查 375px/键盘/对比度/reduced motion；文档同步；报告区分已验证/未验证。

## 6. 部署与协作

- 双入口：`kacyraho.site` 个人站，`play.kacyraho.site` 游局；根域 `/games`、`/games/*` 永不跳 play；根域 `/api/*` 404；play `/site/*` 跳根域；未知 Host 不进入应用。只信任 Caddy 规范化后的 `Host`，不用 `X-Forwarded-Host`；`next.config.ts` 的 `skipTrailingSlashRedirect` 必须保留。
- 本地 Host 路由：个人站 `http://site.localhost:3000`，游局 `http://play.localhost:3000`；直接 `localhost:3000` 会绕过 Host 路由。游局**登录/API** 必须用 `http://localhost:3000`（`.env` 的 `APP_URL`）；用 `play.localhost:3000` 登录会因同源校验 403。
- play 已开放；回滚/重新开放前按 `docs/verification/play-open-gates.md` 复跑独立恢复与真实反代 smoke，并逐项授权。2GB VPS 不在机器上 `npm ci`/`next build`，本地构建后传输。
- 生产迁移顺序：`docker compose stop app` → `docker compose --profile tools run --rm migrate`（`migrate-deploy-safe` 先备份）→ `docker compose up -d app`。不停 app 会因 SQLite 写锁使 `prisma migrate deploy` 失败；`prisma/migrations`、迁移或备份脚本变更后要重建 `youju-tools:X.Y.Z` 并更新 `.env` 的 `YOUJU_TOOLS_IMAGE`。
- SSH/scp 偶发 `Connection closed`；scp 报错后先 `ls -lh` 确认远端文件。**VPS 上不要运行 `docker compose config` / `--format json`**：会明文输出 `BETTER_AUTH_SECRET`、数据库 URL 等 env；查状态用 `docker compose ps`、`docker inspect`、`docker exec`，必须看 env 时先脱敏。Windows 打星渡 `dist` 用 `tar.exe -a`；`Compress-Archive` 会写反斜杠，Linux `unzip` 拒绝。
- 生产 Caddy 预演不要直接改 bind-mount 的 `/etc/caddy/Caddyfile`：把临时配置 `docker cp` 到容器 `/tmp`，`caddy reload --config /tmp/...`；测完 reload 原 `/etc/caddy/Caddyfile`。临时 app 必须用独立 DB/volume，不能写生产库。
- 生产备份：DB `db:backup` cron 03:00；Studio `/opt/youju/studio-backup.sh` cron 03:20；星渡 `/opt/starfall/backup-leaderboard.sh` cron 03:30：先用容器内 `backup-db.mjs` 备份 `starfall.db`，再复制旧 JSON；`leaderboard-*` 14 天，`cloud-saves`/`auth`/`starfall-*.db` 30 天。`/opt/youju/studio-tools` 是只读源码挂载，改脚本后同步 VPS 源文件，不重建 app 镜像。
- 星渡生产：外层 Caddy 在 `/opt/youju/Caddyfile` 的 `starfall.kacyraho.site` 块，经 `youju_default` 网络反代 `starfall-web:80` 与 `starfall-api:8787`。`starfall-web` 是独立 Caddy 容器，`/opt/starfall/dist` bind 到 `/srv`；`starfall-api` 复用 youju 镜像的 Node + `/opt/starfall/server` bind mount，数据 `/opt/starfall/data`，不发布端口。host 无 Node，所有 node 命令走 `docker run --rm --entrypoint node ...`；改 `.mjs` 后重建/重启 `starfall-api`，重建加 `--no-healthcheck`（继承的 healthcheck 查 3000 会误报）；`starfall.env` 必须 `600 ubuntu:ubuntu`。改静态站替换 `dist` 内容并重启/重载 `starfall-web`，不要替换目录（bind mount 绑定 inode）。发布包 `deploy/starfall/build-release.mjs` 的版本默认值不会跟 `package.json` 同步，必须显式传 `RELEASE_VERSION=X.Y.Z`；版本/阶段记录在 `/opt/starfall/release-state.json`，部署/回滚读 `RUNBOOK.md`、`ROLLBACK.md`，部署记录在 `docs/verification/starfall-v*.md`；发布包解压后先在容器内跑 `node scripts/verify-release.mjs .`，要求 `ok:true`。**发布范围必须与改动层一致**：`apps/starfall-game-core/**` 或 `apps/starfall-server/**` 有改动时，必须同时替换 `app/server` 并重启 `starfall-api`，不能只换 `dist`（v1.3.1 的点击冷却修复就因此晚了一版）；验收必须覆盖本次改动的行为，不能只看 health/静态入口。
- 星渡迁移/清理：旧 `/api/cloud` 写接口保持 410，旧客户端 426 是刻意拦截策略，不要恢复。`cleanup-legacy.mjs --apply` 只允许不早于 2026-12-27（UTC），且必须同时满足基线 SHA-256 匹配 + `--confirm-delete-legacy-data` + 负责人批准；基线在 `/opt/starfall/legacy-cleanup-baseline.json`。`cleanup-operations.mjs` 每日 cron 清理 operations；幂等由独立 `action_receipts` 承担，不要给 receipts 贸然加 TTL。
- **版本对应**：生产镜像 `youju:X.Y.Z` 必须有同版本 Git tag `youju-X.Y.Z`，星渡发布必须有 `starfall-release-vX.Y.Z`，且 tag 指向实际部署的提交，`release-state.json` 的 `deploy_scope`/`server_version` 与实际部署文件一致（server-only 补丁也要单独记录）；只部署不打 tag 视为未完成。提交时只纳入本批部署相关文件，不要把其他任务的未提交改动混进来。回滚镜像也保留对应 tag。远端是 `Aknpa-Kacyraho/YouJu`，不要改成公开或强推。
- Studio E2E 按 `docs/team/E2E-GUIDE.md`：不要向所有者索要生产密码/TOTP，不在生产建临时管理员；隔离库 + 临时 ADMIN + 正常 TOTP 绑定；Server Action 要等 POST 响应，不能只等 URL。
- 协作流程见 `docs/team/PROTOCOL.md`，恢复/交接见 `docs/team/START.md`、`HANDOFF.md`；任务真相在 `docs/team/BOARD.md`（只放活跃任务，DONE 在 `docs/team/archive/`），会话注册在 `docs/team/sessions.json`，设计规范在 `docs/design/DESIGN-SYSTEM.md`；新窗口先读 BOARD。`/team` 默认只读状态检查，`/team-recover` 才续接下属。
- `.opencode/` 被 gitignore：`team/*` subagent 与本地命令不会随 clone 存在；新环境需重建，不能假设子 agent 一定可用。
- 讨论 vs 执行：分析/评审/诊断不自动改代码；明确要求实现才动手。重大决策（数据模型、认证、实时方案、部署形态、游戏规则、平台契约）先提案等确认；不擅自扩大范围、不静默修改已确认规则、不新增运行时依赖（先说明用途/替代方案/体积与维护风险）。不自动 commit/push；提交用 Conventional Commits，提交前 `npm.cmd run verify`；交付报告写清改动、原因、影响范围、验证命令/结果、未验证部分、风险，以及是否涉及迁移/权限/投影/规则。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
