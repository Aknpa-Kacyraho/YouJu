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

## 2. 权威边界（硬性）

| 文件 | 唯一职责 | 谁写 |
|---|---|---|
| `BOARD.md` | 活跃任务：ID、目标、Owner、状态、验收标准、证据、依赖 | 总设计师 |
| `archive/YYYY-MM.md` | 已完成/取消任务，一行一条 | 总设计师 |
| `sessions.json` | 角色、agent ID、sessionID、注册/最后确认日期 | 总设计师 |
| `<role>/STATUS.md` | 角色最近一次汇报快照，**不拥有任务状态** | 对应角色 |
| `<role>/MEMORY.md` | 长期知识，不写任务流水 | 对应角色 |
| `HANDOFF.md` | 总设计师当前交接点 | 总设计师 |
| `RECOVERY.log.md` | 只记异常与人工修复 | 总设计师 |

- 任务状态只以 `BOARD.md`（或归档）为准。STATUS 与 BOARD 冲突时，先报告，不自动改 BOARD。
- 下属**不得直接改** `BOARD.md`；汇报结果、证据、建议状态，由总设计师验收后写入。
- 任务 ID 全局唯一，定义只能出现一次。正文引用不算定义。

## 3. 目录

```text
docs/team/
  PROTOCOL.md        本文件
  BOARD.md           活跃任务唯一真相
  archive/YYYY-MM.md 已完成/取消任务
  sessions.json      角色与 sessionID 注册表
  ARCHITECT.md       总设计师章程
  HANDOFF.md         总设计师当前交接点
  RECOVERY.log.md    异常恢复日志（append-only）
  platform/          CHARTER.md  MEMORY.md  STATUS.md  STATUS.archive.md
  rules/             CHARTER.md  MEMORY.md  STATUS.md  STATUS.archive.md
  ui/                CHARTER.md  MEMORY.md  STATUS.md  STATUS.archive.md
  play/              CHARTER.md  MEMORY.md  STATUS.md  STATUS.archive.md
  locks/             协作锁（test.lock / verify.lock）
  migration/         一次性迁移快照，不参与日常检查
```

跨产品设计规范：`docs/design/DESIGN-SYSTEM.md`。

> 兼容说明：通用 skill 也支持 `roles/<role>/` 布局；本项目沿用现有的 `<role>/`，避免历史证据链接失效。

## 4. 任务生命周期

`TODO → DOING → REVIEW → DONE`，任一环节可 `BLOCKED`；取消用 `CANCELLED`。

- 总设计师在 `BOARD.md` 写任务卡：ID、目标、验收标准、所有权、禁止事项、依赖。
- 下属领任务：在汇报中确认；总设计师把卡移到 `DOING`。
- 完成后：结果写 `STATUS.md`/`reports/`，总设计师把卡移到 `REVIEW`，附证据。
- 总设计师验收：通过 → 移入 `archive/YYYY-MM.md`；不通过 → 退回 `DOING` 并写原因。
- 阻塞：卡留在 `BLOCKED`，写清缺什么、需要谁决策；**不要静默等待**。

BOARD 列固定：

```md
| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |
```

单元格不换行；不写未转义的 `|`；多段内容放 `reports/T-xxx.md`。

## 5. 派活模板（总设计师 → 下属）

每次派活必须包含：

1. **任务 ID 与目标**（一句话，可验收）
2. **所有权范围**（允许改哪些路径）
3. **验收标准**（可执行的检查，不写“做好点”）
4. **禁止事项**（不要碰的路径/命令）
5. **上下文入口**（读哪几个文件，不让它猜）
6. **已定决策 / 不要重开的问题 / 失败尝试**（避免下属重复隐性决策）
7. **汇报格式**（改了什么/验证结果/风险/下一步）

一个任务一个下属。文件所有权重叠时先拆单，不要让两个人同时改同一文件。

## 6. 汇报模板（下属 → 总设计师）

报告文件头固定：

```md
task_id: T-xxx
reported_by: platform | rules | ui | play
reported_at: YYYY-MM-DDTHH:mm:ss+08:00
based_on_status: DOING | REVIEW | BLOCKED
```

```text
[任务 ID] 状态：DONE / BLOCKED / NEEDS-REVIEW
- 改了什么（文件 + 一句话）
- 为什么这么做（关键决策）
- 验证：命令 + 结果（通过 / 失败 / 未跑）
- 风险 / 未验证
- 当前执行中的长操作：无 / 命令 + 是否可安全重试
- 下一步建议
```

`based_on_status` 与当前 BOARD 状态不一致时，总设计师必须重新核实，不能直接应用旧汇报。

## 7. 记忆纪律

**开工三读**：

1. 本角色 `CHARTER.md`
2. 本角色 `MEMORY.md`（只看相关章节）
3. `BOARD.md` 中属于自己的任务

**收工两项必做**：

1. 提交任务报告与验证证据（`STATUS.md` 固定头 + 可选 `reports/`）。
2. 总设计师更新 `BOARD.md`（或归档）。

**条件触发**：只有产生可复用的长期知识时，才更新 `MEMORY.md`；不要把任务流水写进 MEMORY。

**STATUS**：固定头 + 最近完成 3 条；旧流水已迁入 `STATUS.archive.md`，只在追溯时读。

**MEMORY**：稳定事实写来源；易变事实写「来源 + 最后验证日期 + 失效条件」；推翻旧结论用 `superseded by`，不静默删除。

