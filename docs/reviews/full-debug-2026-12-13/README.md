# 平台核心 + 星渡服务端 · 独立评审记录

> 日期：2026-12-13
> 评审者：ChatGPT 网页（已登录），执行者：OpenCode
> 方式：附件提交源码/diff，要求 JSON 评审协议；每轮新对话。

## 轮次

| 轮次 | 对象 | 结论 | 主要发现 |
|---|---|---|---|
| 1 | 平台核心 14 文件（提交 `2b004ca`） | CHANGES_REQUESTED | 同时行动跨轮 actionId 重放卡局（P1）；重复提交 pending 错误；幂等 revision 回退；迁移版本来源 |
| 2 | 修复 diff（`db659c1`） | CHANGES_REQUESTED | P2002 兜底 pending；pending 含机器人；迁移重复执行；只有 auction 有 validateAction |
| 3 | 修复 diff（`0d1746e`） | CHANGES_REQUESTED | P2002 历史审计分支 pending 仍固定 false |
| 4 | 修复 diff（`8469223`） | APPROVE | 两处 archived 分支的 pending 已统一，回归测试覆盖 |

第 3 轮唯一 finding 已在提交 `de2ab86` 修复（两处 archived 分支都按当前轮真人提交数计算 pending）；第 4 轮复核 APPROVE，未发现 P0/P1。

## 已落地

- 同时行动：历史 actionId 幂等、P2002 恢复、结算失败清空本轮提交、`validateAction`（auction/reverse-tavern/cat-mouse）。
- 生命周期/视图：pending 只按真人座位；幂等返回当前 revision；自然结束 outcome 补齐 `endReason`/`result`。
- 迁移：状态内 version 优先，缺失时回退 `Game.schemaVersion`；行动写回同步 schemaVersion。
- 回归测试：`auction-simultaneous`、`engine`、`simultaneous-recovery`、`state-migration`。
- 星渡服务端另行审查（见 `docs/verification/starfall-release-v1.3.4.md`）：非法 Host 崩溃、原型键、restore 门禁、存档校验。

## 未处理 / 后续

- 星渡：周榜历史归档、auth.json 双损坏静默恢复、导入后云档清理原子性、gacha 保底展示与 `Date.now` 注入、`session.enter` 幂等。均为独立问题，未纳入本次补丁；已登记为 T-113，详见 `docs/verification/starfall-p2-backlog.md`。
- 平台：多进程并发压测、真实浏览器端到端、生产数据迁移演练未执行。

## 文件

- `packet-round1-attach.md` / `round-1-response.md`
- `packet-round2.md` / `round-2-response.md`
- `packet-round3.md` / `round-3-response.md`
- `packet-round4.md` / `round-4-response.md`
- `build-packet*.mjs`：评审包生成脚本
- `*-run.json`：提交执行记录（含 run_id、哈希）
- `baseline-tests.log`、`verify-final.log`：验证输出
