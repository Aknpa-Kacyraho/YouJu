# Active Board

> 只放活跃任务。列固定；单元格不换行；DONE/CANCELLED 移入 archive/YYYY-MM.md。

## 活跃任务

| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |
|---|---|---|---|---|---|---|
| T-002 | 平台健康检查 | platform | DOING | 单元测试通过 | - | - |
| T-003 | 站点首页修复 | ui | REVIEW | 375/1440 无溢出 | reports/T-003.md | - |
| T-004 | 待排期文档修订 | ui | TODO | 文档与代码一致 | - | - |
| T-005 | 阻塞检查 | platform | BLOCKED | 解除条件明确 | - | T-002 完成后再做 |
