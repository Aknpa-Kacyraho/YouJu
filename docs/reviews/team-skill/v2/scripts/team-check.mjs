#!/usr/bin/env node
/**
 * team-check.mjs — 只读检查 docs/team 的结构、任务定义与跨文件一致性。
 *
 * 用法:
 *   node scripts/team-check.mjs [项目根目录] [--json] [--strict] [--now YYYY-MM-DD]
 *
 * 退出码: 0 通过；1 有 ERROR（--strict 时 WARNING 也算失败）。
 * 本脚本永远不修改文件。
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const VERSION = "2.0.0";
const ACTIVE_HEADING = /^##\s+(活跃任务|Active Tasks)\s*$/i;
const ARCHIVE_HEADING = /^##\s+(已归档任务|Archived Tasks)\s*$/i;
const ACTIVE_HEADER = ["ID", "目标", "Owner", "状态", "验收标准", "证据", "依赖/阻塞"];
const ARCHIVE_HEADER = ["ID", "目标", "Owner", "状态", "完成日期", "证据"];
const ACTIVE_STATUSES = new Set(["TODO", "DOING", "REVIEW", "BLOCKED"]);
const ARCHIVE_STATUSES = new Set(["DONE", "CANCELLED"]);
const REPORT_STATUSES = new Set(["IDLE", "WORKING", "BLOCKED", "REVIEW"]);
const ID_RE = /^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TASK_REF_RE = /\b[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+\b/g;

const args = process.argv.slice(2);
if (args.includes("-h") || args.includes("--help")) {
  console.log(`用法: node scripts/team-check.mjs [项目根目录] [--json] [--strict] [--now YYYY-MM-DD]

只读检查 docs/team：
  - BOARD 活跃任务表（固定 7 列）与 archive/YYYY-MM.md（固定 6 列）
  - 任务状态、Owner、REVIEW 证据、BLOCKED 解除条件、依赖与重复 ID
  - 各角色 STATUS 固定头与 BOARD 的一致性
  - sessions.json（v2 或旧格式）、角色目录、MEMORY 容量
  - BOARD / STATUS / MEMORY 的体积与新鲜度

退出码: 0 通过；1 有 ERROR；--strict 时 WARNING 也算失败。`);
  process.exit(0);
}

const json = args.includes("--json");
const strict = args.includes("--strict");
const nowArgIndex = args.indexOf("--now");
const now = nowArgIndex >= 0 && args[nowArgIndex + 1] ? args[nowArgIndex + 1] : new Date().toISOString().slice(0, 10);
const positional = args.filter((arg, index) => {
  if (arg.startsWith("--")) return false;
  if (index > 0 && args[index - 1] === "--now") return false;
  return true;
});

if (!DATE_RE.test(now)) {
  console.error(`--now 必须是 YYYY-MM-DD: ${now}`);
  process.exit(2);
}

const root = resolve(positional[0] ?? process.cwd());
const teamDir = join(root, "docs", "team");
const errors = [];
const warnings = [];
const infos = [];

function addError(code, message, file, line) {
  errors.push({ code, message, file, line });
}
function addWarning(code, message, file, line) {
  warnings.push({ code, message, file, line });
}
function readText(path) {
  try {
    return readFileSync(path, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return null;
  }
}
function stat(path) {
  try {
    return statSync(path);
  } catch {
    return null;
  }
}
function bytesOf(path) {
  const s = stat(path);
  return s ? s.size : 0;
}
function linesOf(text) {
  return text.split(/\r?\n/);
}
function daysBetween(a, b) {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  return Math.floor((db - da) / 86_400_000);
}
function rel(path) {
  return path.slice(root.length + 1).replaceAll("\\", "/");
}
function splitRow(line) {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}
function isSeparator(line) {
  return /^\s*\|?\s*:?-{3,}/.test(line) || /^\s*\|(\s*:?-+:?\s*\|)+\s*$/.test(line);
}
function normalizeHeading(line) {
  return line.trim().replace(/\s+/g, " ");
}
function findTable(lines, headingRe, expectedHeader) {
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (headingRe.test(normalizeHeading(lines[i]))) {
      start = i;
      break;
    }
  }
  if (start < 0) return { found: false, reason: `找不到 ${headingRe.source.includes("归档") ? "## 已归档任务" : "## 活跃任务"} 章节` };
  let i = start + 1;
  while (i < lines.length && !/^\s*\|/.test(lines[i])) {
    if (/^##\s+/.test(lines[i]) && i > start + 1) {
      return { found: false, reason: "章节内没有表格" };
    }
    i++;
  }
  if (i >= lines.length) return { found: false, reason: "章节内没有表格" };
  const header = splitRow(lines[i]);
  const headerOk = header.length === expectedHeader.length && expectedHeader.every((h, idx) => header[idx] === h);
  if (!headerOk) {
    return {
      found: false,
      reason: `表头必须精确为: ${expectedHeader.join(" | ")}（实际: ${header.join(" | ")}）`,
      line: i + 1,
    };
  }
  if (!isSeparator(lines[i + 1] ?? "")) {
    return { found: false, reason: "表头下缺少分隔行", line: i + 2 };
  }
  const rows = [];
  let j = i + 2;
  while (j < lines.length && /^\s*\|/.test(lines[j])) {
    rows.push({ cells: splitRow(lines[j]), line: j + 1 });
    j++;
  }
  return { found: true, header, rows, line: i + 1 };
}

function parseTaskRow(row, expectedHeader, source, kind) {
  const { cells, line } = row;
  if (cells.length !== expectedHeader.length) {
    return { error: `列数应为 ${expectedHeader.length}，实际 ${cells.length}`, line };
  }
  const task = {
    id: cells[0],
    title: cells[1],
    owner: cells[2],
    status: cells[3],
    acceptance: kind === "active" ? cells[4] : "",
    evidence: kind === "active" ? cells[5] : cells[5],
    deps: kind === "active" ? cells[6] : "",
    completedAt: kind === "archive" ? cells[4] : null,
    source,
    line,
    kind,
  };
  return { task };
}

function extractRefs(text, knownIds) {
  const refs = [];
  for (const match of String(text ?? "").matchAll(TASK_REF_RE)) {
    const id = match[0];
    if (knownIds.has(id) || /^T-\d+$/i.test(id)) refs.push(id);
  }
  return [...new Set(refs)];
}

function hasOwner(task) {
  return task.owner && task.owner !== "-" && task.owner !== "—" && task.owner !== "待定";
}
function isEmpty(value) {
  return !value || value === "-" || value === "—" || value === "无" || value === "（空）" || value === "(空)";
}

const result = {
  version: VERSION,
  root,
  now,
  ok: false,
  counts: { active: 0, archived: 0, roles: 0, sessions: 0 },
  tasks: [],
  roles: [],
  errors,
  warnings,
  infos,
};

// ---------- 必需文件 ----------
const required = [
  ["PROTOCOL.md", join(teamDir, "PROTOCOL.md")],
  ["BOARD.md", join(teamDir, "BOARD.md")],
  ["sessions.json", join(teamDir, "sessions.json")],
];
for (const [label, path] of required) {
  if (!existsSync(path)) addError("E_MISSING_FILE", `缺少 ${label}`, rel(path));
}

// ---------- sessions ----------
const sessionsPath = join(teamDir, "sessions.json");
let sessionsMode = null;
const sessionRoles = new Map();
const sessionsText = readText(sessionsPath);
if (sessionsText !== null) {
  let sessions;
  try {
    sessions = JSON.parse(sessionsText);
  } catch (error) {
    addError("E_SESSIONS_JSON", `sessions.json 不是合法 JSON: ${error.message}`, rel(sessionsPath));
  }
  if (sessions && typeof sessions === "object" && !Array.isArray(sessions)) {
    let roleEntries = null;
    if (sessions.version === 2 && sessions.roles && typeof sessions.roles === "object") {
      sessionsMode = "v2";
      roleEntries = sessions.roles;
      if (sessions.updatedAt && !DATE_RE.test(String(sessions.updatedAt))) {
        addWarning("W_SESSIONS_DATE", "sessions.updatedAt 不是 YYYY-MM-DD", rel(sessionsPath));
      }
    } else {
      sessionsMode = "legacy";
      addWarning(
        "W_SESSIONS_LEGACY",
        "sessions.json 是旧格式；建议迁移到 { version: 2, roles: { ... } }",
        rel(sessionsPath),
      );
      roleEntries = {};
      for (const [key, value] of Object.entries(sessions)) {
        if (["_comment", "updatedAt", "architect", "version", "roles"].includes(key)) continue;
        if (value && typeof value === "object" && !Array.isArray(value)) roleEntries[key] = value;
      }
    }

    if (roleEntries) {
      for (const [role, entry] of Object.entries(roleEntries)) {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          addError("E_SESSION_ENTRY", `${role}: 必须是对象`, rel(sessionsPath));
          continue;
        }
        if (typeof entry.agent !== "string" || !entry.agent.trim()) {
          addError("E_SESSION_AGENT", `${role}: agent 必须是非空字符串`, rel(sessionsPath));
        }
        if (entry.sessionId != null && typeof entry.sessionId !== "string") {
          addError("E_SESSION_ID_TYPE", `${role}: sessionId 必须是字符串或 null`, rel(sessionsPath));
        } else if (typeof entry.sessionId === "string" && entry.sessionId.trim() && !entry.sessionId.startsWith("ses_")) {
          addWarning("W_SESSION_ID_PREFIX", `${role}: sessionId 不以 ses_ 开头`, rel(sessionsPath));
        }
        for (const field of ["createdAt", "lastVerified"]) {
          if (entry[field] != null && !DATE_RE.test(String(entry[field]))) {
            addWarning("W_SESSION_DATE", `${role}: ${field} 不是 YYYY-MM-DD`, rel(sessionsPath));
          }
        }
        sessionRoles.set(role, { ...entry, role });
      }
    }
  }
}
result.counts.sessions = sessionRoles.size;

// sessionId 重复
const seenSession = new Map();
for (const [role, entry] of sessionRoles) {
  const id = typeof entry.sessionId === "string" ? entry.sessionId.trim() : "";
  if (!id) continue;
  if (seenSession.has(id)) {
    addError("E_SESSION_DUPLICATE", `${role}: sessionId 与 ${seenSession.get(id)} 重复`, rel(sessionsPath));
  } else {
    seenSession.set(id, role);
  }
}

// ---------- 角色目录 ----------
const rolesRoot = join(teamDir, "roles");
for (const role of sessionRoles.keys()) {
  const modern = join(rolesRoot, role);
  const legacy = join(teamDir, role);
  if (stat(modern)?.isDirectory() && stat(legacy)?.isDirectory()) {
    addError(
      "E_ROLE_DUAL_LAYOUT",
      `${role}: roles/${role}/ 与 ${role}/ 同时存在；只保留一个布局`,
      rel(legacy),
    );
  }
}
const roleDirs = new Map();
if (existsSync(rolesRoot) && stat(rolesRoot)?.isDirectory()) {
  for (const name of readdirSync(rolesRoot)) {
    const dir = join(rolesRoot, name);
    if (stat(dir)?.isDirectory()) roleDirs.set(name, dir);
  }
} else if (existsSync(teamDir)) {
  for (const name of readdirSync(teamDir)) {
    if (["archive", "migration", "locks", "roles", "node_modules"].includes(name)) continue;
    const dir = join(teamDir, name);
    if (stat(dir)?.isDirectory() && existsSync(join(dir, "CHARTER.md"))) roleDirs.set(name, dir);
  }
}
for (const [role, dir] of roleDirs) {
  if (!sessionRoles.has(role)) {
    addWarning("W_ROLE_UNREGISTERED", `角色目录 ${role}/ 未在 sessions.json 登记`, rel(dir));
  }
}
for (const role of sessionRoles.keys()) {
  if (!roleDirs.has(role)) {
    addError("E_ROLE_MISSING", `${role}: sessions.json 已登记但缺少角色目录（CHARTER.md）`, rel(join(teamDir, role)));
  }
}
result.counts.roles = roleDirs.size;
result.roles = [...roleDirs.keys()];

// ---------- BOARD 解析 ----------
const boardPath = join(teamDir, "BOARD.md");
const boardText = readText(boardPath);
const allTasks = new Map();
let activeTable = null;
if (boardText !== null) {
  const boardLines = linesOf(boardText);
  activeTable = findTable(boardLines, ACTIVE_HEADING, ACTIVE_HEADER);
  if (!activeTable.found) {
    addError(
      "E_BOARD_TABLE",
      `BOARD.md 无法解析: ${activeTable.reason}。若这是旧版看板，请按 docs/team/migration/ 迁移。`,
      rel(boardPath),
      activeTable.line,
    );
  }
  const boardBytes = bytesOf(boardPath);
  if (boardBytes > 16 * 1024) {
    addWarning("W_BOARD_SIZE", `BOARD.md 为 ${(boardBytes / 1024).toFixed(1)} KB，超过 16 KB；把 DONE 移入 archive/`, rel(boardPath));
  }
  if (/#{2,}\s*(当前冲刺|进行中|待验收|阻塞|已完成)\s*$/.test(boardText)) {
    addWarning("W_BOARD_LEGACY_SECTIONS", "BOARD.md 仍有旧的状态分区；活跃任务应只保留一张主表", rel(boardPath));
  }
}

function collectTableRows(table, expectedHeader, source, kind) {
  const tasks = [];
  for (const row of table.rows) {
    const parsed = parseTaskRow(row, expectedHeader, source, kind);
    if (parsed.error) {
      addError("E_ROW_COLUMNS", `${source}:${row.line} ${parsed.error}`, rel(source), row.line);
      continue;
    }
    const task = parsed.task;
    if (!task.id || !ID_RE.test(task.id)) {
      addError("E_TASK_ID", `${source}:${row.line} 非法任务 ID: ${task.id || "(空)"}`, rel(source), row.line);
      continue;
    }
    tasks.push(task);
  }
  return tasks;
}

if (activeTable?.found) {
  const tasks = collectTableRows(activeTable, ACTIVE_HEADER, boardPath, "active");
  result.counts.active = tasks.length;
  for (const task of tasks) {
    if (allTasks.has(task.id)) {
      addError("E_TASK_DUPLICATE", `${task.id}: 在活跃板重复定义（另见 ${rel(allTasks.get(task.id).source)}:${allTasks.get(task.id).line}）`, rel(boardPath), task.line);
      continue;
    }
    allTasks.set(task.id, task);
  }
}

// 活跃任务字段与状态
for (const task of [...allTasks.values()].filter((t) => t.kind === "active")) {
  if (!ACTIVE_STATUSES.has(task.status)) {
    addError("E_STATUS", `${task.id}: 活跃板状态必须是 TODO/DOING/REVIEW/BLOCKED，实际 ${task.status || "(空)"}`, rel(task.source), task.line);
  }
  if (["DOING", "REVIEW", "BLOCKED"].includes(task.status) && !hasOwner(task)) {
    addError("E_OWNER_REQUIRED", `${task.id}: ${task.status} 必须有 Owner`, rel(task.source), task.line);
  }
  if (task.status === "REVIEW" && isEmpty(task.evidence)) {
    addError("E_REVIEW_EVIDENCE", `${task.id}: REVIEW 必须有证据路径或说明`, rel(task.source), task.line);
  }
  if (task.status === "BLOCKED" && isEmpty(task.deps)) {
    addError("E_BLOCKED_REASON", `${task.id}: BLOCKED 必须写依赖/解除条件`, rel(task.source), task.line);
  }
  if (task.title.length > 100) addWarning("W_FIELD_LENGTH", `${task.id}: 目标超过 100 字符`, rel(task.source), task.line);
  if (task.acceptance.length > 300) addWarning("W_FIELD_LENGTH", `${task.id}: 验收标准超过 300 字符`, rel(task.source), task.line);
  if (task.evidence.length > 200) addWarning("W_FIELD_LENGTH", `${task.id}: 证据超过 200 字符`, rel(task.source), task.line);
  if (task.deps.length > 200) addWarning("W_FIELD_LENGTH", `${task.id}: 依赖/阻塞超过 200 字符`, rel(task.source), task.line);
  if (task.owner) {
    for (const name of task.owner.split("+").map((s) => s.trim()).filter(Boolean)) {
      if (["总设计师", "用户", "客户", "待定"].includes(name)) continue;
      if (!sessionRoles.has(name)) {
        addWarning("W_OWNER_UNKNOWN", `${task.id}: Owner ${name} 不在 sessions.json 中`, rel(task.source), task.line);
      }
    }
  }
}
if (result.counts.active > 25) {
  addWarning("W_ACTIVE_HIGH", `活跃任务 ${result.counts.active} 个，超过 25；必须拆分、取消或归档`, rel(boardPath));
} else if (result.counts.active > 15) {
  addWarning("W_ACTIVE_MANY", `活跃任务 ${result.counts.active} 个，超过 15；检查是否需要归档`, rel(boardPath));
}

// ---------- 归档 ----------
const archiveDir = join(teamDir, "archive");
const archiveFiles = [];
if (existsSync(archiveDir) && stat(archiveDir)?.isDirectory()) {
  for (const name of readdirSync(archiveDir)) {
    if (!name.endsWith(".md")) continue;
    archiveFiles.push(join(archiveDir, name));
    if (!/^\d{4}-\d{2}\.md$/.test(name)) {
      addWarning("W_ARCHIVE_NAME", `归档文件名应为 YYYY-MM.md: ${name}`, rel(join(archiveDir, name)));
    }
  }
}
for (const path of archiveFiles) {
  const text = readText(path);
  if (text === null) continue;
  const lines = linesOf(text);
  const table = findTable(lines, ARCHIVE_HEADING, ARCHIVE_HEADER);
  if (!table.found) {
    addError("E_ARCHIVE_TABLE", `${rel(path)} 无法解析: ${table.reason}`, rel(path), table.line);
    continue;
  }
  const tasks = collectTableRows(table, ARCHIVE_HEADER, path, "archive");
  for (const task of tasks) {
    if (allTasks.has(task.id)) {
      addError("E_TASK_DUPLICATE", `${task.id}: 在归档中重复定义（另见 ${rel(allTasks.get(task.id).source)}:${allTasks.get(task.id).line}）`, rel(path), task.line);
      continue;
    }
    if (!ARCHIVE_STATUSES.has(task.status)) {
      addError("E_ARCHIVE_STATUS", `${task.id}: 归档状态必须是 DONE/CANCELLED，实际 ${task.status || "(空)"}`, rel(path), task.line);
    }
    if (!DATE_RE.test(String(task.completedAt ?? ""))) {
      addError("E_ARCHIVE_DATE", `${task.id}: 完成日期必须是 YYYY-MM-DD，实际 ${task.completedAt || "(空)"}`, rel(path), task.line);
    }
    allTasks.set(task.id, task);
  }
}
result.counts.archived = [...allTasks.values()].filter((t) => t.kind === "archive").length;
result.tasks = [...allTasks.values()].map(({ id, title, owner, status, evidence, deps, completedAt, source, line, kind }) => ({
  id, title, owner, status, evidence, deps, completedAt, kind, source: rel(source), line,
}));

// 归档文件缺失：有归档任务但没有 archive 文件（理论上不可能），或活跃板误放 DONE
if (result.counts.archived === 0 && existsSync(archiveDir)) {
  infos.push({ code: "I_ARCHIVE_EMPTY", message: "archive/ 存在但没有任何归档任务" });
}

// ---------- 依赖 ----------
const taskMap = allTasks;
for (const task of [...taskMap.values()].filter((t) => t.kind === "active")) {
  const refs = extractRefs(task.deps, new Set(taskMap.keys()));
  for (const id of refs) {
    const dep = taskMap.get(id);
    if (!dep) {
      if (/^T-\d+$/i.test(id)) {
        addError("E_DEP_MISSING", `${task.id}: 依赖 ${id} 不存在`, rel(task.source), task.line);
      }
      continue;
    }
    if (dep.status === "CANCELLED") {
      addError("E_DEP_CANCELLED", `${task.id}: 依赖 ${id} 已取消，必须人工解除依赖`, rel(task.source), task.line);
    } else if (dep.status !== "DONE" && dep.status !== "CANCELLED") {
      const message = `${task.id}: 依赖 ${id} 尚未完成（${dep.status}）`;
      if (task.status === "BLOCKED") {
        infos.push({ code: "I_DEP_OPEN", message, file: rel(task.source), line: task.line });
      } else {
        addWarning("W_DEP_OPEN", message, rel(task.source), task.line);
      }
    }
  }
}

// 循环依赖（仅在活跃任务之间；归档任务视为终点）
const visiting = new Set();
const visited = new Set();
function visit(id, stack) {
  if (visited.has(id)) return;
  if (visiting.has(id)) {
    const cycle = [...stack.slice(stack.indexOf(id)), id].join(" -> ");
    addError("E_DEP_CYCLE", `依赖循环: ${cycle}`, rel(boardPath));
    return;
  }
  visiting.add(id);
  const task = taskMap.get(id);
  if (task && task.kind === "active") {
    for (const dep of extractRefs(task.deps, new Set(taskMap.keys()))) {
      if (taskMap.get(dep)?.kind === "active") visit(dep, [...stack, dep]);
    }
  }
  visiting.delete(id);
  visited.add(id);
}
for (const task of [...taskMap.values()].filter((t) => t.kind === "active")) visit(task.id, [task.id]);

// ---------- STATUS ----------
function parseStatus(text, path) {
  const fields = new Map();
  for (const line of linesOf(text)) {
    const match = line.match(/^\s*-\s*([^:：]+)[:：]\s*(.*)$/);
    if (!match) continue;
    fields.set(match[1].trim(), match[2].trim());
  }
  if (!fields.has("更新时间")) {
    // 兼容旧版自由状态文件
    return null;
  }
  return fields;
}

const staleLimitWarn = 7;
const staleLimitError = 14;
for (const [role, dir] of roleDirs) {
  for (const file of ["CHARTER.md", "MEMORY.md", "STATUS.md"]) {
    const path = join(dir, file);
    if (!existsSync(path)) addError("E_ROLE_FILE", `${role}: 缺少 ${file}`, rel(path));
  }
  const memoryPath = join(dir, "MEMORY.md");
  const memoryText = readText(memoryPath);
  if (memoryText !== null) {
    const memoryLines = linesOf(memoryText);
    const memoryBytes = bytesOf(memoryPath);
    if (memoryBytes > 16 * 1024) {
      addWarning("W_MEMORY_SIZE", `${role}/MEMORY.md 为 ${(memoryBytes / 1024).toFixed(1)} KB，超过 16 KB`, rel(memoryPath));
    }
    if (memoryLines.length > 200) {
      addWarning("W_MEMORY_LINES", `${role}/MEMORY.md 有 ${memoryLines.length} 行，超过 200 行`, rel(memoryPath));
    }
    const longLine = memoryLines.findIndex((line) => line.length > 500);
    if (longLine >= 0) {
      addWarning("W_MEMORY_LINE", `${role}/MEMORY.md 第 ${longLine + 1} 行超过 500 字符`, rel(memoryPath), longLine + 1);
    }
  }

  const statusPath = join(dir, "STATUS.md");
  const statusText = readText(statusPath);
  if (statusText === null) continue;
  const status = parseStatus(statusText, statusPath);
  if (!status) {
    addError("E_STATUS_FORMAT", `${role}/STATUS.md 缺少固定头（- 更新时间: ...）；请按模板迁移`, rel(statusPath));
    continue;
  }
  for (const field of ["汇报状态", "当前任务", "最近产出", "验证", "阻塞 / 需要决策", "下一步", "执行中的长操作"]) {
    if (!status.has(field)) addWarning("W_STATUS_FIELD", `${role}/STATUS.md 缺少字段「${field}」`, rel(statusPath));
  }
  const updated = status.get("更新时间") ?? "";
  const updatedDate = updated.match(/\d{4}-\d{2}-\d{2}/)?.[0];
  if (!updatedDate || !DATE_RE.test(updatedDate)) {
    addError("E_STATUS_DATE", `${role}/STATUS.md 更新时间不是 YYYY-MM-DD: ${updated}`, rel(statusPath));
  } else {
    const days = daysBetween(updatedDate, now);
    if (days > staleLimitWarn) {
      addWarning("W_STATUS_STALE", `${role}/STATUS.md 已 ${days} 天未更新（更新于 ${updatedDate}）`, rel(statusPath));
    }
    const roleTasks = [...taskMap.values()].filter((t) => t.kind === "active" && t.owner?.split("+").map((s) => s.trim()).includes(role));
    const doing = roleTasks.find((t) => t.status === "DOING");
    const reportState = status.get("汇报状态") ?? "";
    if (days > staleLimitError && (reportState === "WORKING" || doing)) {
      addError("E_STATUS_STALE", `${role}/STATUS.md 已 ${days} 天未更新，但仍有进行中任务`, rel(statusPath));
    }
    if (reportState && !REPORT_STATUSES.has(reportState)) {
      addError("E_STATUS_ENUM", `${role}/STATUS.md 汇报状态非法: ${reportState}`, rel(statusPath));
    }
    const current = status.get("当前任务") ?? "";
    const currentId = isEmpty(current) ? null : current.match(ID_RE)?.[0] ?? current;
    if (!currentId) {
      if (reportState === "WORKING") {
        addError("E_STATUS_CONTRADICTION", `${role}/STATUS.md 汇报状态为 WORKING 但当前任务为空`, rel(statusPath));
      } else if (reportState === "BLOCKED" || reportState === "REVIEW") {
        addWarning("W_STATUS_EMPTY_TASK", `${role}/STATUS.md 汇报状态为 ${reportState} 但当前任务为空`, rel(statusPath));
      }
    } else {
      const task = taskMap.get(currentId);
      if (!task) {
        addError("E_STATUS_TASK_MISSING", `${role}/STATUS.md 当前任务 ${currentId} 不在 BOARD/归档中`, rel(statusPath));
      } else {
        const owners = task.owner?.split("+").map((s) => s.trim()) ?? [];
        if (!owners.includes(role)) {
          addError("E_STATUS_OWNER", `${role}/STATUS.md 当前任务 ${currentId} 的 Owner 是 ${task.owner}，不匹配`, rel(statusPath));
        }
        if (task.status === "CANCELLED") {
          addError("E_STATUS_CANCELLED", `${role}/STATUS.md 当前任务 ${currentId} 已取消`, rel(statusPath));
        } else if (task.status === "TODO") {
          infos.push({ code: "I_STATUS_TODO", message: `${role}/STATUS.md 当前任务 ${currentId} 仍是 TODO`, file: rel(statusPath) });
        } else if (task.status === "DONE") {
          infos.push({ code: "I_STATUS_DONE", message: `${role}/STATUS.md 当前任务 ${currentId} 已完成，更新 STATUS`, file: rel(statusPath) });
        }
        if (doing && doing.id !== currentId) {
          addWarning("W_STATUS_DRIFT", `${role}/STATUS.md 当前任务是 ${currentId}，但 BOARD 中该角色有 DOING 任务 ${doing.id}`, rel(statusPath));
        }
      }
    }
    const longOp = status.get("执行中的长操作") ?? "";
    if (!isEmpty(longOp) && !/^(无|没有|none)$/i.test(longOp)) {
      addWarning("W_STATUS_LONGOP", `${role}/STATUS.md 报告有执行中的长操作，恢复前确认: ${longOp}`, rel(statusPath));
    }
  }
}

// ---------- HANDOFF ----------
const handoffPath = join(teamDir, "HANDOFF.md");
const handoffText = readText(handoffPath);
if (handoffText === null) {
  infos.push({ code: "I_HANDOFF_MISSING", message: "没有 HANDOFF.md（可选；父会话压缩时建议有）", file: rel(handoffPath) });
} else {
  const handoff = parseStatus(handoffText, handoffPath);
  if (!handoff) {
    addWarning("W_HANDOFF_FORMAT", "HANDOFF.md 缺少固定头（- 更新时间: ...）", rel(handoffPath));
  } else {
    for (const field of ["当前目标", "下一步"]) {
      if (!handoff.get(field)) {
        addWarning("W_HANDOFF_FIELDS", `HANDOFF.md 缺少字段「${field}」`, rel(handoffPath));
      }
    }
    const updated = handoff.get("更新时间") ?? "";
    if (!DATE_RE.test(updated.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? "")) {
      addWarning("W_HANDOFF_DATE", "HANDOFF.md 更新时间不是 YYYY-MM-DD", rel(handoffPath));
    }
  }
}

// ---------- 汇总 ----------
result.ok = errors.length === 0;
if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`团队检查: ${teamDir}`);
  console.log(`任务: 活跃 ${result.counts.active} / 归档 ${result.counts.archived} / 总计 ${allTasks.size}`);
  console.log(`角色: ${result.roles.length} 个（${result.roles.join(", ") || "无"}）`);
  for (const info of infos) console.log(`  INFO ${info.message}`);
  for (const warning of warnings) console.log(`  WARN [${warning.code}] ${warning.message}${warning.file ? ` (${warning.file}${warning.line ? `:${warning.line}` : ""})` : ""}`);
  for (const error of errors) console.log(`  FAIL [${error.code}] ${error.message}${error.file ? ` (${error.file}${error.line ? `:${error.line}` : ""})` : ""}`);
  console.log(
    errors.length
      ? `结果: ${errors.length} 个错误，${warnings.length} 个警告`
      : `结果: 通过（${warnings.length} 个警告）`,
  );
}
process.exitCode = errors.length || (strict && warnings.length) ? 1 : 0;
