# platform 长期记忆

> 只写长期有效的事实、决策、坑；过程流水写 `STATUS.md`。
> 最后更新：2026-11-28（T-074 2p《共谋》多人安全专项）；最后复核：2026-12-02（迁移，内容未重写）

## 已确认事实

- Next 16.4.6；Host 路由入口是 `src/proxy.ts`（不是 `middleware.ts`），纯规则在 `src/lib/host-routing.ts`。
- 动态路由参数是 Promise：`const { id } = await params`。
- `output: "standalone"`；生产启动用 `npm start`（`scripts/start-standalone.mjs`），**不要用 `next start`**。
- Prisma 7.10.1，生成到 `src/generated/prisma`；`src/platform/db/client.ts` 用 `@prisma/adapter-better-sqlite3`；不要从 `@prisma/client` 默认导入。
- `prisma7.config.ts` 只负责 CLI 配置并读取 `DATABASE_URL`。
- 业务 DB 访问应留在 `src/platform`。现有例外 4 处：`auth/register`、`admin/users/[id]/role`、`admin/users/[id]/status`、`admin/users/[id]/sessions/revoke` 直接 import `prisma`，新代码不要模仿。
- Better Auth 1.7.27 统一管理邮箱密码、匿名游客、Session Cookie；公开注册只走 `/api/auth/register` + 有效邀请码。
- `requireUser` 允许游客；`requireRegistered` 拒绝匿名；`requireAdmin` 要求 `role=ADMIN`、`status=ACTIVE`、`twoFactorEnabled=true`，且存在 `verified=true` 的 `TwoFactor` 行。
- 所有 18 个管理处理函数均 `requireAdmin` + rate limit；管理 mutation 有同源校验。
- 限流是进程内内存，按用户 ID；单实例假设。
- 封禁必须立即撤销 Session 和已建立 SSE；`getCurrentSession` 每次从 DB 读 role/status。
- SSE Hub listener 记录 `sessionId`；`subscribe(room/game, userId, sessionId, listener, close)`；`disconnectSession(s)` 按 Session 精确断连，封禁仍用 `disconnectUserEverywhere`。
- 统一撤销 service 在 `src/platform/auth/session-revocation.ts`：`revokeUserSessions` / `revokeAllSessions` / `revokeOtherSessions`；事务内 findMany→deleteMany（可选审计），提交后才断 Hub；4 个入口已接入。
- SSE 建连固定为 `subscribe → 二次校验 → ready`；二次校验在 `src/platform/realtime/stream-access.ts` 重查 Session/User ACTIVE、成员/玩家、终态。失败 unsubscribe + close 不发 ready；终态先 unsubscribe 再 ready + 终态事件；ready 前检查 `closed`。DB 查询异常重试一次后降级放行，不当作撤权。
- A4 在 ready 成功后启动 60 秒 Session 续验：只查 `Session` 存在/expiresAt/User ACTIVE；失效按 sessionId 精确断连；单次 DB 失败跳过，连续 3 次关闭。15s ping 不变；不查成员/玩家。
- 500 连接约 1000 个 timer、8.33 次 DB 查询/秒；`checkSessionForStream` 全局最多 10 并发。正常撤销/过期最迟约下一次 60s 检查；DB 持续不可用约 180s 关闭；不能把 60s 当严格上界。
- A5 包装 HTTP `/sign-out`：请求前取 sessionId；Better Auth `response.ok` 后 `revokeSessionById` 精确断连；失败/重复/无效不提前断连；响应原样返回。CLI/自然过期仍靠 60s 心跳（非即时）。
- HTTP Session 删除唯一例外是 `admin/users/[id]/status` 封禁（全删 + `disconnectUserEverywhere`）；CLI `create-admin` / `revoke-all-sessions` / `reset-admin-2fa` 与 Better Auth 内部为例外。
- T-028 完成 A1+A2+A3+A4+A5；P4-2 已完成并通过 A1–A5 撤销链路重新验收（认证/权限/SSE 撤销范围冻结）；T-038 为已批准的有限例外。
- SSE：`runtime = "nodejs"`、`dynamic = "force-dynamic"`、`X-Accel-Buffering: no`、`no-store`；只发信号/版本，不发状态或秘密。
- API 统一 `{ ok: true, data }` / `{ ok: false, error: { code, message, details? } }`，全部 `Cache-Control: no-store`；外部输入用 Zod；限制 body 大小。
- 测试用 `data/test.db`；`tests/global-setup.ts` 每次运行前删除并 `prisma migrate deploy`。
- 开发库 `data/youju.db` 已于 2026-11-28 升级到 10 条 migration（schema up to date）；跑 `npm.cmd run dev` 前仍可先 `npm.cmd run db:migrate` 检查新迁移。不要删开发库。
- `db:deploy` 先备份再迁移；`db:deploy:raw` 只用于可丢弃库。
- `/api/health` 现含 DB SELECT 1、migration applied/latest/unfinished、settling active/stale（stale 5 分钟或 settleStartedAt 为空）；DB/迁移失败/未完成/关键表缺失 503，stale 200 degraded；只读。Caddy 根域/play health 仍 404。
- `scripts/sse-5-connection-check.mjs` 仅 loopback：2 游客 + 2 房间、5 连接、第 3 条 429、ping、重连；JSON 输出；使用临时库/独立进程，会消耗本地限流。脚本断言 `content-type` 含 `text/event-stream`；ready 失败时 abort+cancel，未 ready 连接不进入清理数组。
- P4-3 P0 已新增零依赖 `src/lib/logger.ts`：JSON/`LOG_LEVEL`/允许列表/denylist/值级脱敏/`safeError`；`src/lib/request-id.ts` + `proxy.ts` 注入 `x-request-id`（默认覆盖客户端值）。15 处计划日志与 A2–A5 新增服务端日志已迁移；仅客户端 `error.tsx` 与 logger 自身保留 `console.error`。
- requestId 只在有请求上下文时记录；apiError 支持可选 context 但 P0 路由未传，P1 wrapper 再补。引擎/create-game/settle/service 无请求上下文。
- P4-3 P1 阶段一（health + SSE 5 连接脚本）已完成；阶段二 auth（10 文件/11 handler）、admin（12/18 handler）、rooms（6 mutation）、games（仅 actions/submissions POST）已完成；P2（告警/轮转/ALS）未做，P1 冻结待总设计师宣布。
- `src/lib/with-api-logging.ts` 只记 `http_request` 摘要；不读 body/不重建 Response，Set-Cookie/stream 原样；4xx warn/5xx error；未捕获异常交给 apiError 记一次详情。`apiError` 的 requestId 现由 wrapper 补齐（auth/admin/rooms 已覆盖）。
- T-038 后 guest 昵称更新路径：复制原始 `request.headers`，仅用 `signInAnonymous` 的 `Set-Cookie` 覆盖 `cookie`，`updateUser` 失败最多重试一次。成功 `nameUpdated:true`；两次失败仍 200（Session 有效），`nameUpdated:false`，`user.name` 用 `auth.api.getSession` 读 DB 实际名，读不到回退 signIn 初始名，绝不回退提交昵称。失败日志只允许 `cookieName`/`cookiePresent`/`appHost`/`appVersion`/`count`/`reason` + `safeError`，禁止 Cookie 值/长度、请求头、IP、邮箱、昵称。
- logger 的 `LogFields` 已含 `cookieName`、`cookiePresent`(boolean)、`appHost`、`appVersion`；boolean 字段需加入 `BOOLEAN_FIELDS` 才会输出。
- Better Auth anonymous 插件在已有有效匿名 Session 时再次 `signInAnonymous` 返回 400 `ANONYMOUS_USERS_CANNOT_SIGN_IN_AGAIN_ANONYMOUSLY`；guest route 原样透传，不当作昵称更新失败。
- admin 跳过 6 个 handler：admin games GET、game 详情 GET、invites GET/POST、invites/[id] GET/revoke；4 个只读 + 2 个已有 `INVITE_*` Audit 的低影响 mutation。
- rooms 跳过 `GET /rooms/[code]`、`GET /rooms/[code]/messages`、SSE stream；SSE 用既有 sse_* 生命周期日志，不套 HTTP 完成摘要。
- games 只包装 actions/submissions POST；`GET /api/games`、game detail、history、submissions GET、SSE 均跳过。
- Docker `json-file` 已设 `max-size: 10m`、`max-file: 3`；主机备份日志无 logrotate；Caddy 访问日志未启用。
- T-062 rematch：`POST /api/rooms/[code]/rematch` 房主 only；成功 `{gameId, roomCode, roomVersion}`；复用旧局 gameType/config 与当前 RoomMember 座位；新 seed；旧 Game 保留 FINISHED；无 schema 变更。
- rematch 事务统一在 `src/platform/engine/room-game.ts`：`createRoomGameInTransaction` 负责 Game/GamePlayer + Room 条件更新；start 与 rematch 共用，start 行为不变。
- rematch 条件更新 `FINISHED + oldGameId + version → IN_GAME + newGameId + version+1`；并发只允许一次成功，第二个 409；事务失败回滚无孤儿。
- rematch 错误：非房主 403；LOBBY/旧局未结束/数据异常 `CONFLICT` 409；IN_GAME `ROOM_IN_GAME` 409；CLOSED `ROOM_CLOSED` 409；人数 `VALIDATION_FAILED` 422；限流 429（5/分钟/用户/规范化房间码）。
- `RoomEvent.data` 新增可选 `gameId`；rematch 成功后 `room.updated` 带 `status=IN_GAME`、version、新 gameId。
- 无 schema 下 Room 只能指向当前 Game，旧 Game 失去 Room 反向关系：`GET /api/games/<旧局>` 可访问但 `roomCode=null`，旧局页“返回房间”落到 `/rooms`；如要保留需另立历史关联方案。
- T-067 专项矩阵：`tests/integration/rematch-permission-matrix.test.ts` 11 项；未发现 rematch 权限漏洞，未改业务代码。
- rematch 权限已确认：房主只认 DB `Room.hostId`；房主转移后旧房主 403；非成员读新旧局 403；rematch 后 IN_GAME 的 join/leave/close 仍拒绝。
- rematch 撤销已确认：`revokeUserSessions` 或 `user.status=SUSPENDED` 后 rematch/GET room/GET game 均 401；同房间其他成员 Session 不受影响。
- rematch 限流 429 发生在 service 前，不写 Game/Room；日志仅 `http_request` 摘要，不含 state/payload/chat/seed/房间名。

