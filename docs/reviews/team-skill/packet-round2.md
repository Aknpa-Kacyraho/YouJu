# 第二轮：确认 `/team` v2 的具体落地设计

上一轮你评审了一套 OpenCode 1+N 团队协议（4 个长期下属，BOARD 已 63 KB / 110 个任务 / 58 个重复 ID，STATUS 漂移，team-check 0 警告）。你给出的核心意见是：唯一任务真相、检查器优先、轻量恢复、不要做分布式调度系统。我基本接受。

下面是修订后的具体设计。请只做三件事：**指出仍然错误/过度设计的地方；确认可以进入实现的边界；给出必须修改的细节。** 不要重复上一轮已经同意的原则。

## 1. 文件结构与权威边界

```text
docs/team/
  PROTOCOL.md          流程权威，只由总设计师写
  BOARD.md             活跃任务唯一真相，只由总设计师写
  archive/YYYY-MM.md   已完成/取消任务，一行一条
  sessions.json        角色与 sessionID 注册，只由总设计师写
  ARCHITECT.md         总设计师长期职责与原则
  HANDOFF.md           总设计师当前交接点（压缩/换窗口用）
  RECOVERY.log.md      append-only，只记异常与重建
  roles/<role>/
    CHARTER.md         角色边界，长期稳定
    MEMORY.md          长期知识，按需更新
    STATUS.md          最近汇报快照，固定头
    STATUS.archive.md  旧 STATUS 流水（迁移用）
    reports/T-xxx.md   任务证据（可选）
```

- BOARD 拥有任务状态；STATUS 只表示「角色最近汇报了什么」，不拥有任务状态；sessions 不存 currentTask，避免第三份状态。
- 任务 ID 全局唯一，定义只能出现一次（活跃板或某个月归档）。
- 归档文件按月，保留 ID/标题/Owner/最终状态/完成日期/证据链接；批次名作为可选 `batch` 元数据，不再维护批次表。

## 2. BOARD 格式（唯一解析区）

```md
# Active Board

> 只放活跃任务：TODO / DOING / REVIEW / BLOCKED。DONE 当天移入 archive/YYYY-MM.md。
> 列固定；单元格内不换行；多段内容放 report 文件。

| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |
|---|---|---|---|---|---|---|
| T-076 | 生产上线门禁 | platform | BLOCKED | 真实备份+独立恢复+迁移兼容+公开 smoke | - | 需 VPS 授权 |
| T-101 | 媒体库生产验收 | ui | REVIEW | 真实上传/代理/恢复三项通过 | reports/T-101.md | 管理员会话 |
```

- 状态枚举：`TODO | DOING | REVIEW | DONE | BLOCKED | CANCELLED`。`DONE/CANCELLED` 只允许出现在归档；活跃板出现即报错。
- `DOING/REVIEW/BLOCKED` 必须有 Owner；`REVIEW` 必须有证据路径；`BLOCKED` 必须写解除条件。
- 不设硬性 15 张上限；活跃任务 >15 警告、>25 高警告。
- 任务定义识别：只解析 `## 活跃任务` 下的 Markdown 表格表头，忽略正文中的 ID 引用；归档按同样表头解析。

## 3. STATUS 固定头

```md
# platform 状态

- 更新时间: 2026-12-02 14:00
- 汇报状态: IDLE | WORKING | BLOCKED | REVIEW
- 当前任务: T-076
- 最近产出: 1–3 条
- 验证: 命令 + 结果
- 阻塞 / 需要决策: ...
- 下一步: ...
- 执行中的长操作: 无 | 命令 + 是否可安全重试

## 最近完成（最多 3 条）
- T-074 DONE 2026-11-28 证据 ...
```

- 恢复只读这个头；`STATUS.archive.md` 只在需要追溯时读。
- 超过 7 天未更新 → WARNING；超过 14 天且该角色有 `DOING` → ERROR。
- 下属可以写自己的 STATUS；BOARD 仍由总设计师写。

## 4. sessions.json 最小版

```json
{
  "version": 2,
  "updatedAt": "2026-12-02",
  "roles": {
    "platform": {
      "agent": "team/platform",
      "sessionId": "ses_xxx",
      "createdAt": "2026-11-26",
      "lastVerified": "2026-12-02"
    }
  }
}
```

- 不存 `state/currentTask/lastSeen`；在线状态是恢复过程的临时观察，不持久化。
- 旧格式（顶层 role + `lastTask`）由检查器兼容并提示迁移。

## 5. 恢复流程

三种入口：

