OpenCode 1+N 团队协议 v2.0.0：实现后评审

整体 GO 建议小幅修订

我的结论：v2 已经从协议设计阶段进入稳定性维护阶段，不建议再扩展功能，也不建议重构数据模型。

这次最值得关注的不是有没有增加检查项，而是三个问题：

检查器是否把正常的协作时序误判为异常？

迁移时人工决策是否留下了足够的审计证据？

通用 Skill 是否开始承担本应由项目 PROTOCOL 和检查器承担的职责？

先说明评审边界：我能核对你提供的迁移统计、检查器结果、文件结构和此前两轮的设计约束，但当前无法读取你指定 commit 924f00d 的实际仓库文件。因此下面是基于实现报告的实现后评审，不把未经源码验证的判断伪装成代码审计结论。

一、10 项逐条判断
1. /team 默认只读，是否固定提示没有唤醒下属？
修改

我赞成固定提示。

原因是 /team 的名称和「团队状态检查」容易产生语义歧义：

检查团队状态：读取共享文件。

恢复团队状态：联系现有下属、确认会话状态。

这两件事必须明确区分。

建议在 /team 输出末尾固定显示：

纯文本
本次操作为只读检查，未唤醒或联系任何下属。
如需检查下属会话并尝试续接，请使用 /team-recover。

注意：不要只在发现异常时显示。

即使一切正常，也应该显示，避免用户把状态检查误认为会话恢复。

2. T-070/T-071 每次出现依赖 WARNING
修改

建议降低为 INFO，但要区分两种情况。

情况

	

级别




当前任务 BLOCKED，依赖未完成，依赖关系有效

	

INFO




当前任务不是 BLOCKED，但依赖未完成

	

WARNING




依赖任务 ID 不存在

	

ERROR




出现循环依赖

	

ERROR




BLOCKED 任务缺少阻塞原因

	

WARNING

你目前的：

纯文本
T-070 -> T-076 (BLOCKED)
T-071 -> T-070 (BLOCKED)

如果两条依赖都符合预期，属于正常的任务阻塞链。

每次检查都重复报警没有多少价值。

但有一个重要区别：

已知阻塞不等于永久豁免。

不能简单地把 T-070、T-071 加入 warning 白名单。应根据当前状态动态判级。

这样以后依赖状态变化，检查器仍然能够发现真正的问题。

3. lastVerified 全为 null
保留

不建议删除，也不建议让 /team 自动更新。

我认为它应该表达：

最近一次实际验证该角色会话仍然有效的时间。

因此：

/team：不更新。

/team-check：不更新。

/team-recover：成功验证后更新。

ping 失败：不能更新为成功验证时间。

特别注意，ping 失败不等于 SESSION-LOST，也不能直接丢弃 sessionID。这是之前设计中必须保留的边界。

全为 null 并不是错误。

它意味着尚无有效验证记录。

建议在 sessions v2 中明确字段语义：

JSON
{
  "lastVerified": null
}

如果 recover 仅仅发出了 ping，但没有获得有效响应，也不能写入时间。

4. 三项人工状态映射是否合理？
修改

这是我认为本轮最值得认真检查的一项。

原状态

	

新状态

	

判断




STUDIO-MEDIA-02：DEPLOYED / PENDING PRODUCTION ACCEPTANCE

	

REVIEW

	

合理，但应保留待验收原因




T-105：ACCEPTED

	

DONE

	

合理，前提是 ACCEPTED 确实代表最终验收完成




T-012：BLOCKED

	

DONE

	

需要重点核实

逐项说。

STUDIO-MEDIA-02

DEPLOYED 说明已经部署，不代表已经通过生产验收。

因此映射到 REVIEW 比 DONE 准确。

建议：

纯文本
Status: REVIEW
Blocker / Note: Pending production acceptance

不要把部署完成和验收完成合并。

T-105

如果原来的 ACCEPTED 是终态，且验收证据仍然存在，映射成 DONE 没问题。

这里不需要为了保留旧枚举而增加 ACCEPTED 新状态。

T-012

这一项需要追溯原始证据。

从 BLOCKED 直接变成 DONE 是三个映射中风险最高的。

必须回答：

原阻塞条件是什么？

是条件已经解决，还是任务被取消？

是否有完成报告或验收证据？

为什么迁移时可以判定为完成？

如果没有证据，不应该仅仅为了让新 BOARD 整洁而改成 DONE。

如果实际工作已经完成但尚未验收，应该使用 REVIEW。

