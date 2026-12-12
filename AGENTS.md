# AGENTS.md — 游局 / Kacyraho

> 冲突优先级：安全与数据完整性 > 本文件 > `ARCHITECTURE.md` > 其他文档。发现冲突先报告，不自行取舍。
> 默认中文交流、文档和提交说明。活跃任务看 `docs/team/BOARD.md`，冻结范围看 `PROJECT_PLAN.md`；`README.md` 阶段状态是历史快照，生产状态以 `docs/verification/` 和线上为准。

## 0. 当前硬边界

- `play.kacyraho.site` 已于 2026-12-05 公开开放，Caddy 反代 `app:3000`；公网 `/api/health` 404 是刻意设计，不要为监控改成公开。生产镜像 `youju:0.9.18`，回滚 `youju:0.9.17` / `youju:0.9.16` / `youju:0.9.15` / `youju:0.9.14` / `youju:0.9.13` / `youju:0.9.12` / `youju:0.9.11` / `youju:0.9.10` / `youju:0.9.9` / `youju:0.9.8` / `youju:0.9.7` / `youju:0.9.6` / `youju:0.9.4` / `youju:0.9.3` / `youju:0.9.2` / `youju:0.9.1` / `youju:0.9.0` / `youju:0.8.1`。ICP 与公安备案已通过。禁止用隧道/镜像/临时 DNS 绕过备案；连接/修改 VPS、部署、停服、回滚、改 Caddy/DNS、生产 migration、删除数据或备份，均需逐项授权。
- 已验收的 P4-1 备份/恢复、P4-2 认证/权限/TOTP/限流、P4-3 P0/P1 是冻结范围；修改前说明理由并重新验收。UI 基础建设已收尾：只修实际 bug，不重开视觉规范重构。
- 快速游戏：`artillery`《炮术》2–4p、`auction`《落槌》2–6p、`reverse-tavern`《逆页酒馆》2–4p 6 章 daily 剧情。`demo-quick`《暗牌竞速》、`connect-four`《四子棋》、`reversi`《黑白棋》、`ataxx`《翻色棋》、`sync`《同步》、`coop-station`《共谋》、`cat-mouse`《猫鼠》、`hinoti-tavern`《日之地酒馆》已归档，保留代码但不再从 `/api/games` 暴露。长期游戏只有 internal `persistent-fixture`；生产创建页“没有可创建的长期游戏”是预期，不要把 fixture 开到生产。当前主推《落槌》《逆页酒馆》，炮术要塞化 v2 待真实试玩；处于维护期：新游戏/新玩法先提案、外部评审并经用户确认，不擅自扩张。
- 游局首页有《星渡公会》独立小游戏推荐卡片；它是独立部署（`apps/starfall-guild`，本地存档），不要把它的存档/游戏状态写进游局数据库，也不要为它改房间制/排行榜。
- 总排行榜从已结束且带 `ranked` 标签的快速游戏实时聚合，只统计注册玩家；游客、机器人、练习局、取消局不计入。不要为了排行榜改各游戏的结束路径。
- `reverse-tavern` 是原创 IP，不得重新引入已出版原作的角色、地名、剧情或专有设定。**剧情与文风是产品质量核心**，六章必须按 `docs/design/reverse-tavern-writing-bible.md` 统一：日轻叙事技法、主角有人格、角色声音分开、选择有代价、禁止机械天降/设定说明会/纯中文网文腔；第三章至第六章必须整体重写，不能只补开头结尾。它使用 `lifecycle: "daily"`：不参与快速局 60 分钟无行动/单玩家离线清理，玩家不能认输；全员离线 5 分钟后自动结束并关闭房间。管理员仍可通过 `/admin/games/<id>` 或 `POST /api/admin/games/[gameId]/end` 强制结束，写审计并保留历史。
- Studio M2 媒体库仍为 Pending Production Acceptance：生产管理员真实上传、反向代理链路、真实媒体恢复未验证。不开发 M2.1、不重构媒体存储；三项验收完成前不得标 `DONE / Production Accepted`。
- 备份与联系方式范围已定：不做异地/离线副本和专用联系邮箱；`D:\YouJu-Backups` 只是同机 VPS 外副本，不要重新列为待办。

## 1. 命令与环境