## 架构决策

- 单实例：SSE Hub、限流器、截止调度器是进程内状态。
- 数据库是唯一真相；提交/状态/结算/暂停先写库再返回成功。
- 长期游戏：`OPEN → LOCKED → SETTLING → SETTLED`；SETTLING 只能恢复/重试，不能暂停；启动时把遗留 SETTLING 恢复为 LOCKED，不自动 apply。
- 房间：`LOBBY → IN_GAME → FINISHED → CLOSED`，以及 `LOBBY → CLOSED`；`FINISHED` 仅房主可 rematch 回 `IN_GAME`（同房间新局）；8 位 Crockford Base32 房间码。
- 并发用 `revision` 条件更新 + 唯一约束；冲突重试一次后 409。
- P4-2 认证/权限/TOTP/限流已冻结，并通过 A1–A5 重新验收；T-038 是经批准的 guest 昵称有限例外，改动后需重新跑认证回归。
- Session 撤销只在事务提交后断 Hub；事务内不调用 Hub；Hub 断连失败不回滚删除。

## 踩过的坑

- Windows PowerShell 禁止 `npm.ps1`；用 `npm.cmd` / `npx.cmd`。
- 不要在 vitest 运行时并发访问 `test.db`（可能正被删除/重建）。
- 事务内禁止网络、文件 IO、SSE、长计算。
- Better Auth CLI 会重写 schema；重新生成前审查 diff，别覆盖 `role/status/isAnonymous/twoFactorEnabled`。
- `skipTrailingSlashRedirect` 必须保留；改它要回归两个域名。

