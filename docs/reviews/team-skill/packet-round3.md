# 第三轮：v2 已落地，做一次实现后评审

你前两轮评审了 OpenCode 1+N 团队协议。第二轮的结论是 GO，但有 4 项 P0：统一 BOARD 解析、STATUS/BOARD 冲突级别、陈旧报告保护、迁移对账。我们已经按这个版本实现并上线，现在请你做**实现后评审**：不要重新设计，只找落地后的真实缺陷、误报/漏报、规则膨胀和下一步最小改进。

## 1. 已落地内容

- 通用 skill `team-orchestrator` v2.0.0，仓库 `Aknpa-Kacyraho/team-orchestrator`，commit `924f00d`；GitHub Actions `validate` 通过。
- 三个命令：`/team`（默认只读状态检查）、`/team-check`（轻量结构检查）、`/team-recover`（完整恢复，只读 ping + 二次确认）。
- `team-check.mjs` 校验：BOARD 活跃表 7 列、archive 6 列、状态枚举、重复 ID、Owner、REVIEW 证据、BLOCKED 解除条件、依赖/循环、STATUS 固定头与 BOARD 一致性、sessions v2、角色目录、容量/新鲜度。
- 收工两项必做：任务报告 + 总设计师更新 BOARD；MEMORY 条件触发。
- 陈旧报告保护：报告头 `task_id/reported_by/reported_at/based_on_status`；总设计师更新 BOARD 前重读，更新后跑检查器。
- 迁移：旧 BOARD 63.4 KB、167 条记录、110 个任务 ID、58 个重复 ID；新结构活跃 13 / 归档 98（含本次 T-112）/ 总计 111；110 个旧 ID 全部保留，0 缺失、0 重复定义。
- 原始快照保留在 `docs/team/migration/2026-12-02/`；迁移对账 CSV 110 行。
- 旧 STATUS 移到各角色 `STATUS.archive.md`；ui/play 旧 MEMORY 移到 `MEMORY.archive.md` 后压缩；platform 14.3 KB / rules 7.5 KB / ui 7.7 KB / play 14.9 KB。
- 当前检查器输出：0 ERROR；2 WARNING：
  - T-070 依赖 T-076（BLOCKED）
  - T-071 依赖 T-070（BLOCKED）

## 2. 当前文件

```text
docs/team/
  PROTOCOL.md          10.7 KB
  BOARD.md             2.6 KB；13 个活跃任务
  archive/2026-11.md   97 个 DONE
  archive/2026-12.md   T-012、T-112 DONE
  sessions.json        v2；4 个角色；lastVerified 全为 null
  ARCHITECT.md
  HANDOFF.md
  RECOVERY.log.md      只有一条迁移 MANUAL-FIX
  platform/ rules/ ui/ play/  CHARTER MEMORY STATUS STATUS.archive MEMORY.archive
```

## 3. 实现后我观察到的潜在问题（请逐条判断）

1. `/team` 默认只读，但命令描述叫“团队状态检查”。用户可能以为“已经恢复团队/下属已续接”。是否应在输出里固定加一句“本次未唤醒下属；需要续接用 `/team-recover`”？
2. T-070/T-071 每次检查都报 WARNING，但它们是已知阻塞链，不是新问题。是否应把「当前任务本身是 BLOCKED，且依赖也未完成」降为 INFO，避免警报疲劳？
3. `lastVerified` 全为 null。`/team` 不 ping，`/team-recover` 才会更新；这会不会让字段永远空、失去意义？是否应删掉，或只在 recover 成功时写？
4. `STUDIO-MEDIA-02` 原状态 `DEPLOYED / PENDING PRODUCTION ACCEPTANCE` 被人工映射成 `REVIEW`；`T-105` 的 `ACCEPTED` 被映射成 `DONE`；`T-012` 从 BLOCKED 人工改为 DONE。这些映射是否合理？有没有更准确的表达（例如 `REVIEW` + 阻塞原因）？
5. 检查器把“STATUS 当前任务不存在/owner 不匹配/CANCELLED”判 ERROR；“当前任务是 TODO/DONE”判 WARNING。实际使用中，角色可能先写 STATUS 再等总设计师改 BOARD；这种时序会不会造成误报？是否应加宽限期？
6. skill 现在 8.7 KB。是否已经规则膨胀？哪些段落应该删掉/移到 references，哪些必须留在 SKILL？
7. `/team-check` 只读 BOARD/archive/sessions，不读 STATUS；但这样不能发现 STATUS 漂移。是否应该改名/改边界，或者让 `/team` 才是唯一完整检查？
8. 迁移把 `T-112` 加入 2026-12 归档；`RECOVERY.log` 只记迁移一条。这样是否足够可追溯？是否需要把迁移对账 CSV 的摘要写进 `HANDOFF` 或 BOARD？
9. 项目角色目录继续用 `<role>/`，而新模板推荐 `roles/<role>/`；检查器兼容两种。这个双布局会不会长期造成混乱？是否应该强制迁移到 `roles/`？
10. `HANDOFF.md` 目前是总设计师手动维护；没有检查器校验。它是否应有一个最小字段检查（更新时间/当前目标/下一步），还是保持纯人工？

## 4. 请输出

1. 对以上 10 点的逐条判断：保留 / 修改 / 删除，并说明理由。
2. 只选 **3 个最值得现在做的改进**，按收益/成本排序；不要给大重构。
3. 是否存在必须立刻修的 P0（会导致错误验收、状态污染或恢复失败）？如果没有，明确说没有。
4. 对“规则膨胀”的判断：SKILL 应该删到多少、删哪些；哪些规则应该只留在项目 PROTOCOL。
5. 给一个最小的下一版 patch 清单（文件 + 改什么 + 验证方式），以及 GO / NO-GO。

请中文输出，直接、具体，不要重复已经同意的原则。
