{
"schema_version": "1.0",
"review_run_id": "ARL-e7e4e771-58a3-42d6-af26-23719faf6f2a",
"candidate_sha": "2b004ca2bfd6a0d50468d03717d059d01bd87443",
"decision": "CHANGES_REQUESTED",
"findings": [
{
"id": "F-001",
"severity": "P1",
"file": "src/platform/engine/game-simultaneous.ts",
"location": "770-793, 817-829, 942-978",
"description": "同时行动的 actionId 幂等检查只查询当前提交表，没有查询已经完成结算并转入 gameAction 审计表的历史行动。由于每轮结算后会删除 gameActionSubmission，旧 actionId 可以再次进入后续轮次。当该轮最终结算时，写入 gameAction 会触发 gameId_actionId 唯一约束冲突，整个事务回滚。最终提交无法成功，已有提交无法正常推进，导致对局永久卡在当前轮。",
"evidence": [
"第 942-944 行：结算成功路径删除当前轮全部 gameActionSubmission。",
"第 968-980 行：结算后将玩家行动写入 gameAction。",
"第 770-772 行：重复检查只查询 gameActionSubmission，不检查 gameAction。",
"第 817-829 行：旧 actionId 可以重新创建为新轮提交。",
"第 1048-1049 行：P2002 被统一转换为 409，但没有恢复或清理导致冲突的提交。",
"具体时序：第 1 轮 A 使用 X 提交，B 提交后结算，X 进入 gameAction；第 2 轮 A 再次使用 X 提交成功；B 提交后结算尝试再次写入 X，触发 P2002，事务回滚。"
],
"required_change": "同时行动入口必须在创建提交前检查整个对局的历史 gameAction.actionId。已完成的同一行动应按幂等请求处理，不能重新进入新轮。保留现有跨轮审计结构和唯一约束。",
"category": "correctness",
"confidence": "high",
"blocking": true
},
{
"id": "F-002",
"severity": "P2",
"file": "src/platform/engine/game-simultaneous.ts",
"location": "781-794",
"description": "同时行动重复提交的幂等返回值存在明确的语义错误。即使原提交仍然处于等待其他玩家的状态，返回值也固定 pending: false。客户端重试一个已经成功写入但响应丢失的请求时，会收到与实际对局状态相反的 pending 信息。",
"evidence": [
"第 770-772 行：发现相同 gameId/actionId 后进入幂等分支。",
"第 781-785 行：读取当前 revision 和 status。",
"第 792 行：pending 被直接设置为 false。",
"第 793 行：submittedSeats 实际仍从当前轮提交表读取。",
"具体时序：A 提交成功，当前轮只有 A 的提交；HTTP 响应丢失；A 使用相同 actionId 重试；服务端返回 pending=false，但 B 尚未提交，实际仍在等待 B。"
],
"required_change": "幂等分支应根据原提交所属轮次及当前轮状态返回正确的 pending 和 submittedSeats。若原行动已经完成结算，则返回已完成状态，不应混淆当前轮。",
"category": "correctness",
"confidence": "high",
"blocking": false
},
{
"id": "F-003",
"severity": "P2",
"file": "src/platform/engine/game-action.ts",
"location": "482-497, 550-555",
"description": "顺序行动重复 actionId 的返回 revision 使用原行动的 revisionAfter，而 status 使用当前 Game.status。这会产生时间上不一致的响应：旧行动的 revision 搭配新对局的 status/finished。若客户端将响应 revision 作为当前同步基准，可能发生 revision 回退。",
"evidence": [
"第 486 行：重复记录只读取 revisionAfter、actorId、type。",
"第 495-497 行：返回当前 game 对象对应的 status，但 revision 使用 duplicate.revisionAfter。",
"第 550-555 行：正常行动每次递增 revision。",
"具体时序：A 的行动 X 在 revision 1 完成；之后其他行动推进到 revision 5；A 重试 X；服务端返回 revision=1、status=ACTIVE（或者 FINISHED），而数据库实际 revision=5。"
],
"required_change": "明确幂等响应的 revision 契约。建议返回当前数据库 revision，同时保留原行动已处理的幂等语义；不要组合历史 revision 与当前状态。",
"category": "correctness",
"confidence": "high",
"blocking": false
},
{
"id": "F-004",
"severity": "P1",
"file": "src/platform/engine/definitions.ts",
"location": "342-374",
"description": "旧状态迁移依赖 Game.state 内部的 version 字段，但开局时平台同时将 definition.stateVersion 单独写入 Game.schemaVersion。读取状态时 parseGameState 完全没有接收数据库 schemaVersion，因此数据库记录的版本无法作为迁移依据。如果历史状态没有内部 version，或者内部 version 与数据库 schemaVersion 不一致，升级后的 parseState 会直接解析旧状态，而不是调用 migrateState。这是进行中旧对局兼容性的实际风险。",
"evidence": [
"src/platform/engine/room-game.ts 第 370 行附近：创建 Game 时将 definition.stateVersion 写入 schemaVersion。",
"第 350-357 行：parseGameState 只读取 input.version。",
"第 359-363 行：只有检测到内部 version 不一致且存在 migrateState 才执行迁移。",
"src/platform/engine/game-action.ts 第 510 行：传入解析器的只有 game.state。",
"src/platform/engine/game-view.ts 第 1790 行附近：读取视图时同样只传入 game.state。",
"因此数据库 schemaVersion 无法保证旧状态迁移被执行。"
],
"required_change": "统一版本来源。最小修复是让 parseGameState 接收 Game.schemaVersion，并以数据库记录版本作为迁移依据；迁移完成后仍执行 parseState 和 JSON 可序列化校验。对现有旧记录验证版本回退兼容，不修改已存储对局。",
"category": "compatibility",
"confidence": "medium",
"blocking": true
}
],
"test_assessment": {
"passed": [],
"failed": [],
"not_run": [
"未执行 94 个测试文件。",
"未执行 SQLite 并发提交压力测试。",
"未执行旧 actionId 跨轮重放测试。",
"未执行进程重启后的真实 presence 恢复测试。",
"未执行旧 schemaVersion 对局迁移测试。"
],
"insufficient_evidence": [
"没有提供 Prisma schema 完整定义，无法独立核验所有数据库唯一约束和外键约束。",
"没有提供实际游戏注册表及全部游戏实现，无法验证每个游戏的 project 是否确实过滤隐藏状态。",
"没有提供完整排行榜实现，无法确认 outcome.summary 在所有游戏中的统计兼容性。",
"没有提供部署 instrumentation 及所有调用入口，无法确认 ensureDatabaseConfigured 在数据库操作前必然执行。",
"没有提供完整的 SSE presence 实现，无法独立验证连接断开、心跳和 presence TTL 的实际行为。"
]
},
"architecture_assessment": {
"contract_consistency": "concern",
"lifecycle_correctness": "concern",
"compatibility": "fail",
"regression_risk": "high"
},
"final_rationale": "当前实现的顺序行动事务边界、条件更新、开局原子性及 SSE 提交后发布整体合理，但同时行动存在可复现的跨轮 actionId 重放导致永久卡局问题，旧状态迁移版本来源也不一致；修复两个阻断问题并补充针对性回归测试后再批准。"
}