**容量**：`MEMORY.md` ≤ 200 行、≤ 16 KB、单行 ≤ 500 字符；`BOARD.md` ≤ 16 KB、活跃任务建议 ≤ 15 张。超限是 WARNING，不阻塞，但要排期压缩。

## 8. 文件所有权与冲突

- 只改自己所有权内的文件；跨层改动先在汇报中向总设计师提“跨层申请”，由其拆单。
- **共享文件由总设计师改或批准**：`AGENTS.md`、`package.json`、`prisma/schema.prisma`、`next.config.ts`、`docker-compose.yml`、`Caddyfile`、`docs/decisions/**`、`docs/design/**`、`src/app/layout.tsx`。
- `src/app/globals.css` 由 `team/play` 日常维护，改动需总设计师批准（影响两个产品的基础层）。
- **`BOARD.md` 由总设计师独占写**：下属在汇报里提交状态变更与证据，不直接改。
- 同一文件同一时刻只能一个人改；发现别人正在改，停下并在汇报中记录冲突，由总设计师写入 BOARD。
- **测试互斥**：vitest 每次运行会删除并重建 `data/test.db`，同一时刻只允许一个进程跑测试。
  - 跑之前创建 `docs/team/locks/test.lock`（写入角色 + 时间），跑完删除。
  - 拿不到锁就等，或改跑 `lint` / `typecheck`。
  - `npm run verify` 同样需要锁。

## 9. 禁止事项（所有下属）

- `git commit` / `push` / `tag` / `reset --hard` / `clean`
- 部署、SSH/SCP、连接生产、修改生产配置
- `npm run db:deploy` / `db:deploy:raw` / `db:restore` / `admin:*`
- `prisma migrate reset` / `prisma db push`
- 删除 `data/`、`backups/`、迁移文件
- 读取或回显 `.env`、密钥、`D:\YouJu-Secrets`
- 修改已冻结范围（P4-2 认证/权限/TOTP/限流）而不先报告
- 为通过测试放宽断言；静默改规则
- 自动 commit

## 10. 恢复流程

三种入口，默认最轻：

### `/team` — 状态检查（默认）

1. 读 `BOARD.md`、各角色 `STATUS.md` 固定头、`sessions.json`、`ARCHITECT.md` / `HANDOFF.md`。
2. 运行 `node <skill>/scripts/team-check.mjs <项目根目录>`。
3. 汇报：活跃任务、阻塞、状态冲突、在线风险、需要用户决策的事项；末尾固定说明“本次为只读检查，未唤醒或联系任何下属；需要续接用 `/team-recover`”。
4. **不 ping、不改文件、不跑测试、不 commit。**

检查器输出 `ERROR` / `WARNING` / `INFO`；`INFO` 是合法阻塞链（如 BLOCKED 任务的依赖未完成），不要求清零。`--strict` 只让 WARNING 失败。

### `/team-check` — 轻量检查

只读 `BOARD.md`、`archive/`、`sessions.json`，跑结构检查；不读 STATUS、不 ping、不负责会话恢复，也不保证 STATUS 与 BOARD 一致。

### `/team-recover` — 完整恢复

只在需要继续执行中的任务、父会话上下文丢失、或用户明确要求时使用：

1. 读权威状态（不读全量 MEMORY、不读 archive）。
2. 跑检查器，列出不一致。
3. 只 ping `DOING` / `BLOCKED` 和必要的 `REVIEW` owner；`TODO` 不 ping。
4. ping 严格只读：只报告当前任务、最近产出、阻塞、未完成的长操作；不执行任务、不改文件、不重试命令。
5. 可并行 ping；单个超时先标 `UNRESPONSIVE`，二次确认仍失败才 `SUSPECTED_LOST`；不要因一次失败丢掉 sessionID。
6. 续接成功不写日志；只有失联/替换/状态冲突/人工修复才写 `RECOVERY.log.md`。
7. 汇报固定格式：在线/未响应/疑似失联、活跃任务、阻塞、风险、需要用户决策。

## 11. 按需加人 / 减人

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

退休：停止派新任务 → 确认没有 `DOING` 和未完成长操作 → 从活跃板移除并保留历史 → 标 `retired`。不加的情况：一次性任务、领域不稳定、会与现有角色抢同一文件。建议上限 4–6 个长期下属。

## 12. 通用 skill 边界

通用协议、模板与恢复流程在全局 skill `team-orchestrator`（v2.0.1），仓库 <https://github.com/Aknpa-Kacyraho/team-orchestrator>，安装位置 `~/.config/opencode/skills/team-orchestrator/`：

- `SKILL.md`：权威边界、三种入口、派活/验收、记忆纪律、加人规则。
- `references/OPERATIONS.md`：表格格式、字段定义、检查器规则、迁移步骤。
- `templates/`：PROTOCOL / BOARD / archive/YYYY-MM / STATUS / sessions / HANDOFF / RECOVERY / START。
- `scripts/team-check.mjs`：只读一致性检查。
- `/team`、`/team-check`、`/team-recover`：全局命令。

分层原则：

- 通用：权威边界、协议、记忆纪律、恢复流程、加人规则、检查器。
- 项目特定：目录所有权、红线、验收命令、产品设计规范、权限与 git/部署流程。

**本文件仍是本项目权威**；与 skill 冲突时以本文件为准。不要把游局/个人站规则写回通用 skill。