- PowerShell 禁止 `npm.ps1`：始终用 `npm.cmd` / `npx.cmd`。Node 版本见 `.nvmrc`（26.7.0）。
- Docker 只在 WSL2（Ubuntu-26.04）：Windows PowerShell 没有 `docker`。构建走 `wsl.exe -e bash ...`；本地构建 `docker buildx build --platform linux/amd64 --target runner -t youju:X.Y.Z --load .`，tools 镜像用 `--target tools -t youju-tools:X.Y.Z`。VPS 只 `docker load`，不在 2GB 机器上 build。
- 常用命令：`npm.cmd run dev`、`npm.cmd run verify`（lint → typecheck → test → build）、`npm.cmd run test -- tests/integration/foo.test.ts [-t "case name"]`、`npm.cmd run test:coverage`、`npm.cmd run build`（prisma generate + next build + standalone 静态文件）、`npm.cmd start`（运行 standalone）。DB/管理命令见 `README.md` 命令表。
- **不要用 `next start`**：`output: "standalone"` 不兼容；生产启动走 `npm.cmd start`。本地 build 前先停掉正在运行的 standalone 实例，否则 `.next/standalone` 中 `better-sqlite3` 原生文件被锁，build 失败。
- 本地 Host 路由：个人站用 `http://site.localhost:3000`，游局用 `http://play.localhost:3000`；直接 `localhost:3000` 会绕过 `Host` 路由，命中 `src/app/page.tsx`（游局首页）。但游局**登录/API** 必须用 `http://localhost:3000`（`.env` 的 `APP_URL`）；用 `play.localhost:3000` 登录会因同源校验 403。
- `data/test.db` 由 `tests/global-setup.ts` 每次删除并 `prisma migrate deploy`；Vitest `fileParallelism: false`，测试文件必须在 `tests/**/*.test.ts`。不要与其他进程/agent 并发访问 `test.db`，也不要边跑测试边 build。并行跑测试/verify 前先建 `docs/team/locks/test.lock` 或 `verify.lock`，结束删除。
- `data/youju.db` 是有状态开发库；跑 `dev` 前用 `npx.cmd prisma migrate status` 确认，需要时 `npm.cmd run db:migrate`，不要删除。禁止对真实库执行 `prisma migrate reset`、`prisma db push` 或直接编辑 SQLite；禁止 `docker compose down -v`、删除 `data`/`backups` 卷。
- `npm.cmd run build` 生成 `src/generated/prisma` 与 `.next/standalone`；生成物不提交、不手改。Prisma 只从 `src/generated/prisma` 导入，不从 `@prisma/client` 默认导入。
- Prisma 7 用 `prisma7.config.ts`（不是 `prisma.config.ts`）；CLI 不自动加载 `.env`（配置里 `import "dotenv/config"`）；`migrate dev` 不会自动 generate，改 schema 后跑 `npm.cmd run db:generate`。
- Studio 备份/恢复：`npm.cmd run studio:backup`、`studio:restore -- --snapshot <archive> --target <dir>`、`studio:validate`；逻辑在 `src/lib/studio-backup.ts` + `scripts/studio-*.ts`，默认读 `data/studio`、写 `backups/studio`。生产由 `youju-tools` 容器 + `/opt/youju/studio-tools` 只读挂载运行，**不是 app 容器**；改脚本后同步 VPS 源文件，不要因此重建 app 镜像。`STUDIO_DATA_DIR`/`STUDIO_BACKUP_DIR` 可覆盖，`BACKUP_AGE_RECIPIENT` 控制 age 加密；生产 age identity 不在 VPS，完整恢复需离线演练。
- 改中文文件用 `edit`/`write` 工具；不要用 PowerShell `Get-Content -Raw`/`Set-Content` 写回，本机控制台编码会把 UTF-8 中文变成乱码。
- 依赖固定版本，不要 `npm install <pkg>@latest`（Prisma latest 可能指向 8 RC），也不要 `npm audit fix --force`（会降级 Prisma）；认证固定 `better-auth@1.7.27`。升级 Next/React/Prisma/Tailwind/Better Auth 需单独立项并跑通完整验证。
- 独立小游戏《星渡公会》：`cd apps/starfall-guild && npm.cmd run dev`（5173）/ `npm.cmd run build`；独立 `package.json`，不接入游局构建，不要求跑根目录 `verify`；存档在浏览器 localStorage，不写游局数据库。

## 1.1 本机 AI 创作工具（美术/配音）

- `D:\Ai Talk` 是本机已授权的游戏美化工具目录，可直接用于游局的美术、配音与剧情辅助，不需要逐次申请：
  - `WanGP2` / ComfyUI：角色立绘、表情/服装差分、场景、CG、图标、动画素材；
  - `TTSsoft/AivisSpeech`：角色语音（日语 TTS，配中文字幕）；
  - `SillyTavern`、`LMstudio`：剧情/角色对话草稿与文案辅助。
