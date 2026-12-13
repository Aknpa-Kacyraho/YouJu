import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const candidate = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const diff = execFileSync(
  "git",
  ["-C", root, "show", "--format=fuller", "--stat", "--patch", candidate],
  { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
).replace(/\r\n/g, "\n");

const temp = process.env.TEMP;
const diffPath = `${temp}/youju-round1-fixes.diff`;
writeFileSync(diffPath, diff, "utf8");

const packet = `# 游局平台核心 · 第一轮修复复核

CANDIDATE_SHA: ${candidate}

## 0. 你的角色

你是同一项目的独立评审者。上一轮你（或同一评审协议）对平台核心提出 4 条 finding：

- F-001 P1：同时行动跨轮重放 actionId 会在结算写审计时撞唯一约束，导致对局永久卡住。
- F-002 P2：同时行动重复提交的幂等响应固定 pending=false，与实际等待状态相反。
- F-003 P2：顺序行动重复 actionId 返回历史 revision + 当前 status，可能让客户端 revision 回退。
- F-004 P1：parseGameState 只读 state 内部 version，不读数据库 Game.schemaVersion，旧状态迁移可能不执行。

本轮只复核修复，不重新做全量架构评审。附件 \`youju-round1-fixes.diff\` 是本次提交的完整 diff（代码 + 测试）。

## 1. 修复摘要（需要你验证，不要直接采信）

1. 同时行动：提交前查询历史 GameAction（gameId, actionId）。命中且 actor/type 一致按幂等返回当前 revision/status；不一致返回 409。P2002 兜底也按同样方式恢复。
2. 重复提交：pending 改为按当前轮已提交座位数与该局玩家数比较；返回实际 submittedSeats。
3. 顺序行动：幂等响应返回当前 Game.revision，而不是历史 revisionAfter。
4. 状态迁移：parseGameState 优先 state 内部 version，缺失时回退到 Game.schemaVersion；行动写回时同步 schemaVersion。
5. 新增可选契约 validateAction：同时行动在写入提交表前做单行动校验；auction 用它拒绝超额出价，避免结算时才失败导致提交无法覆盖。
6. 平台写入 outcome 时补齐 endReason=NORMAL / result=COMPLETED（缺省才补，旧字段保留）。

## 2. 验证证据

- 新增回归测试：超额出价提交即拒绝且不写提交表；重复提交 pending=true；跨轮 actionId 重放不再卡局；顺序幂等返回当前 revision；无内部 version 的状态用 DB schemaVersion 迁移。
- 本地 \`npm.cmd run verify\`：lint 0 errors；typecheck 通过；95 个测试文件 573 个测试通过；Next build 成功。
- 未执行：多进程并发压力测试、真实浏览器端到端、生产数据迁移演练。

## 3. 请重点回答

1. F-001 修复是否真的消除卡局？还有哪些入口能让旧 actionId 进入提交表？
2. pending 的计算是否在所有座位/机器人组合下正确？
3. 返回当前 revision 是否破坏客户端已有的幂等假设？有没有更兼容的做法？
4. schemaVersion 的优先级是否合理？读取迁移后不立即写回 schemaVersion 是否会重复迁移或产生不一致？
5. validateAction 是否过度设计或遗漏了其他必须在提交前拒绝的行动？其他同时行动游戏不实现它是否安全？
6. outcome 归一化是否会让旧对局/排行榜/客户端出现不兼容？
7. 是否引入新的 P0/P1 回归？

## 4. 输出格式（只输出一个 JSON）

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
- 如果上一轮问题已修复，请明确在 test_assessment.passed 或 final_rationale 中说明，不要重复报同一问题。
- P3 只保留确实值得改的，不要凑数。
`;

writeFileSync(`${root}/docs/reviews/full-debug-2026-12-13/packet-round2.md`, packet, "utf8");
writeFileSync(`${temp}/review-packet.md`, packet, "utf8");
writeFileSync(
  `${temp}/review-attachments.json`,
  JSON.stringify([diffPath.replaceAll("/", "\\")], null, 2),
  "utf8",
);
console.log(JSON.stringify({ candidate, diffBytes: Buffer.byteLength(diff), packetBytes: Buffer.byteLength(packet) }, null, 2));
