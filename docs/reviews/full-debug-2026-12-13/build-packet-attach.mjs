import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const read = (path) => readFileSync(`${root}/${path}`, "utf8").replace(/\r\n/g, "\n");

const candidate = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();

const files = [
  "src/games/contract.ts",
  "src/platform/engine/definitions.ts",
  "src/platform/engine/game-action.ts",
  "src/platform/engine/game-simultaneous.ts",
  "src/platform/engine/game-cleanup.ts",
  "src/platform/engine/game-abandon.ts",
  "src/platform/engine/game-view.ts",
  "src/platform/engine/start-game.ts",
  "src/platform/engine/room-game.ts",
  "src/platform/engine/types.ts",
  "src/platform/db/client.ts",
  "src/platform/engine/constants.ts",
  "src/app/api/games/[gameId]/route.ts",
  "src/app/api/games/[gameId]/actions/route.ts",
];

const source = files
  .map((path) => `### FILE: ${path}\n\n\`\`\`ts\n${read(path)}\n\`\`\`\n`)
  .join("\n");

const temp = process.env.TEMP;
const sourcePath = `${temp}/youju-platform-core.txt`;
writeFileSync(sourcePath, source, "utf8");
writeFileSync(
  `${temp}/review-attachments.json`,
  JSON.stringify([sourcePath.replaceAll("/", "\\")], null, 2),
  "utf8",
);

const packet = `# 游局（YouJu）平台核心 · 独立代码评审请求

CANDIDATE_SHA: ${candidate}

## 0. 你的角色

你是一名资深 Node.js / TypeScript / SQLite 后端评审者。附件 \`youju-platform-core.txt\` 是本次候选实现的**完整源码**（14 个文件，按 FILE 标记分隔）。请对它做一次严格的正确性评审，目标是发现真实缺陷，而不是提出重构或无边界优化。

## 1. 产品与架构约束（硬约束，违反即 P0/P1）

- 单人维护的 Next.js 16 + Prisma 7 + better-sqlite3 应用，**单实例**部署（1 个 Node 进程，SQLite 文件库）。不要建议 Redis、消息队列、微服务、多实例、事件溯源重写。
- **服务器权威**：客户端只提交意图；合法性、随机、计时、胜负、结算全在服务端。客户端传来的 userId/seat/role/gameId/revision 不可信。
- **信息隐藏**：完整 Game.state 永不进入 API/SSE/RSC/日志。每个 viewer 只通过 project(state, viewer) 取视图。
- **数据库是唯一真相**：先写库再返回成功；SSE 只是通知；重启后必须能从 DB 恢复。
- 状态必须 JSON 可序列化；游戏内禁止 Math.random()/Date.now()，平台注入 seed/now。
- 兼容性是硬要求：**不能破坏进行中的旧对局**。state 结构变更要 stateVersion + migrateState；API 响应字段只能加不能删。
- 不引入新依赖，不做无关重构，不要求补大量抽象层。

## 2. 需要评审的关键路径

1. 顺序动作：鉴权、幂等（actionId）、乐观并发（revision 条件更新）、事务边界、结束后房间状态、SSE 发布时机。
2. 同时行动：提交表唯一约束、全员提交检测、机器人补位、结算一次、审计写入、并发提交/重复提交。
3. 生命周期清理：在线判定、全员离线宽限、单人离线宽限、daily 例外、stale 活动、扫描重启状态、expectedRevision 防覆盖。
4. 结束对局：认输/取消/正常结束的 outcome 一致性、Room 状态、幂等。
5. 视图投影：是否可能泄漏完整 state；submittedSeats 的语义；finished 判定。
6. 开局：并发开局、房间条件更新、孤儿 Game、重复请求幂等。
7. SQLite 配置与重试：busy_timeout、WAL、P2028/P2034 重试是否会重复执行副作用。

## 3. 已知背景（事实，不是让你确认的结论）

- better-sqlite3 adapter 是进程内同步单连接，事务由 Prisma 交互式事务包裹。
- 测试覆盖：94 个测试文件，包含 engine、game-lifecycle、auction-simultaneous、sync-simultaneous、game-api、p4-2 SSE 撤权等。
- 线上已有真实玩家对局；不能停机迁移，不能清库。
- 已知历史问题：部分游戏规则写 outcome 时缺少 endReason/result；平台读取端做了 winnerSeats 归一化。

## 4. 请重点回答

1. 同时行动在 SQLite 单连接下是否真的不会出现「双方都 pending、永远不结算」或「后提交被推进下一轮」？给出具体交错时序。
2. 顺序动作的重复 actionId 幂等分支，返回的 revision/status 是否可能误导客户端？重试路径是否有重复副作用？
3. 生命周期清理是否存在会**误解散进行中对局**的路径？特别是轮询 presence、daily、机器人、房间状态异常、进程重启。
4. 结束对局时 outcome / state 内 outcome / DB outcome 三者是否一致，是否会让赛后 UI 或排行榜拿到错误数据？
5. 开局并发是否可能留下孤儿 Game 或让房间指向错误对局？
6. 有没有会直接导致 500、丢行动、丢结算、越权读写的真实 bug？
7. 对旧数据/旧客户端的兼容风险。

## 5. 输出格式（只输出一个 JSON，不要 JSON 外文字）

\`\`\`json
{
  "schema_version": "1.0",
  "review_run_id": "评审包顶部由脚本写入的 REVIEW_RUN_ID",
  "candidate_sha": "${candidate}",
  "decision": "APPROVE | CHANGES_REQUESTED | REJECT | INSUFFICIENT_EVIDENCE",
  "findings": [
    {
      "id": "F-001",
      "severity": "P0 | P1 | P2 | P3",
      "file": "src/...",
      "location": "line or symbol",
      "description": "具体问题",
      "evidence": ["可核验的代码/时序证据"],
      "required_change": "最小修复要求",
      "category": "correctness | security | architecture | compatibility | test_gap | other",
      "confidence": "high | medium | low",
      "blocking": true
    }
  ],
  "test_assessment": {
    "passed": [],
    "failed": [],
    "not_run": [],
    "insufficient_evidence": []
  },
  "architecture_assessment": {
    "contract_consistency": "pass | concern | fail",
    "lifecycle_correctness": "pass | concern | fail",
    "compatibility": "pass | concern | fail",
    "regression_risk": "low | medium | high"
  },
  "final_rationale": "一句话结论"
}
\`\`\`

规则：
- APPROVE 不允许存在 P0/P1；CHANGES_REQUESTED 至少一个 finding。
- 每个 finding 必须有唯一 id、合法 severity、真实文件、至少一条可核验证据、最小修复要求。
- 没有证据的猜测标 confidence=low 并说明；无法判断用 INSUFFICIENT_EVIDENCE。
- P3 只保留确实值得改的，不要凑数。
`;

writeFileSync(`${root}/docs/reviews/full-debug-2026-12-13/packet-round1-attach.md`, packet, "utf8");
writeFileSync(`${temp}/review-packet.md`, packet, "utf8");
console.log(JSON.stringify({ candidate, sourceBytes: Buffer.byteLength(source), packetBytes: Buffer.byteLength(packet) }, null, 2));
