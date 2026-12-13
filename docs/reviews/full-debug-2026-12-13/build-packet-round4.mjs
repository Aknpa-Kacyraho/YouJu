import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const root = new URL("../../../", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const candidate = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const diff = execFileSync(
  "git",
  ["-C", root, "show", "--format=fuller", "--patch", "de2ab86"],
  { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 },
).replace(/\r\n/g, "\n");

const temp = process.env.TEMP;
const diffPath = `${temp}/youju-round3-fix.diff`;
writeFileSync(diffPath, diff, "utf8");

const packet = `# 游局平台核心 · 第三轮 finding 修复复核

CANDIDATE_SHA: ${candidate}

## 0. 背景

第三轮评审针对 0d1746e，只提出 1 条 P2：

- F-001：P2002 历史审计命中分支固定 pending=false，没有使用重新计算的当前轮提交状态。

本轮只复核这一处修复。附件 \`youju-round3-fix.diff\` 是 de2ab86 的完整 diff（2 个文件）。

## 1. 修复

- P2002 的 archived 分支：pending 改为 \`submittedSeats.length < humanCount\`，与 submission 命中分支一致。
- 事务内正常 archived 分支：同样改为按当前轮真人提交数计算 pending。
- 回归测试调整：先让对手提交第二轮，再重放上一轮 actionId，断言 idempotent=true、revision 仍是当前轮、pending=true，且提交表保留对手的提交。

## 2. 验证

- auction-simultaneous 与 simultaneous-recovery：6 tests 通过。
- 全量：96 个测试文件 575 个测试通过；typecheck、lint（0 errors）、build 通过（修复后已跑 verify）。
- 生产已部署 v0.9.21（修复包含在镜像内），线上 app healthy、首页 200。

## 3. 请回答

1. 第三轮 F-001 是否已完整修复？还有没有其它分支返回不一致的 pending？
2. 本次改动是否引入新的 P0/P1 回归？
3. 如果只剩非阻断的 P3，请直接 APPROVE 并列出。

## 4. 输出格式（只输出 JSON）

\`\`\`json
{
  "schema_version": "1.0",
  "review_run_id": "评审包顶部由脚本写入的 REVIEW_RUN_ID",
  "candidate_sha": "${candidate}",
  "decision": "APPROVE | CHANGES_REQUESTED | REJECT | INSUFFICIENT_EVIDENCE",
  "findings": [],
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

规则：APPROVE 不允许存在 P0/P1；CHANGES_REQUESTED 至少一个 finding；已修复的问题不要重复报。
`;

writeFileSync(`${root}/docs/reviews/full-debug-2026-12-13/packet-round4.md`, packet, "utf8");
writeFileSync(`${temp}/review-packet.md`, packet, "utf8");
writeFileSync(
  `${temp}/review-attachments.json`,
  JSON.stringify([diffPath.replaceAll("/", "\\")], null, 2),
  "utf8",
);
console.log(JSON.stringify({ candidate, diffBytes: Buffer.byteLength(diff), packetBytes: Buffer.byteLength(packet) }, null, 2));