如果任务只是失去意义，应考虑 CANCELLED，而不是 DONE。

我的要求是：保留人工修正记录，不要让迁移后的整洁状态覆盖原始事实。

5. STATUS 当前任务为 TODO/DONE 时 WARNING，是否需要宽限期？
修改

这里存在真实的协作时序问题。

例如：

纯文本
T1：下属完成工作
T2：下属提交报告
T3：下属更新 STATUS
T4：总设计师审核报告
T5：总设计师更新 BOARD

T3 到 T5 之间，STATUS 和 BOARD 不一致是正常的。

因此我不建议直接把：

纯文本
STATUS.current_task.status = TODO / DONE

当成异常。

建议保留：

情况

	

级别




STATUS 指向不存在的任务

	

ERROR




Owner 不匹配

	

ERROR




STATUS 指向 CANCELLED

	

ERROR




STATUS 指向 TODO

	

INFO




STATUS 指向 DONE

	

INFO




STATUS 与 BOARD 不一致且报告仍在审核

	

INFO




STATUS 长期没有更新且不一致

	

WARNING

不要为了处理这个问题引入复杂的分布式超时机制。

最小方案是利用现有 reported_at 和报告是否已经审核来区分正常过渡状态。

另外，宽限期不应该掩盖 Owner 不匹配、任务不存在等结构性错误。

6. Skill 8.7 KB，是否规则膨胀？
修改

有膨胀风险，但还没有到需要拆成多个 Skill 的程度。

我的建议：

目标体积

5–6 KB

从当前 8.7 KB 缩减约 30%–40%，不是硬性指标。

必须留在 SKILL.md

三个命令的用途和边界

BOARD 是唯一任务真相

STATUS 是角色快照

MEMORY 的触发条件

收工的两项必做

陈旧报告保护

恢复前只读 ping 和二次确认

出错时停止操作的原则

应该移到 references

BOARD/archive 完整表格规范

所有状态转换细则

sessions v2 JSON 字段定义

team-check 全部检查规则

迁移操作说明

完整报告模板

错误码和详细处理案例

核心原则：

SKILL 负责告诉 Agent 应该做什么、什么时候做、什么不能做；PROTOCOL 负责定义这个项目的协作制度；脚本负责机械验证。

不要让 SKILL 同时成为操作手册、数据字典、检查器说明书和项目章程。

7. /team-check 不读 STATUS，是否应该调整？
保留，修改描述

我不建议把所有检查塞进 /team-check。

三个命令应该保持清晰的职责：

命令

	

职责




/team

	

完整只读状态检查，包括 STATUS 一致性




/team-check

	

结构完整性和机械规则检查




/team-recover

	

联系下属并尝试恢复会话

/team-check 不读取 STATUS 不一定是缺陷。

关键在于它是否明确声明自己不是完整的团队状态检查。

建议将描述改成：

纯文本
/team-check

检查 BOARD、archive、sessions 和角色目录的
结构完整性，不负责会话恢复，也不保证 STATUS 一致性。

如果 /team 当前没有实际执行 STATUS 一致性检查，那才是需要修复的问题。

不要为了统一入口而增加重复检查。

8. 迁移日志只有一条 MANUAL-FIX，是否足够？
修改

原始快照、迁移对账 CSV 和迁移日志已经形成不错的证据基础。

但是，只有一条 MANUAL-FIX 不够清晰。

尤其你这次有三项值得记录的人工状态映射。

建议在 RECOVERY.log.md 中保留一个迁移摘要：

纯文本
Migration: 2026-12-02
Source: Legacy BOARD
Target: BOARD + archive

Legacy IDs: 110
Preserved IDs: 110
Missing IDs: 0
Duplicate definitions: 0

Manual decisions:
- STUDIO-MEDIA-02: DEPLOYED/PENDING ACCEPTANCE -> REVIEW
- T-105: ACCEPTED -> DONE
- T-012: BLOCKED -> DONE

Evidence:
- Original snapshot: ...
- Reconciliation CSV: ...
- Commit: ...

但这里还有一个关键问题：

T-012 的人工状态变更必须附上判定依据。

另外，迁移对账 CSV 不需要复制进 BOARD 或 HANDOFF。

BOARD 是当前状态，不应该承载历史迁移细节。

HANDOFF 也不应该变成迁移审计数据库。

建议只在 RECOVERY.log 里记录摘要，并指向原始文件。

9. <role>/ 和 roles/<role>/ 双布局
修改

兼容两种布局适合迁移期，不适合永久维持。