- `/team`（默认）：只读摘要。读 BOARD 活跃区 + 各 STATUS 固定头 + sessions；跑检查器；输出在线风险、活跃任务、阻塞、建议。不 ping，不改文件。
- `/team check`：只跑检查器 + 摘要，不读 STATUS（日常收工/提交前用）。
- `/team recover`：完整恢复。只在需要继续执行中的任务、父会话上下文丢失、或用户明确要求时用。
  1. 读权威状态（不读 archive、不读全量 MEMORY）。
  2. 跑检查器，列出不一致。
  3. 只 ping `DOING/BLOCKED` 和必要的 `REVIEW` owner；TODO 不 ping。
  4. ping 严格只读：只报告当前任务、最近产出、阻塞、是否还有未完成的长操作；不执行任务、不改文件、不重试命令。
  5. 并行 ping；单个超时先标 `UNRESPONSIVE`，二次确认仍失败才 `SUSPECTED_LOST`，不因一次失败丢 sessionID。
  6. 续接成功/失败写 `RECOVERY.log.md` 一行；只有确认失联才新建 session 并更新 sessions。
  7. 汇报固定格式：在线/未响应/疑似失联、活跃任务、阻塞、风险、需要用户决策。

## 6. 收工与记忆

- 收工必做两项：任务报告（改了什么/验证命令/结果/风险/未验证） + 总设计师更新 BOARD。
- 条件触发：只有产生可复用的长期知识才更新 MEMORY；STATUS 只更新固定头 + 最近完成。
- MEMORY：稳定事实可只写来源；易变事实写「来源 + 最后验证日期 + 失效条件」；推翻旧结论用 `superseded by`，旧条目进 `MEMORY.archive.md`。
- 容量：≤200 行、≤16 KB、单行 ≤500 字符；任一超限 WARNING。行数不再是唯一指标。

## 7. team-check 规则

默认输出简短摘要；`--json`；`--strict` 非零退出。

错误（ERROR）：
- 缺少必需文件；非法 JSON；任务定义重复 ID；活跃板出现 DONE/CANCELLED；状态不在枚举；DOING/REVIEW/BLOCKED 缺 Owner；REVIEW 缺证据；BLOCKED 缺解除条件；sessions 角色与 roles 目录不一致；同一路径被两个 DOING 任务声明（若任务卡有路径字段）。
- STATUS 固定头缺字段；STATUS 中当前任务在 BOARD 不存在或 Owner 不匹配（作为 ERROR 还是 WARNING？请判断）。

警告（WARNING）：
- 活跃任务 >15；>25 高警告；BOARD >16 KB；STATUS >14 天未更新；MEMORY 超容量/单行过长；sessions 旧格式；任务依赖指向不存在/未完成/循环；归档缺失最近月份。
- 任务 ID 在正文中被引用但未定义（只警告，不当作重复定义）。

## 8. 迁移（110 个任务，167 次出现）

1. 备份 `docs/team` 到 `docs/team/migration/2026-12-02/`，记录快照与 SHA。
2. 解析现有 BOARD 的定义（批次表 + 已完成表），合并重复 ID；状态以「已完成表/最新记录」为准，冲突人工确认；`ACCEPTED` 人工改为 DONE 或 REVIEW。
3. 活跃任务（TODO/DOING/REVIEW/BLOCKED）进新 BOARD；DONE 进 `archive/2026-11.md` / `2026-12.md`；批次名写入可选 `batch` 列或归档备注。
4. STATUS 旧内容整体移到 `STATUS.archive.md`，新 STATUS 用固定头写当前真实状态。
5. sessions 转 v2；`lastTask` 人工核对后丢弃。
6. 检查器必须证明：原始 110 个 ID 全部能在「活跃板 + 归档」中找到；无重复定义；非法状态清零；新旧任务数对账。
7. 跑一轮真实 `/team` 恢复，确认只读摘要足够；再跑 `/team recover` 验证续接。

## 9. 请你确认

1. 这个修订版还有哪些地方是过度设计，应该删掉？
2. BOARD 用 Markdown 表格 + 固定列，是否足够可靠？如果单元格包含 `|` 或长文本，应如何约束？你更推荐表格还是「每条任务一个 YAML-ish 块」？请给一个明确选择。
3. `/team` 默认只读摘要，是否会让用户误以为「没有恢复团队」？命令名与默认行为如何取舍？
4. STATUS 当前任务与 BOARD 不一致，应该是 ERROR 还是 WARNING？为什么？
5. 任务 `revision` 你现在建议放到 P2；但在迁移后，旧汇报晚到覆盖 BOARD 的风险是否需要最小防护（例如更新前重读 BOARD + 记录时间戳）？
6. 归档按月是否足够？跨月未完成任务留在活跃板，是否需要在归档中保留「曾用状态」？请给最小方案。
7. 检查器的「同一路径被两个 DOING 任务声明」需要任务卡有路径字段；这会增加填写负担。是否值得？有没有更低成本的替代？
8. 最后给一个明确的 GO / NO-GO：这版是否可以进入实现？如果不可以，只列必须改的 3–5 点。

请中文输出，直接、具体。