- 工具可以读取其模型与配置，但不要修改 `D:\Ai Talk` 内的工具安装、模型和配置；生成产物只作为候选素材，最终采用的素材复制到仓库内（`public/`、`data/` 或 `docs/`），不把仓库文件写进 `D:\Ai Talk`。
- 生成素材必须人工筛选、去重、检查版权与一致性；不得使用现有作品角色、真实人物肖像或未经授权的声音克隆。
- 新增运行时素材要控制体积与格式，并同步备份/构建/部署说明；大文件不入库前先确认。

## 2. 入口与依赖方向

- `src/app/**`：页面、Route Handlers、Server Actions；只做解析、鉴权、调用 service、映射响应。
- `src/platform/**`：auth、db、rooms、engine、persistent、realtime、rate-limit、audit、scheduler；业务 DB 访问应留在这里。旧路由直接 import `prisma`，新代码不要模仿。
- `src/games/**`：纯游戏契约、注册表与实现；不得依赖 Next/React/Prisma/platform/app。ESLint 对 `definition.ts`、`rules/**`、`projection.ts` 强制边界并禁用 `Math.random()`/`Date.now()`。
- `src/app/site/**`：个人站只读页面；不得 import `@/platform/*`、`@prisma/*`，不接数据库/Cookie/游局认证。ESLint 尚未对 site 强制该边界（T-005），仍必须遵守。
- `src/app/studio/**`：根域 Studio 页面与 Route Handler；媒体上传在 `/studio/api/media`，必须保持 `requireStudioAdmin` + 同源校验，不要改成公开或 Server Action。
- `src/proxy.ts`：Host 路由（Next 16 用 `proxy.ts`，不是 `middleware.ts`）；`src/lib/host-routing.ts` 是纯规则。
- `src/platform/db/client.ts` 用 `@prisma/adapter-better-sqlite3`；`prisma7.config.ts` 读取 `DATABASE_URL`。
- `deploy/`、`Caddyfile`、`docker-compose.yml`：生产部署；修改前读 `docs/ops.md`（当前运维）、`deploy/README.md`（6.1–6.4 是早期模板）与 `docs/decisions/p4-hub-routing.md`。
- `tools/coop-prototype/**`：独立本地规则原型；不要接入 `src/**` 或当正式实现。
- `apps/starfall-guild/**`：独立小游戏《星渡公会》（Vite + React + 本地存档），不属于游局主应用，独立构建/部署；不要把它塞进 `src/games` 或 `platform`。游局首页推荐卡片由 `src/content/starfall-guild.ts` 和 `NEXT_PUBLIC_STARFALL_GUILD_URL` 控制。

## 3. 架构红线

- **服务器权威**：客户端只提交意图；合法性、状态、随机、计时、胜负、结算全在服务端。客户端传来的 `userId/seat/role/gameId/revision` 不可信。
- **信息隐藏**：完整 `Game.state` 永不进入 API、SSE、RSC props、HTML、日志、错误详情或生产 Source Map。每个 viewer 只通过 `project(state, viewer)` 取视图；新增视图字段必须补投影泄漏测试。
- **数据库唯一真相**：提交、状态、结算、暂停先写库再返回成功；SSE 只是通知，断线后从 DB 重新投影；进程重启必须能恢复。
- **单实例**：SSE Hub、限流器、截止调度器是进程内状态；不要引入 Redis/队列/微服务/多实例假设，除非先做 ADR 并获批准。
- **状态与随机**：state/view/event 必须 JSON 可序列化（string/number/boolean/null/array/plain object）；禁止 Date、Map、Set、BigInt、类实例、函数、undefined。游戏内用注入 seed/now；平台随机用 `crypto.randomUUID()`/`getRandomValues()`。状态结构变更提升 `stateVersion`，并提供 `migrateState` + 测试。
- **长期游戏状态机**：管理员手动 `LOCK → PREVIEW → SETTLE`；`OPEN → LOCKED → SETTLING → SETTLED`。SETTLING 只能恢复/重试，SETTLED 不能暂停；结算确定性、幂等、快照 + 审计，失败回 `LOCKED`；启动时把遗留 SETTLING 恢复为 LOCKED，不自动 apply。

## 4. 游戏契约、API 与安全

### 4.1 游戏契约（快速 / 长期分开）

