#!/usr/bin/env node
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);

if (args.includes("-h") || args.includes("--help")) {
  console.log(`用法: node scripts/team-check.mjs [项目根目录] [--json]

只读检查 docs/team 的结构一致性：
  PROTOCOL.md / BOARD.md / sessions.json
  每个登记角色的 CHARTER.md / MEMORY.md / STATUS.md
  sessionId 重复、日期格式、未登记角色目录

退出码: 0 通过；1 有错误。`);
  process.exit(0);
}

const json = args.includes("--json");
const positional = args.filter((arg) => !arg.startsWith("-"));
const root = resolve(positional[0] ?? process.cwd());
const teamDir = join(root, "docs", "team");
const errors = [];
const warnings = [];
const passed = [];

function checkFile(path, label) {
  if (existsSync(path)) {
    passed.push(label);
  } else {
    errors.push(`缺少 ${label}: ${path}`);
  }
}

for (const name of ["PROTOCOL.md", "BOARD.md", "sessions.json"]) {
  checkFile(join(teamDir, name), name);
}

let sessions = null;
const sessionsPath = join(teamDir, "sessions.json");
if (existsSync(sessionsPath)) {
  try {
    sessions = JSON.parse(readFileSync(sessionsPath, "utf8"));
  } catch (error) {
    errors.push(`sessions.json 不是合法 JSON: ${error.message}`);
  }
}

const roles = [];
if (sessions && typeof sessions === "object") {
  if (sessions.updatedAt && !/^\d{4}-\d{2}-\d{2}$/.test(String(sessions.updatedAt))) {
    warnings.push("sessions.json 的 updatedAt 不是 YYYY-MM-DD");
  }

  for (const [role, entry] of Object.entries(sessions)) {
    if (role.startsWith("_") || role === "architect" || role === "updatedAt") continue;
    if (!entry || typeof entry !== "object") {
      errors.push(`${role}: 必须是对象`);
      continue;
    }
    if (typeof entry.agent !== "string" || !entry.agent.trim()) {
      errors.push(`${role}: agent 必须是非空字符串`);
    }
    if (entry.sessionId != null && typeof entry.sessionId !== "string") {
      errors.push(`${role}: sessionId 必须是字符串或 null`);
    }
    roles.push([role, entry]);
  }

  if (roles.length === 0) {
    warnings.push("sessions.json 没有登记任何下属角色");
  }

  const seenSessions = new Map();
  for (const [role, entry] of roles) {
    if (typeof entry.sessionId === "string" && entry.sessionId.trim()) {
      const sessionId = entry.sessionId.trim();
      if (!sessionId.startsWith("ses_")) {
        warnings.push(`${role}: sessionId 不以 ses_ 开头，确认是否为 OpenCode 会话`);
      }
      if (seenSessions.has(sessionId)) {
        errors.push(`${role}: sessionId 与 ${seenSessions.get(sessionId)} 重复`);
      } else {
        seenSessions.set(sessionId, role);
      }
    }
    for (const file of ["CHARTER.md", "MEMORY.md", "STATUS.md"]) {
      checkFile(join(teamDir, role, file), `${role}/${file}`);
    }
  }

  if (existsSync(teamDir)) {
    for (const name of readdirSync(teamDir)) {
      const dir = join(teamDir, name);
      if (!statSync(dir).isDirectory() || name === "locks") continue;
      if (!roles.some(([role]) => role === name)) {
        warnings.push(`docs/team/${name}/ 存在但未在 sessions.json 登记`);
      }
    }
  }
}

const boardPath = join(teamDir, "BOARD.md");
if (existsSync(boardPath)) {
  const board = readFileSync(boardPath, "utf8");
  if (!/(TODO|DOING|REVIEW|DONE|BLOCKED)/.test(board)) {
    warnings.push("BOARD.md 没有状态关键字");
  }
  if (/DOING/.test(board) && !/Owner/i.test(board)) {
    warnings.push("BOARD.md 提到 DOING 但没有 Owner 列，无法确认责任人");
  }
}

const result = { root, ok: errors.length === 0, errors, warnings, passed };

if (json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  console.log(`团队检查: ${teamDir}`);
  for (const line of passed) console.log(`  OK   ${line}`);
  for (const line of warnings) console.log(`  WARN ${line}`);
  for (const line of errors) console.log(`  FAIL ${line}`);
  console.log(
    errors.length
      ? `结果: ${errors.length} 个错误，${warnings.length} 个警告`
      : `结果: 通过（${warnings.length} 个警告）`,
  );
}

process.exitCode = errors.length ? 1 : 0;
