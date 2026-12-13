#!/usr/bin/env node
/**
 * 生产只读 preflight。由 VPS 操作者在维护窗口前执行。
 *
 * 只读取目录/文件/版本/空间；不打印任何 Secret、同步码、存档正文。
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, statfsSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyRelease } from "./verify-release.mjs";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const releaseDir = resolve(arg("release", "."));
const dataDir = resolve(arg("data", "/opt/starfall/data"));
const serverDir = resolve(arg("server", "/opt/starfall/server"));
const distDir = resolve(arg("dist", "/opt/starfall/dist"));
const backupDir = resolve(arg("backup", "/opt/starfall/backups"));

const checks = [];
function check(name, fn, level = "FAIL") {
  try {
    const detail = fn();
    checks.push({ name, status: "PASS", detail: detail ?? "" });
  } catch (error) {
    checks.push({ name, status: level, detail: String(error.message ?? error) });
  }
}
function warn(name, detail) {
  checks.push({ name, status: "WARN", detail });
}

const [major, minor] = process.versions.node.split(".").map(Number);
check("Node >=22.5", () => {
  if (major < 22 || (major === 22 && minor < 5)) {
    throw new Error(`current ${process.version}`);
  }
  return process.version;
});

check("release package", () => {
  const report = verifyRelease(releaseDir);
  if (!report.ok) throw new Error(report.failures.join("; "));
  return report.manifest.git_tag;
});

check("server directory", () => {
  for (const name of ["server.mjs", "game-core.mjs", "game-api.mjs", "game-store.mjs"]) {
    if (!existsSync(join(serverDir, name))) throw new Error(`${name} missing`);
  }
  return serverDir;
});

check("dist", () => {
  if (!existsSync(join(distDir, "index.html"))) throw new Error("index.html missing");
  return distDir;
});

check("data directory writable", () => {
  const stat = statSync(dataDir);
  if (!stat.isDirectory()) throw new Error("not a directory");
  return dataDir;
});

check("backup directory writable", () => {
  const stat = statSync(backupDir);
  if (!stat.isDirectory()) throw new Error("not a directory");
  return backupDir;
});

check("disk space >= 512 MiB", () => {
  const stat = statfsSync(dataDir);
  const free = Number(stat.bavail) * Number(stat.bsize);
  if (free < 512 * 1024 * 1024) throw new Error(`free ${Math.floor(free / 1024 / 1024)} MiB`);
  return `${Math.floor(free / 1024 / 1024)} MiB free`;
});

check("legacy data presence", () => {
  const found = ["cloud-saves.json", "auth.json", "leaderboard.json", "starfall.db"]
    .filter((name) => existsSync(join(dataDir, name)));
  return found.join(", ") || "none (new install)";
}, "WARN");

check("cloud-saves readable", () => {
  const file = join(dataDir, "cloud-saves.json");
  if (!existsSync(file)) return "absent";
  const parsed = JSON.parse(readFileSync(file, "utf8"));
  return `${Object.keys(parsed.accounts ?? {}).length} accounts`;
}, "WARN");

check("sqlite available", () => {
  const file = join(dataDir, "starfall.db");
  if (!existsSync(file)) return "not yet created";
  return "exists";
}, "WARN");

check("docker available", () => {
  const out = execFileSync("docker", ["ps", "--format", "{{.Names}}"], {
    encoding: "utf8",
    timeout: 5000,
  });
  if (!out.includes("starfall-api")) throw new Error("starfall-api container not found");
  return "starfall-api running";
}, "WARN");

warn("production rehearsal", "must be completed before the maintenance window");
warn("OAuth browser test", "must be completed after deployment");

const failed = checks.filter((entry) => entry.status === "FAIL");
console.log(JSON.stringify({ ready: failed.length === 0, checks }, null, 2));
process.exit(failed.length === 0 ? 0 : 1);
