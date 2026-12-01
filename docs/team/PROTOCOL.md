# 游局多 Agent 协作协议

> 适用：1 名总设计师 + 4 名长期下属（platform / rules / ui 个人站 / play 游局）。
> 本文件是流程权威；角色边界见各自 `CHARTER.md`，长期知识见 `MEMORY.md`，任务状态见 `BOARD.md`。
> **会话不是记忆，文件才是。任何结论没写进文件，就等于没发生。**

## 1. 角色与所有权

| 角色 | Agent ID | 所有权 |
|---|---|---|
| 总设计师 | 当前主会话（build） | 设计规范、跨产品一致性、拆单、仲裁、验收、对外报告；不直接改 UI 代码 |
| platform | `team/platform` | `src/platform/**`、`prisma/**`、`src/app/api/**`、`scripts/**`（DB/运维） |
| rules | `team/rules` | `src/games/**`（除 `ui/**`）、`docs/rules/**`、游戏逻辑测试 |
| ui | `team/ui` | **个人站 UI**：`src/app/site/**`、`src/components/hub/**`、`src/app/site/hub.css` |
| play | `team/play` | **游局 UI**：`src/app/page.tsx`、`enter/rooms/games/register/admin`、`src/components/auth|rooms|admin/**`、`src/games/**/ui/**`、`src/app/globals.css`（需批准） |

总设计师不直接写业务代码（救火除外，事后补记）；下属不做跨层决策，不猜规则。

## 2. 目录

```
docs/team/
  PROTOCOL.md        本文件
  BOARD.md           唯一任务真相
  sessions.json      下属 sessionID 注册表（总设计师独占写）
  ARCHITECT.md       总设计师章程
  platform/          CHARTER.md  MEMORY.md  STATUS.md
  rules/             CHARTER.md  MEMORY.md  STATUS.md
  ui/                CHARTER.md  MEMORY.md  STATUS.md
  play/              CHARTER.md  MEMORY.md  STATUS.md
  locks/             协作锁（test.lock / verify.lock）
```

跨产品设计规范：`docs/design/DESIGN-SYSTEM.md`。

## 3. 任务生命周期

`TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`。

- 总设计师在 `BOARD.md` 写任务卡：ID、目标、验收标准、所有权、禁止事项、依赖。
- 下属领任务：卡移到 DOING，填 owner 与开始时间。
- 完成后：结果写 `STATUS.md`，卡移到 REVIEW，附验证命令与结果。
- 总设计师验收：通过 → DONE；不通过 → 退回 DOING 并写原因。
- 阻塞：卡移到 BLOCKED，写清缺什么、需要谁决策；**不要静默等待**。

## 4. 派活模板（总设计师 → 下属）

每次派活必须包含六项：

1. **任务 ID 与目标**（一句话，可验收）
2. **所有权范围**（允许改哪些路径）
3. **验收标准**（可执行的检查，不写“做好点”）
4. **禁止事项**（不要碰的路径/命令）
5. **上下文入口**（读哪几个文件，不让它猜）
6. **汇报格式**（改了什么/验证结果/风险/下一步）

## 5. 汇报模板（下属 → 总设计师）

```
[任务 ID] 状态：DONE / BLOCKED / NEEDS-REVIEW
- 改了什么（文件 + 一句话）
- 为什么这么做（关键决策）
- 验证：命令 + 结果（通过 / 失败 / 未跑）
- 风险 / 未验证
- 下一步建议
```

## 6. 记忆纪律（硬性）

**开工三读**：

1. 本角色 `CHARTER.md`
2. 本角色 `MEMORY.md`
3. `BOARD.md` 中属于自己的任务

**收工三写**：

1. `STATUS.md`：当前进度、下一步、阻塞
2. `MEMORY.md`：只写长期有效的事实/决策/坑，不写过程流水
3. `BOARD.md`：任务状态与验收证据

**压缩**：`MEMORY.md` 超过 200 行或完成 3 个任务后，把过时内容移到 `MEMORY.archive.md`，只保留“当前有效结论”。

**恢复**：sessionID 丢失、换模型、被 compaction 后，不重建人格——先读三件套，再在 `STATUS.md` 写“已恢复，当前任务 X”。

## 7. 文件所有权与冲突