- 快速游戏：`GameDefinition` + `defineGame`，注册到 `gameRegistry`；`meta.modes` 含 `"quick"`。顺序游戏实现 `act`；同时行动游戏声明 `meta.turnMode = "simultaneous"` 并实现 `resolveRound`（可以没有 `act`）。两者都是纯函数，无 IO/网络/DB，非法操作返回 `{ ok: false, error }`，不抛异常。
- 同时行动：平台 `applySimultaneousAction` 把每座位行动写入 `GameActionSubmission`（`gameId+round+seat` 唯一，`round = game.revision`），对未结算的提交只暴露 `submittedSeats`；全员提交后才调用一次 `resolveRound`，`revision+1`，把提交转成 `GameAction` 审计并清空本轮提交。重复提交 409；没有每轮自动截止，60 分钟无行动由生命周期清理取消，断线靠 DB 恢复。
- 退出/结束：`GameMeta.departurePolicy` 默认 `cancel`，2p 竞技可设 `forfeit-opponent`。`endGame()` 必须在同一事务把 Game 置 `FINISHED`，结束原因写 `outcome.endReason` / `outcome.result`；取消时 Room 置 `CLOSED`，认输/正常结束置 `FINISHED`。只改 Room 不改 Game 会让“我的对局”永久显示进行中。自动清理见 `docs/decisions/game-lifecycle.md`。
- 机器人练习：`POST /api/practice/auction` 创建真人 + `bot-auction` 的 2 人《落槌》；游戏可选实现纯函数 `botAction(state, seat, ctx)`，平台在真人提交后、结算前生成机器人行动。练习局隐藏赛后评价；清理只把真人算在线，退出按取消处理。不要给机器人建可登录账号。
- 长期游戏：`PersistentGameDefinition` + `definePersistentGame`，注册到 `persistentGameRegistry`；必须实现 `settle`（确定性）、`submissionSchema`、`cycleDefaults`；`rulesVersion` 创建时固化，结算必须使用该版本。不要把 `settle` 混进快速游戏。
- 两者都必须：`project(state, viewer)` 按 viewer 投影、`stateVersion`、JSON 可序列化；状态结构变更时提供 `migrateState` + 测试；`meta.modes` 与实际实现一致。平台层不要按 `gameType` 写 if/else，走注册表。
- 新游戏同时补 `docs/rules/<game>.md`，并在 `src/games/ui.tsx` 映射对局 UI；fixture 只由 `ENABLE_ENGINE_FIXTURE` / `ENABLE_PERSISTENT_FIXTURE` 开启，默认 false，不要开到生产。

### 4.2 API 与前端

- API 统一 `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`；全部 `Cache-Control: no-store`；写请求先用 `assertSameOrigin`；不返回堆栈、SQL、路径或内部错误。
- 外部输入用 Zod；限制 body 大小；昵称 2–16 字，聊天 ≤500 字纯文本；用户内容不做 HTML 注入。Next 16 动态路由参数是 Promise：`const { id } = await params`。
- SSE：`runtime = "nodejs"`、`dynamic = "force-dynamic"`、`X-Accel-Buffering: no`、`no-store`；只发信号/版本，不发状态或秘密；连接必须跟随权限撤销。
- 前端默认 Server Component；需要状态/事件/浏览器 API 才 `"use client"`；不在客户端做规则判断；可执行操作以服务端返回为准；不做乐观状态变更。
- 房间：FINISHED 是赛后房间，仍可聊天/离开；仅房主可 `POST /api/rooms/:code/rematch` 或关闭，禁止新成员加入和重新开局。仅房主可在 LOBBY/FINISHED 移出成员（`POST /api/rooms/:code/kick`），IN_GAME 必须走游戏内认输/取消。旧 Game 保留 URL，但 `roomCode=null`，UI 回大厅。对局中不能直接 leave/close，游戏页用 `POST /api/games/:gameId/forfeit` 认输/放弃；全员离线 90 秒或 60 分钟无行动由 instrumentation 定时器 + 内部 `/api/health` 节流清理，单人离线宽限 5 分钟，重连宽限期 2 分钟；`daily` 剧情例外：全员离线 5 分钟关闭，不按 60 分钟无行动/单玩家离线清理。
- UI：加载/空/错误/离线四态；键盘可操作；独立控件 ≥44px；375px 可完整操作；颜色不是唯一信息载体；尊重 `prefers-reduced-motion`；用 `@theme` token。移动端 `html:has(.hub-shell)` 必须是深色底；不要移除 `.hub-shell` 的 tap-highlight 关闭和 coarse 指针下隐藏 `.hub-atmosphere-grain`。T-111 只是缓解，真实 iPhone/Safari 仍待确认。
- 错误用 `AppError` / `GameRuleError` 与稳定错误码；预期玩家错误用 4xx/返回值；未预期错误记服务端日志，客户端只看通用信息。日志用 `src/lib/logger.ts` + requestId；禁止记录密码/哈希、session token、Cookie、完整 state、动作 payload、聊天正文、邮箱明文、IP 原文。
- 新接口必须复用 `platform/rate-limit`；管理端点全部限流；登录/注册/房间加入/动作/聊天/SSE 都要有上限与退避提示。