## 待验证 / 未完成

- T-062/T-067 rematch：专项权限矩阵已补（T-067，11/11）；全量 verify/build、浏览器验收、完整 P4-2 重验未做。
- P4-1 生产备份、recipient 配置、独立恢复未验收，冻结中。
- P4-3 P0/P1 已完成并冻结（logger/requestId/health/SSE 5 连接脚本/31 handler）；P2（告警/logrotate/飞书/Caddy 日志/ALS）暂缓。
- P4-4 play 反代/SSE/重启验证未做。

## 变更记录

- 2026-11-26 初始化。
- 2026-11-26 T-028 A1+A2：Hub 增加 sessionId/精确断连；新增统一撤销 service 并接入 4 入口；A3/A4/A5 未做，P4-2 待重新验收。
- 2026-11-26 T-028 A3：SSE 建连改为 subscribe → 二次校验 → ready；新增 stream-access；房间/QUICK/PERSISTENT 覆盖，A4/A5 未做，P4-2 待重新验收。
- 2026-11-26 T-028 A4：ready 后 60s Session 心跳续验；10 并发上限、3 次失败关闭、按 sessionId 精确断连；A5/T-029 未做，P4-2 待重新验收。
- 2026-11-26 T-028 A5：HTTP sign-out 成功后按 sessionId 精确断连；新增 revokeSessionById；7 项测试、全量 40/228；P4-2 最终验收待做。
- 2026-11-26 T-029 P0：零依赖 logger + requestId；15 处计划日志与 12 处额外服务端日志迁移；全量 44/242；P1/P2 未做。
- 2026-11-26 T-034 P1 阶段一：health 增加 migration/SETTLING/延迟/warnings；新增 SSE 5 连接脚本；全量 45/248；阶段二/P2 未做。
- 2026-11-26 T-035 P1 阶段二 auth：with-api-logging 包装 10 文件/11 handler；全量 47/254；admin/rooms/games 与 P2 未做。
- 2026-11-26 T-035 P1 阶段二 admin：选择性包装 12/18 handler；跳过 6 个并说明；全量 48/256；rooms/games 与 P2 未做。
- 2026-11-26 T-035 P1 阶段二 rooms：包装 6 个 mutation；只读/SSE 跳过；全量 49/258；games 与 P2 未做。
- 2026-11-26 T-035 P1 阶段二 games：仅 actions/submissions POST；全量 50/260；P1 冻结待总设计师宣布。
- 2026-11-27 T-038：guest 昵称更新改为原始请求头 + 新 Cookie、最多重试一次；成功/失败 `nameUpdated` 语义；有限诊断日志；新增 `/guest-name-update` 7 项、logger 2 项；全量 51/272；未 commit/部署。
- 2026-11-27 T-038 验收补丁：失败响应无条件使用 `resolvedName`（getSession 实际 DB 名），修复 payload 自带 name 时跳过实际名的问题；新增第 8 项精确测试；全量 51/273。
- 2026-11-27 T-062：rematch API + 共用开局事务 helper；9/9 定向 + 18/18 回归；lint/typecheck 通过；未跑全量 verify/build；无 schema、未部署/commit。
- 2026-11-27 T-067：rematch 专项权限矩阵 11/11；与 T-062 联跑 20/20；现有 P4-2 矩阵 sanity 4/4；未发现漏洞、未改业务代码；未跑全量 verify/build、未部署/commit。
- 2026-11-28 T-074：2p《共谋》多人安全专项 4/4；旁观者 403、伪造 actor 忽略、错回合/他人线索拒绝、重复 actionId 幂等与冲突、并发只落一条、Session 撤销后 view/action/stream 401、结束态 409、1/3 人 422；全量 verify 56/308；未改 platform 业务代码；证据 `docs/verification/t-074-coop-multiplayer-security.md`。
- 2026-11-28 T-075 本地部分：在旧开发库副本上按序应用 `p3_3_snapshot_attempt_identity`、`p4_2_3_admin_totp`、`feedback_entry`；代表 user/Game/GameSnapshot 数据保留，旧唯一索引替换为新唯一索引，`Feedback` 表/索引可用，基线恢复回旧 schema 且数据完整；新增 `/api/feedback` + `/api/admin/feedback` + `Feedback` 表，3/3 集成测试；证据 `docs/verification/t-075-local-migration-compatibility.md`、`t-075-feedback-entry.md`。T-075 本地部分 DONE；T-076 生产门禁（P4-1/生产 migration/上线）BLOCKED。未连 VPS、未执行生产 migration。
- 2026-11-28 T-076 A-D：VPS 审计；BACKUP_AGE_RECIPIENT 配置；真实 age 备份 9987B + 离线副本 `D:\YouJu-Backups` 校验一致；WSL2 独立恢复 20 表/8 migrations；生产停 app 后应用 `p4_2_3_admin_totp` + `feedback_entry` 到 10 migrations；app 0.1.1 healthy；daily 03:15 备份 cron + logrotate；tools 0.1.2 修复 staging `-shm/-wal` 残留。E BLOCKED：生产管理员 TOTP 未绑定，play 仍 404。证据 `t-076-production-cutover-20261128.md`。