- 只改自己所有权内的文件；跨层改动先在 `BOARD.md` 提“跨层申请”，由总设计师拆单。
- **共享文件由总设计师改或批准**：`AGENTS.md`、`package.json`、`prisma/schema.prisma`、`next.config.ts`、`docker-compose.yml`、`Caddyfile`、`docs/decisions/**`、`docs/design/**`、`src/app/layout.tsx`。
- `src/app/globals.css` 由 `team/play` 日常维护，改动需总设计师批准（影响两个产品的基础层）。
- **`BOARD.md` 是共享文件**：串行任务可由下属直接更新自己那行；并行任务时由总设计师统一写入，下属在汇报里提交状态变更，避免并发覆盖。
- 同一文件同一时刻只能一个人改；发现别人正在改，停下并在 BOARD 记冲突。
- **测试互斥**：vitest 每次运行会删除并重建 `data/test.db`，同一时刻只允许一个进程跑测试。
  - 跑之前创建 `docs/team/locks/test.lock`（写入角色 + 时间），跑完删除。
  - 拿不到锁就等，或改跑 `lint` / `typecheck`。
  - `npm run verify` 同样需要锁。

## 8. 禁止事项（所有下属）

- `git commit` / `push` / `tag` / `reset --hard` / `clean`
- 部署、SSH/SCP、连接生产、修改生产配置
- `npm run db:deploy` / `db:deploy:raw` / `db:restore` / `admin:*`
- `prisma migrate reset` / `prisma db push`
- 删除 `data/`、`backups/`、迁移文件
- 读取或回显 `.env`、密钥、`D:\YouJu-Secrets`
- 修改已冻结范围（P4-2 认证/权限/TOTP/限流）而不先报告
- 为通过测试放宽断言；静默改规则
- 自动 commit

## 9. 总设计师的恢复流程

新窗口或被压缩后：

1. 读 `BOARD.md`、`sessions.json`、`ARCHITECT.md`
2. 读各下属 `STATUS.md`（只看状态，不读全量 MEMORY）
3. 用 `sessions.json` 里的 sessionID 续接；失败则新建会话，让它先读三件套
4. 在 `BOARD.md` 记一条“总设计师恢复”

## 10. 按需加人

团队规模不是固定 4 人。满足以下任一条件才加：

- 现有下属长期排队（同一角色 ≥2 个任务等待）；
- 出现新的稳定领域，且与现有所有权不重叠（如 E2E/视觉回归、内容/文案、运维）；
- 跨项目复用，且项目规则可以隔离。

加人流程：

1. 先写边界：角色、所有权、明确不碰、验收标准。
2. 建 `docs/team/<role>/CHARTER.md`、`MEMORY.md`、`STATUS.md`。
3. 建 `.opencode/agents/team/<role>.md`。
4. 登记 `sessions.json`，更新 PROTOCOL 角色表、`AGENTS.md`、`DESIGN-SYSTEM.md` 文件所有权。
5. 入职任务：读三件套 + 复述边界 + 盘点现状，不改代码。
6. 先以临时任务验证，稳定后再转长期。

不加的情况：一次性任务、领域不稳定、会与现有角色抢同一文件。

建议上限 4–6 个长期下属；再多，调度和上下文成本会超过收益。

## 11. 通用 skill（已落地）

通用部分已抽成全局 skill `team-orchestrator`，仓库 <https://github.com/Aknpa-Kacyraho/team-orchestrator>，安装位置 `~/.config/opencode/skills/team-orchestrator/`：

- `SKILL.md`：何时用、恢复流程、派活/验收、记忆纪律、加人规则。
- `templates/`：PROTOCOL / CHARTER / MEMORY / STATUS / BOARD / sessions.json。
- `scripts/team-check.mjs`：只读一致性检查（`node scripts/team-check.mjs <项目根目录>`）。
- `/team`：全局命令 `~/.config/opencode/commands/team.md`，加载 skill 后按本仓库协议恢复。

分层原则：

- 通用：协议、记忆纪律、恢复流程、加人规则。
- 项目特定：目录所有权、红线、验收命令、产品设计规范、权限与 git/部署流程。

**本文件仍是本项目权威**；与 skill 冲突时以本文件为准。不要把游局/个人站规则写回通用 skill。
