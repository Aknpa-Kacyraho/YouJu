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
| `npm.cmd run build` | 生产构建（先生成 Prisma Client） |
| `npm.cmd start` | 运行生产构建 |
| `npm.cmd run lint` | ESLint |
| `npm.cmd run typecheck` | TypeScript |
| `npm.cmd run test` | Vitest |
| `npm.cmd run verify` | lint + typecheck + test + build |
| `npm.cmd run db:migrate` | 开发迁移 |
| `npm.cmd run db:deploy` | 部署迁移 |
| `npm.cmd run db:verify` | 验证 SQLite JSON 读写 |

## 文档

- `PROJECT_PLAN.md`：范围、阶段、验收、决策
- `ARCHITECTURE.md`：架构、目录、数据模型、接口、安全、运维
- `AGENTS.md`：开发规范与完成定义
- `docs/verification/p0.md`：P0 技术验证记录
- `docs/verification/p1-better-auth-spike.md`：P1 Better Auth Spike 报告
- `docs/verification/p1-acceptance.md`：P1 正式认证验收报告
- `docs/ops.md`：Session/Secret/备份/部署安全手册

## 环境

- Node.js 26 LTS（见 `.nvmrc`）
- SQLite 文件位于 `data/`（不提交）
- 复制 `.env.example` 为 `.env` 后使用
- 认证需要 `BETTER_AUTH_SECRET`（至少 32 字节随机值）；本地可用 `openssl rand -base64 32` 生成，切勿提交
- `APP_URL` 必须与浏览器访问地址一致（Better Auth 的 baseURL 与 Origin 校验依赖它）

## P1 状态

**P1 认证与房间子阶段已完成**：
- 认证报告：`docs/verification/p1-acceptance.md`
- 房间报告：`docs/verification/p1-rooms-acceptance.md`
- UI 验收：`docs/verification/p1-ui-acceptance.md`（功能通过；真实 1280/375 视口建议负责人复核）
- P2-A 契约层已完成；房间→游戏生命周期提案：`docs/decisions/p2-room-game-lifecycle.md`（待确认）

Session 策略采用方案 A（Better Auth 默认存储 + 7 天 + 权限/备份/撤销补偿）；P4 部署前必须完成 HTTPS/Secure/TOTP/备份加密验证。

管理员初始化：

```powershell
$env:ADMIN_PASSWORD="至少10位密码"
npm.cmd run admin:create -- admin@example.com "管理员昵称"
```
