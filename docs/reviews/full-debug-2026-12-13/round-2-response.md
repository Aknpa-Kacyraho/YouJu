{
"schema_version": "1.0",
"review_run_id": "ARL-402f340d-3b06-477b-955f-1f30beca8762",
"candidate_sha": "db659c1150a4c87fe05796ed4b09482af953c1c6",
"decision": "CHANGES_REQUESTED",
"findings": [
{
"id": "F-005",
"severity": "P2",
"file": "src/platform/engine/game-simultaneous.ts",
"location": "P2002 catch，archived action 恢复分支，约 line 398-430",
"description": "P2002 兜底分支返回固定 pending=false、submittedSeats=[]，没有查询当前轮提交状态。这与事务内 archived action 幂等分支的处理不一致。当历史 actionId 在新一轮存在其他玩家提交后发生并发冲突时，响应会错误地告诉客户端当前轮已经不再等待。另一个问题是两个相同 actionId 的请求并发进入提交表时，失败事务可能因提交表唯一约束触发 P2002，但此时 GameAction 审计记录尚不存在，最终返回 409，不能实现并发幂等。",
"evidence": [
"P2002 分支只查询 gameAction，不查询 gameActionSubmission。",
"该分支直接返回 pending: false 和 submittedSeats: []。",
"正常幂等分支通过 pendingSeats(tx, gameId, current.revision) 获取实际提交座位。",
"新增测试只覆盖顺序执行的重复提交，没有覆盖两个相同 actionId 并发提交。"
],
"required_change": "P2002 恢复时区分历史审计冲突和当前轮提交冲突。历史行动命中后查询当前轮 pendingSeats 并计算 pending；当前轮提交命中时验证 actor/type/actionId 后按当前提交记录恢复幂等响应，而不是直接返回 409。",
"category": "correctness",
"confidence": "high",
"blocking": true
},
{
"id": "F-006",
"severity": "P2",
"file": "src/platform/engine/game-simultaneous.ts",
"location": "重复提交分支，pendingSeats 比较处，约 line 75-95",
"description": "pending 的计算使用提交座位数与 game.players.length 比较，但没有在该判断中明确排除机器人座位。机器人行动由 botAction 在结算阶段生成，不一定存在于 GameActionSubmission 表。如果机器人也计入 game.players，玩家提交全部完成后仍可能被错误报告为 pending=true。当前新增测试仅覆盖两个真人玩家。",
"evidence": [
"新增判断为 seats.length < game.players.length。",
"同一文件后续仍单独通过 isPracticeBot 和 botAction 处理机器人座位。",
"新增 pending 回归测试只创建两个真人玩家的房间。",
"diff 没有提供真人与机器人混合对局的 pending 回归测试。"
],
"required_change": "明确 pendingSeats 的统计口径，按需要提交行动的真人座位集合计算完成情况；机器人座位应按照实际机器人行动生成和结算时机处理。补充全真人、全机器人及真人与机器人混合场景测试。",
"category": "correctness",
"confidence": "medium",
"blocking": true
},
{
"id": "F-007",
"severity": "P2",
"file": "src/platform/engine/definitions.ts",
"location": "parseGameState",
"description": "迁移后的状态只在后续行动写入时同步 Game.schemaVersion。纯读取路径不会持久化迁移结果，因此旧对局在没有发生行动写入时，每次读取仍会重复执行迁移。对于存在非幂等迁移、副作用或昂贵转换的游戏定义，这会产生重复工作和潜在不一致。当前注释直接声称迁移逻辑保持幂等，但新增测试没有验证迁移函数的幂等性，也没有验证读取迁移后数据库版本与状态版本的一致性。",
"evidence": [
"parseGameState 在内存中执行 definition.migrateState。",
"getGameView 和 getGameAccess 只调用 parseGameState，没有写回数据库。",
"schemaVersion 同步仅出现在顺序行动和同时行动的 Game.update 中。",
"state-migration.test.ts 只验证返回状态，没有验证重复读取或持久化版本。",
"新增注释明确要求迁移逻辑保持幂等，但接口没有强制或验证该性质。"
],
"required_change": "明确迁移契约：迁移函数必须纯函数且可重复执行；或者在受事务保护的迁移路径中持久化迁移后的 state 和 schemaVersion。至少增加重复读取与迁移后版本一致性测试。不要仅更新 schemaVersion 而不同时持久化迁移后的 state。",
"category": "architecture",
"confidence": "high",
"blocking": true
},
{
"id": "F-008",
"severity": "P2",
"file": "src/platform/engine/game-simultaneous.ts",
"location": "definition.validateAction 调用处，约 line 140-160",
"description": "validateAction 是可选契约，但平台没有对所有同时行动游戏实施统一的提交前有效性保障。当前只有 auction 实现该接口。其他游戏仍可能把单行动即可确定非法的请求写入提交表，直到全员提交后才由 resolveRound 拒绝；此时原提交可能因当前轮唯一约束无法覆盖，仍然存在与本轮修复相同的卡轮风险。可选接口本身没有问题，但缺少对未实现游戏的风险边界说明和验证。",
"evidence": [
"GameDefinition.validateAction 使用可选属性。",
"平台仅通过 definition.validateAction?. 调用校验。",
"diff 仅为 auction 注册 validateAuctionAction。",
"resolveRound 仍然允许返回失败结果，而平台没有在提交前验证未实现 validateAction 的游戏。",
"本轮测试只覆盖 auction 的超额出价场景。"
],
"required_change": "逐一审查当前所有同时行动游戏的 resolveRound，确认哪些单行动非法条件可以在提交时独立判断。为这些游戏实现 validateAction；对确实依赖全员行动的联合约束，明确保留在 resolveRound。增加各游戏非法提交不会永久阻塞轮次的测试。",
"category": "correctness",
"confidence": "medium",
"blocking": true
}
],
"test_assessment": {
"passed": [
"F-001：历史 GameAction 查询在新提交写入之前执行；正常事务路径命中相同 actorId/type 时返回幂等结果，不再把旧 actionId 写入新轮提交表。新增跨轮重放测试验证了这一点。",
"F-002：普通重复提交路径改为查询当前 revision 的 submittedSeats，新增测试验证 pending=true。",
"F-003：顺序行动正常幂等路径和 P2002 恢复路径均返回当前 Game.revision，避免客户端 revision 回退。",
"F-004：parseGameState 在内部 version 缺失时回退 Game.schemaVersion；内部 version 存在时优先使用。新增三个迁移测试覆盖优先级。",
"auction 超额出价现在在写入 GameActionSubmission 前被拒绝，避免已知的超额出价卡轮问题。",
"outcome 正常结束时缺省补充 endReason=NORMAL 和 result=COMPLETED，保留原有字段。",
"根据提交者提供的验证记录：lint 0 errors、typecheck 通过、95 个测试文件共 573 个测试通过、Next build 成功。以上执行结果未由本轮独立运行确认。"
],
"failed": [],
"not_run": [
"多进程并发压力测试。",
"真实浏览器端到端测试。",
"生产数据迁移演练。",
"相同 actionId 并发提交及其 P2002 恢复测试。",
"机器人与真人混合对局的 pending 计算测试。",
"读取迁移后的状态是否重复迁移及数据库持久化一致性测试。",
"所有同时行动游戏的非法行动提交测试。",
"旧 outcome 数据在排行榜、客户端展示和历史对局读取中的兼容性测试。"
],
"insufficient_evidence": [
"无法仅凭本次 diff 确认所有同时行动游戏是否都不存在其他单行动即可确定的非法条件。",
"无法确认排行榜和客户端是否将 endReason/result 作为严格枚举或分支条件使用。",
"无法确认机器人座位是否进入 game.players.length 以及是否被 pendingSeats 排除。",
"无法确认迁移函数在所有现有游戏中都满足纯函数和幂等要求。"
]
},
"architecture_assessment": {
"contract_consistency": "concern",
"lifecycle_correctness": "concern",
"compatibility": "concern",
"regression_risk": "medium"
},
"final_rationale": "F-001 至 F-004 的主要正常执行路径已得到针对性修复，但 P2002 并发恢复仍存在错误响应和幂等缺口，pending 的机器人统计口径及迁移持久化契约也缺少足够保障，因此本轮暂不批准。"
}