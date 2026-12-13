import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = process.argv[2] ?? "D:\\Game\\Webgames";
const source = join(root, "docs", "team", "migration", "2026-12-02", "BOARD.md");
const outDir = join(root, "docs", "reviews", "team-skill", "migration-output");
const outArchive = join(outDir, "archive");
mkdirSync(outArchive, { recursive: true });

const text = readFileSync(source, "utf8").replace(/^\uFEFF/, "");
const lines = text.split(/\r?\n/);

function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}
function isSeparator(line) {
  return /^\s*\|?\s*:?-{3,}/.test(line);
}
function normalize(raw) {
  const s = String(raw ?? "").trim();
  if (/^ACCEPTED/i.test(s)) return "DONE";
  if (/^DEPLOYED\s*\/\s*PENDING/i.test(s)) return "REVIEW";
  if (/^DONE/i.test(s)) return "DONE";
  if (/^REVIEW/i.test(s)) return "REVIEW";
  if (/^BLOCKED/i.test(s)) return "BLOCKED";
  if (/^TODO/i.test(s)) return "TODO";
  if (/^CANCELLED/i.test(s)) return "CANCELLED";
  return "UNKNOWN";
}
function dateOf(value) {
  return String(value ?? "").match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
}
function clean(value) {
  return String(value ?? "")
    .replaceAll("\r", " ")
    .replaceAll("\n", " ")
    .replaceAll("|", "/")
    .trim();
}
function shorten(value, max) {
  const s = clean(value);
  return s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;
}
function extractEvidence(value) {
  const s = String(value ?? "");
  const candidates = [
    ...s.matchAll(/`([^`]+\.(?:md|png|jpg|json|ts|tsx))`/g),
    ...s.matchAll(/(?:docs|reports)\/[^\s；;，,]+/g),
    ...s.matchAll(/([A-Za-z0-9_.-]+\.md)/g),
  ].map((m) => m[1] ?? m[0]);
  return candidates[0] ?? "-";
}

const records = [];
let header = null;
for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  if (!/^\s*\|/.test(line)) {
    header = null;
    continue;
  }
  if (isSeparator(line)) continue;
  const cells = splitRow(line);
  if (cells[0] === "ID") {
    header = cells;
    continue;
  }
  if (!header) continue;
  if (cells.length !== header.length) continue;
  const row = {};
  header.forEach((key, index) => {
    row[key] = cells[index];
  });
  const id = row.ID?.trim();
  if (!id || !/^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+$/.test(id)) continue;
  const rawStatus = row["状态"] ?? (row["完成时间"] ? "DONE" : row["原因"] && !row["验收标准"] ? "BLOCKED" : "");
  records.push({
    id,
    title: row["任务"] ?? row["目标"] ?? "",
    owner: row.Owner ?? "",
    rawStatus,
    status: normalize(rawStatus),
    acceptance: row["验收标准"] ?? "",
    evidence: row["证据"] ?? "",
    completed: row["完成时间"] ?? "",
    reason: row["原因"] ?? "",
    source: `docs/team/migration/2026-12-02/BOARD.md:${i + 1}`,
    line: i + 1,
  });
}

const byId = new Map();
for (const record of records) {
  if (!byId.has(record.id)) byId.set(record.id, []);
  byId.get(record.id).push(record);
}

const overrides = {
  "T-012": {
    status: "DONE",
    completedAt: "2026-12-02",
    evidence: "team-orchestrator skill 已落地；2026-11-29 恢复记录",
    note: "原 BLOCKED 前置已满足（skill + 恢复一次），人工确认",
  },
  "T-105": {
    status: "DONE",
    completedAt: "2026-11-29",
    evidence: "t-105-music-studio.md",
    note: "ACCEPTED 统一为 DONE",
  },
  "STUDIO-MEDIA-02": {
    status: "REVIEW",
    completedAt: null,
    evidence: "studio-media-m2.md",
    note: "DEPLOYED / PENDING PRODUCTION ACCEPTANCE 归 REVIEW",
  },
  "T-111": {
    status: "REVIEW",
    completedAt: null,
    evidence: "mobile-tap-flash.md",
    note: "REVIEW 保留，真机待确认",
  },
};

const statusPriority = ["DONE", "REVIEW", "BLOCKED", "TODO", "CANCELLED", "UNKNOWN"];
const tasks = [];
for (const [id, group] of byId) {
  const override = overrides[id];
  let status;
  if (override) status = override.status;
  else if (group.some((r) => r.status === "DONE")) status = "DONE";
  else status = statusPriority.find((s) => group.some((r) => r.status === s)) ?? "UNKNOWN";

  const completedRecord = group.find((r) => r.completed);
  const statusDate = group.map((r) => dateOf(r.rawStatus)).find(Boolean);
  let completedAt = override?.completedAt ?? dateOf(completedRecord?.completed) ?? statusDate ?? null;
  if ((status === "DONE" || status === "CANCELLED") && !completedAt) completedAt = "2026-11-30";

  const titles = group.map((r) => clean(r.title)).filter(Boolean);
  const title = titles.sort((a, b) => a.length - b.length)[0] ?? id;
  const owners = group.map((r) => clean(r.owner)).filter(Boolean);
  const rawOwner = clean(completedRecord?.owner) || owners[0] || "总设计师";
  const owner = rawOwner.replace(/（[^）]*）/g, "").trim() || rawOwner;
  const acceptance = group.map((r) => clean(r.acceptance)).filter(Boolean).sort((a, b) => b.length - a.length)[0] ?? "";
  const evidence =
    override?.evidence ||
    clean(completedRecord?.evidence) ||
    clean(group.map((r) => r.evidence).find(Boolean)) ||
    extractEvidence(acceptance) ||
    "-";
  const reason = group.map((r) => clean(r.reason)).filter(Boolean).sort((a, b) => b.length - a.length)[0] ?? "";
  const deps =
    status === "BLOCKED"
      ? reason || acceptance || "待补充解除条件"
      : reason || "-";

  tasks.push({
    id,
    title: shorten(title, 100),
    owner,
    status,
    acceptance: shorten(acceptance || title, 300),
    evidence: shorten(evidence, 200),
    deps: shorten(deps, 200),
    completedAt,
    records: group,
    resolution: override ? "MANUAL" : "AUTO",
    note: override?.note ?? "",
  });
}

const active = tasks
  .filter((t) => ["TODO", "DOING", "REVIEW", "BLOCKED", "UNKNOWN"].includes(t.status))
  .sort((a, b) => {
    const order = { REVIEW: 0, BLOCKED: 1, TODO: 2, UNKNOWN: 3 };
    return (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.id.localeCompare(b.id, "en", { numeric: true });
  });
const archived = tasks
  .filter((t) => ["DONE", "CANCELLED"].includes(t.status))
  .sort((a, b) => String(a.completedAt).localeCompare(String(b.completedAt)) || a.id.localeCompare(b.id, "en", { numeric: true }));

function table(rows, kind) {
  const header = kind === "active"
    ? "| ID | 目标 | Owner | 状态 | 验收标准 | 证据 | 依赖/阻塞 |"
    : "| ID | 目标 | Owner | 状态 | 完成日期 | 证据 |";
  const sep = kind === "active"
    ? "|---|---|---|---|---|---|---|"
    : "|---|---|---|---|---|---|";
  const body = rows.map((t) =>
    kind === "active"
      ? `| ${t.id} | ${t.title} | ${t.owner} | ${t.status} | ${t.acceptance} | ${t.evidence} | ${t.deps} |`
      : `| ${t.id} | ${t.title} | ${t.owner} | ${t.status} | ${t.completedAt} | ${t.evidence} |`,
  );
  return [header, sep, ...body].join("\n");
}

const board = `# Active Board

> 唯一任务真相。只放活跃任务：TODO / DOING / REVIEW / BLOCKED。
> DONE / CANCELLED 当天移入 archive/YYYY-MM.md。
> 列固定；单元格不换行；多段内容放 reports/T-xxx.md。

## 活跃任务

${table(active, "active")}
`;
writeFileSync(join(outDir, "BOARD.md"), board, "utf8");

const byMonth = new Map();
for (const task of archived) {
  const month = String(task.completedAt).slice(0, 7);
  if (!byMonth.has(month)) byMonth.set(month, []);
  byMonth.get(month).push(task);
}
for (const [month, rows] of [...byMonth.entries()].sort()) {
  const content = `# Archive ${month}

> 已完成/取消任务归档。ID 全项目只定义一次。

## 已归档任务

${table(rows, "archive")}
`;
  writeFileSync(join(outArchive, `${month}.md`), content, "utf8");
}

const oldSessions = JSON.parse(readFileSync(join(root, "docs", "team", "migration", "2026-12-02", "sessions.json"), "utf8"));
const roles = {};
for (const [key, value] of Object.entries(oldSessions)) {
  if (["_comment", "updatedAt", "architect"].includes(key)) continue;
  if (!value || typeof value !== "object" || Array.isArray(value)) continue;
  roles[key] = {
    agent: value.agent,
    sessionId: value.sessionId ?? null,
    createdAt: value.createdAt ?? "2026-11-26",
    lastVerified: null,
  };
}
writeFileSync(
  join(outDir, "sessions.json"),
  JSON.stringify({ version: 2, updatedAt: "2026-12-02", roles }, null, 2) + "\n",
  "utf8",
);

const csv = [
  "id,old_status,new_status,owner,resolution,evidence",
  ...tasks.map((t) => {
    const oldStatus = [...new Set(t.records.map((r) => r.rawStatus || r.status))].join(" / ");
    return [t.id, oldStatus, t.status, t.owner, t.resolution, t.note || t.records[0]?.source || ""]
      .map((v) => `"${String(v).replaceAll('"', '""')}"`)
      .join(",");
  }),
].join("\n");
writeFileSync(join(outDir, "reconciliation.csv"), `${csv}\n`, "utf8");

const unknown = tasks.filter((t) => t.status === "UNKNOWN");
const report = `# BOARD 迁移报告（2026-12-02）

- 原始任务记录: ${records.length}
- 不同任务 ID: ${tasks.length}
- 活跃任务: ${active.length}
- 归档任务: ${archived.length}
- 人工确认: ${tasks.filter((t) => t.resolution === "MANUAL").length}
- UNKNOWN 状态: ${unknown.length}
- 归档月份: ${[...byMonth.keys()].sort().join(", ")}

## 人工确认

${tasks.filter((t) => t.resolution === "MANUAL").map((t) => `- ${t.id}: ${t.note}`).join("\n") || "- 无"}

## 需要复核

${unknown.length ? unknown.map((t) => `- ${t.id}: 状态无法识别`).join("\n") : "- 无"}

> 原始文件在 docs/team/migration/2026-12-02/，未修改。迁移输出在 docs/reviews/team-skill/migration-output/。
`;
writeFileSync(join(outDir, "report.md"), report, "utf8");

console.log(report);
console.log(`输出: ${outDir}`);