### 4.3 认证、Studio 与数据

- 认证：Better Auth 统一管理邮箱密码/匿名游客/Session；公开注册只走 `/api/auth/register` + 邀请码；`requireUser` 允许游客，`requireRegistered` 拒绝匿名，`requireAdmin` 要求 ADMIN+ACTIVE+TOTP 已验证。不要并行维护自建 Session；改认证/权限先写 ADR 并重新验收。
- 管理员 TOTP 重置只走 `npm.cmd run admin:reset-2fa -- <email>`（另有 `admin:revoke-sessions`）；`/two-factor/disable` 与旧恢复码查看端点不可公开使用。管理员页面与 API 一样要求 TOTP 已验证，不要只靠前端隐藏。TOTP 登录的 `trustDevice`（默认 30 天）只减少同一浏览器重复输入，不替代 `requireAdmin` 的服务端校验。401 是码不匹配/过期，429 是限流；手机时钟偏移最常见。
- Studio 内容库：`data/studio/{games,posts,music,media}.json` 是独立于 Prisma 的运行时真相；写入用临时文件 + atomic rename，写前 `.bak`；公开页 `force-dynamic`。改字段必须同步 `studioContentSchemas`、备份/恢复校验和测试。
- 音乐：`music.json` version 1；`sortOrder` 是唯一排序；`moment` 只显示「推荐」，不置顶；封面 URL、外链 Apple Music；站内不加载 audio/iframe。未确认删除由服务端拒绝，不要只依赖 checkbox。
- 媒体：文件 `data/media/<uuid>.<jpg|png|webp>`，索引 `data/studio/media.json`；上传走 `/studio/api/media` 原始 body（5 MiB，JPEG/PNG/WebP，禁 SVG/GIF），公开读取 `/media/:id`；删除被 Games/Music 引用时 409，旧 URL 继续有效。新增媒体字段/格式必须同步 `MediaItem` schema、公开路由和备份 manifest 的媒体白名单。
- 游局生产认证地址只用 `https://play.kacyraho.site`；Studio 用根域 `/studio/api/auth`，两套 Better Auth 实例共享 DB/secret，但 Cookie 不跨子域。`APP_URL` 必须与浏览器地址一致；生产 Cookie 必须 `Secure`、`HttpOnly`、`SameSite=Lax`，不设跨子域 Domain；根域不得访问游局 `/api`。
- `.env`、数据库、备份、`*.pem`/`*.key` 不提交；不读取、不回显、不复制私钥（含 `D:\YouJu-Secrets`）。发现泄露立即停止并报告；轮换 `BETTER_AUTH_SECRET` 会使全部 Session 失效，并要求 `admin:reset-2fa` 后重新绑定 TOTP。

## 5. 测试与 DoD

- 每个游戏至少：规则单测（分支覆盖 ≥90%）、每个 viewer 的投影泄漏测试、固定 seed 完整局模拟（快速 ≥100 局，长期 ≥10 天）、`stateVersion > 1` 的迁移测试。同时行动游戏另测：并发提交、重复 `actionId`/重复座位、未全员提交不结算、投影对提交只含 `submittedSeats`、结算后提交清空、重启后 pending 可恢复。
- 测试用明显假数据；秘密状态按最坏情况构造，再断言投影不含秘密；不为通过测试放宽断言。模拟/单测只证明规则自洽，不等于好玩；玩法迭代以真实玩家反馈为准，不要用机器人对局替代真实试玩结论。
- 事务内禁止网络、文件 IO、SSE、长计算；并发用 `revision` 条件更新 + 唯一约束，冲突重试一次后 409；提交写库成功后才发 SSE。
- 新迁移：`prisma migrate dev --name <english-kebab>`；生产只 `migrate deploy`；已提交迁移不改，修正用新迁移；新增字段优先可空/默认值。Better Auth CLI 会重写 schema；重新生成前审查 diff，不要覆盖 `role`、`status`、`isAnonymous`、`twoFactorEnabled` 等平台字段。
- DoD：规则/服务端校验/权限/投影/恢复/并发有对应测试；数据库走迁移；`npm.cmd run verify` 通过；UI 检查 375px/键盘/对比度/reduced motion；文档同步；报告区分已验证/未验证。