双布局长期存在三个风险：

新成员不知道应该在哪个目录创建文件。

同一角色可能出现两个不同的 MEMORY。

检查器可能读取一个目录，而 Agent 更新另一个目录。

但我不建议现在立刻强制迁移。

原因是目前四个角色目录都已经运行，迁移带来的收益不高。

我的建议：

当前项目继续沿用现有 <role>/。

新项目统一使用 roles/<role>/。

检查器允许旧布局，但必须检测同一角色双目录同时存在。

将来有明确迁移窗口时再统一。

尤其要避免静默优先级：

纯文本
roles/ui/MEMORY.md
ui/MEMORY.md

两个文件同时存在时，不能默认随便选一个。

应该报告 ERROR，让维护者明确处理。

10. HANDOFF 是否需要字段检查？
修改

建议加最小检查，但不要把 HANDOFF 变成第二份 BOARD。

我建议保留三个必需字段：

Markdown
# HANDOFF

Updated: YYYY-MM-DD HH:mm

## Current Goal

当前最重要的团队目标。

## Next Step

下一步具体行动。

检查器只验证：

更新时间是否存在。

Current Goal 是否存在且非空。

Next Step 是否存在且非空。

不要检查自然语言内容是否合理。

不要要求 HANDOFF 复制全部活跃任务。

也不要因为 HANDOFF 的更新时间晚于 BOARD 就报错。

它是总设计师的交接摘要，不是任务状态的权威来源。

二、现在最值得做的 3 个改进

只选三个，按收益与成本排序。

排名

	

改进

	

收益

	

成本




1

	

修正检查器的状态级别

	

高

	

低




2

	

补全迁移人工决策审计

	

高

	

低




3

	

明确 Skill 与命令边界

	

中高

	

低

P1：检查器误报治理

涉及：

BLOCKED 依赖链降级为 INFO。

STATUS 的 TODO/DONE 正常过渡状态降级为 INFO。

角色双目录冲突检测。

保留真正的 ERROR。

这是目前最值得做的工作。

因为检查器如果持续报告已知且正常的状态，最终使用者会习惯性忽略 WARNING。

这会直接削弱它发现真实问题的能力。

建议目标：

纯文本
ERROR: 只表示必须处理的数据完整性或安全问题
WARNING: 表示需要关注的异常
INFO: 表示合法但值得了解的状态
P2：迁移审计补全

只修改 RECOVERY.log.md。

把三项人工映射及其理由记录下来，尤其核实 T-012。

不需要增加迁移系统，也不需要重新跑迁移。

P3：Skill 边界收敛

涉及：

/team 固定只读提示。

/team-check 明确结构检查边界。

SKILL.md 缩短。

完整规则移入 references。

这是维护成本优化，不应该影响当前协议的数据结构。

三、是否存在必须立即修复的 P0？
目前没有已证实的 P0

按照你提供的实现结果：

P0 项

	

当前证据

	

判断




统一 BOARD 解析

	

活跃表、归档表、重复 ID 检查通过

	

已通过报告




STATUS/BOARD 冲突级别

	

ERROR/WARNING 已实现

	

需要优化误报




陈旧报告保护

	

报告头 + 更新前重读 + 更新后检查

	

已有保护机制




迁移对账

	

110 个旧 ID 全保留，0 缺失、0 重复定义

	

已通过报告

但有两个需要明确的验收边界：

第一，T-012。

如果没有完成证据就把 BLOCKED 变成 DONE，那么这是状态污染，应该立即纠正。

如果存在证据，只是迁移日志没有写清楚，则属于审计缺陷，不是 P0。

第二，陈旧报告保护。

需要确认实现不是简单地比较 based_on_status 字符串。

例如：

纯文本
报告生成时：
T-112 = IN_PROGRESS

报告提交时：
T-112 = DONE

总设计师准备更新：
T-112 = IN_PROGRESS

如果只比较 ID 和 Owner，仍然可能发生状态回退。

必须确认更新前复核的是任务当前状态，以及报告是否仍然适用。

另外，两个操作之间如果可能存在并发写入，还要有串行写入约束。单纯重读不能解决检查后、写入前的竞态。

这些属于需要通过源码和并发测试确认的实现细节。目前不能据此认定已经存在缺陷。

四、规则膨胀：应该怎么收敛？

我的建议是明确三层职责：

第一层：SKILL.md

保持精简
5–6 KB
只保留行为入口、命令边界、核心约束和操作顺序。

第二层：项目 PROTOCOL.md

