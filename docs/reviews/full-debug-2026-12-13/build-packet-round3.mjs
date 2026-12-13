import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const candidate = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const base = execFileSync("git", ["-C", root, "rev-parse", "HEAD~3"], {
  encoding: "utf8",
}).trim();
const diff = execFileSync(
  "git",
  ["-C", root, "diff", base, candidate, "--", "src", "tests"],
  { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
).replace(/\r\n/g, "\n");

const temp = process.env.TEMP;
const diffPath = `${temp}/youju-round2-fixes.diff`;
writeFileSync(diffPath, diff, "utf8");

const packet = `# 游局平台核心 · 第二轮修复复核

CANDIDATE_SHA: ${candidate}

## 0. 背景

第二轮评审针对提交 db659c1，提出 4 条 P2：

- F-005：同时行动 P2002 兜底分支固定 pending=false/submittedSeats=[]，且并发重复提交未恢复幂等。
- F-006：pending 用 game.players.length 比较，机器人在场时可能误报 pending。
- F-007：读取路径迁移不持久化，迁移函数重复执行缺少契约与测试。
- F-008：只有 auction 实现了 validateAction，其他同时行动游戏仍可能在结算时才失败并卡住提交。

附件 \`youju-round2-fixes.diff\` 是 db659c1 之后到当前 HEAD 的代码改动（不含评审记录）。

## 1. 本轮修复（需要你验证）

1. 平台兜底：resolveRound 失败时，在事务内清空本轮全部 GameActionSubmission，提交事务后返回 422（details.resetRound=true），并发布 game.updated 让客户端刷新。这样未实现 validateAction 的游戏也不会永久卡轮。
2. P2002 恢复：重新计算当前轮提交座位；历史审计命中返回幂等 + 当前提交状态；当前轮提交命中（并发重复提交）也返回幂等 + 正确 pending。
3. pending：只按非机器人座位数计算，避免机器人把等待状态算错。
4. 新增 validateAction：reverse-tavern（章节行动格式/座位/结束态）与 cat-mouse（逃跑者/追捕者单行动规则）在提交前校验；auction 已在上一轮实现。
5. 迁移契约：补充连续两次迁移结果一致的测试；注释明确 migrateState 必须是纯函数。行动写回时同时持久化 state 与 schemaVersion。
6. 新增集成测试：未实现 validateAction 的 sync 游戏在结算失败后提交表被清空、可重新提交。

## 2. 验证

- 本地：96 个测试文件 575 个测试通过；typecheck 通过；lint 0 errors；build 成功（上一轮 verify 后仅增量改动，已跑相关测试）。
- 未执行：多进程并发压测、真实浏览器端到端、生产迁移演练。

## 3. 请重点回答

1. 清空本轮提交并在事务外返回 422 是否会造成新的竞态或让合法玩家困惑？有没有更好的最小方案？
2. P2002 恢复分支是否覆盖了 submission 唯一约束的两种冲突？是否仍可能返回错误 pending？
3. pending 只数真人是否在“全机器人”或“机器人缺失 botAction”场景下出错？
4. reverse-tavern/cat-mouse 的 validateAction 是否与 resolveRound 的校验一致？有没有漏掉的单行动非法条件？
5. 迁移“读取时纯函数迁移、写入时持久化”的契约是否足够？是否需要读取时写回？
6. 是否还有 P0/P1 回归？

## 4. 输出格式（只输出 JSON）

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
- 已修复的问题不要重复报；只报本轮仍存在的真实问题。
- 每个 finding 必须有唯一 id、合法 severity、真实文件、至少一条可核验证据、最小修复要求。
- P3 只保留确实值得改的，不要凑数。
`;

writeFileSync(`${root}/docs/reviews/full-debug-2026-12-13/packet-round3.md`, packet, "utf8");
writeFileSync(`${temp}/review-packet.md`, packet, "utf8");
writeFileSync(
  `${temp}/review-attachments.json`,
  JSON.stringify([diffPath.replaceAll("/", "\\")], null, 2),
  "utf8",
);
console.log(JSON.stringify({ base, candidate, diffBytes: Buffer.byteLength(diff), packetBytes: Buffer.byteLength(packet) }, null, 2));