## 6. 部署与协作

- 双入口：`kacyraho.site` 个人站，`play.kacyraho.site` 游局；根域 `/games`、`/games/*` 永不跳 play；根域 `/api/*` 404；play `/site/*` 跳根域；未知 Host 不进入应用。只信任 Caddy 规范化后的 `Host`，不用 `X-Forwarded-Host` 选择入口；`next.config.ts` 的 `skipTrailingSlashRedirect` 必须保留。
- play 已开放；回滚/重新开放前按 `docs/verification/play-open-gates.md` 复跑独立恢复与真实反代 smoke，并逐项授权；本次记录见 `docs/verification/play-open-2026-12-05.md`。2GB VPS 不在机器上 `npm ci`/`next build`，本地构建后传输。
- 生产迁移顺序：`docker compose stop app` → `docker compose --profile tools run --rm migrate`（`migrate-deploy-safe` 先备份）→ `docker compose up -d app`。不停 app 会因 SQLite 写锁使 `prisma migrate deploy` 失败；`prisma/migrations`、迁移或备份脚本变更后要重建 `youju-tools:X.Y.Z` 并更新 `.env` 的 `YOUJU_TOOLS_IMAGE`。
- SSH/scp 偶发 `Connection closed`；scp 报错后先 `ls -lh` 确认远端文件，避免重复传输或误判失败。
- **VPS 上不要运行 `docker compose config` / `--format json`**：会把 `BETTER_AUTH_SECRET`、数据库 URL 等 env 明文输出。查状态用 `docker compose ps`、`docker inspect`、`docker exec`；必须看 env 时先脱敏。
- 生产 Caddy 预演不要直接改 bind-mount 的 `/etc/caddy/Caddyfile`：把临时配置 `docker cp` 到容器 `/tmp`，`caddy reload --config /tmp/...`；测完 reload 原 `/etc/caddy/Caddyfile`。临时 app 必须用独立 DB/volume，不能写生产库。参考 `docs/verification/play-open-gates.md`、`play-ui-preflight-production.md`。
- 生产备份：DB `db:backup` cron 03:00；Studio 内容 `/opt/youju/studio-backup.sh` cron 03:20，输出 `youju_backups/studio`。`/opt/youju/studio-tools` 是只读源码挂载，改动后从本地同步；备份脚本变更不需要重建 app。
- **版本对应**：生产镜像 `youju:X.Y.Z` 必须有同版本 Git tag `youju-X.Y.Z`，且 tag 指向实际部署的代码提交；回滚镜像也保留对应 tag。远端是 `Aknpa-Kacyraho/YouJu`，不要改成公开或强推。
- Studio E2E 按 `docs/team/E2E-GUIDE.md`：不要向所有者索要生产密码/TOTP，不在生产建临时管理员；隔离库 + 临时 ADMIN + 正常 TOTP 绑定；Server Action 要等 POST 响应，不能只等 URL。
- 协作流程见 `docs/team/PROTOCOL.md`；任务真相在 `docs/team/BOARD.md`（只放活跃任务，DONE 在 `docs/team/archive/`），会话注册在 `docs/team/sessions.json`，设计规范在 `docs/design/DESIGN-SYSTEM.md`；新窗口先读 BOARD。`/team` 默认只读状态检查，`/team-recover` 才续接下属；由全局 `team-orchestrator` skill 驱动，仓库只保留 `docs/team/` 差异。
- `.opencode/` 被 gitignore：`team/*` subagent 与本地命令不会随 clone 存在；新环境需重建，不能假设子 agent 一定可用。
- 讨论 vs 执行：分析/评审/诊断不自动改代码；明确要求实现才动手。重大决策（数据模型、认证、实时方案、部署形态、游戏规则、平台契约）先提案等确认。不擅自扩大范围；不静默修改已确认规则；不新增运行时依赖（先说明用途、替代方案、体积/维护风险并获确认）。
- 不自动 commit/push；提交信息用 Conventional Commits；提交前 `npm.cmd run verify`。交付报告写清：改动、原因、影响范围、验证命令/结果、未验证部分、风险，以及是否涉及迁移/权限/投影/规则。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