10.7 KB 可以接受。

定义本团队的状态机、角色责任、报告格式、任务生命周期、异常处理和恢复规则。

第三层：team-check.mjs

负责可机械验证的事情。

不应该让 Agent 每次靠理解自然语言来检查重复 ID、表格列数、状态枚举和依赖循环。

哪些规则不能从 SKILL 中删除？

以下内容必须留在入口：

BOARD 是唯一任务真相。

STATUS 只是角色快照。

下属不能直接修改 BOARD。

收工必须提交任务报告。

总设计师必须更新 BOARD。

更新 BOARD 前必须检查报告是否陈旧。

/team 默认只读。

/team-recover 必须经过二次确认。

MEMORY 按条件更新，而不是每次收工都写。

其余详细格式和示例都可以移到 references。

尤其不要把所有 PROTOCOL 内容再复制进 SKILL。

通用 Skill 应该负责跨项目都成立的规则，项目特有规则只属于项目 PROTOCOL。

五、下一版最小 Patch 清单

我建议直接做一个 v2.0.1，不需要 v2.1。

Patch 01：检查器误报治理

最高优先级

文件

scripts/team-check.mjs

修改

BLOCKED 且依赖未完成：WARNING → INFO。

STATUS TODO/DONE：WARNING → INFO。

检测同角色双目录。

保留不存在任务、Owner 不匹配、循环依赖的 ERROR。

验证

T-070/T-071 不再产生 WARNING。

人为制造 Owner 不匹配，必须 ERROR。

人为制造双目录，必须 ERROR。

构造循环依赖，必须 ERROR。

Patch 02：迁移审计补全

第二优先级

文件

docs/team/RECOVERY.log.md

修改

写入迁移 ID 数量摘要。

记录三项人工状态映射。

给 T-012 补充判定依据。

指向原始快照和 CSV。

验证

110 个旧 ID 可以逐条追溯。

三项人工决策均有依据。

不改变 BOARD 当前状态。

Patch 03：入口和文档收敛

文件

SKILL.md

commands/team.md

commands/team-check.md

docs/team/HANDOFF.md

docs/team/PROTOCOL.md

修改

/team 增加固定只读提示。

/team-check 明确检查范围。

HANDOFF 增加三个最小字段。

SKILL 缩减至约 5–6 KB。

完整规则移入 references。

验证

三个命令的行为边界清晰。

缺少 HANDOFF 必需字段时给出检查结果。

GitHub Actions 全部通过。

原有命令行为没有意外改变。

建议额外做一个小型回归测试

不需要引入新测试框架。

为检查器准备几份固定 fixture：

Fixture

	

预期结果




正常 BOARD + STATUS

	

0 ERROR




合法 BLOCKED 依赖链

	

0 WARNING




Owner 不匹配

	

ERROR




STATUS 指向不存在任务

	

ERROR




角色双目录

	

ERROR




重复 ID

	

ERROR




循环依赖

	

ERROR




REVIEW 缺少证据

	

WARNING




合法迁移后的 BOARD/archive

	

0 ERROR

这样后面修改检查器时，就不会出现今天消除一个 WARNING，明天又意外放过一个 ERROR 的情况。

六、最终决策

v2.0.0

GO
继续使用，不需要回滚，不需要重新迁移。

v2.0.1

GO
只做上面三个 Patch。

v2.1 / v3.0

暂缓
暂时没有充分理由增加功能或重构。

我还想强调三个不应该做的事情：

不要为了消除两个 WARNING 而增加复杂的异常豁免系统。

不要为了 HANDOFF 检查而再造一套任务状态数据库。

不要为了目录统一而立即迁移所有角色文件。

最终判断：v2 的核心架构已经可以进入稳定运行期。现在应该从增加规则转向降低误报、补齐审计证据、控制维护成本。

下一阶段的验收目标应该是：

纯文本
team-check:
  ERROR   = 0
  WARNING = 0
  INFO    = 允许存在

migration:
  missing IDs = 0
  duplicate definitions = 0
  unexplained manual mappings = 0

team lifecycle:
  /team        = read-only
  /team-check  = structural validation
  /team-recover = confirmed recovery

其中 INFO 不要求为零，因为真实团队本来就可能存在正常的阻塞任务。

我的最终意见：GO。完成三个小 Patch 后冻结协议一段时间，用真实协作记录验证，而不是继续扩充规则。

只有出现实际事故、反复出现的误报，或者新的协作模式无法被现有协议表达时，才值得开启下一轮架构修改。