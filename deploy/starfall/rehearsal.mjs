#!/usr/bin/env node
/**
 * 生产数据隔离演练（在 VPS 上运行）。
 *
 * 复制生产 JSON/密钥到独立目录，执行完整迁移、导出回灌验证，输出计数报告。
 * 不写入生产目录；不监听端口；不启动服务。
 */

import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

const dataDir = resolve(arg("data", "/opt/starfall/data"));
const workDir = resolve(arg("work", `/opt/starfall/rehearsal-${Date.now()}`));
const releaseDir = resolve(arg("release", "."));
const cleanup = process.argv.includes("--cleanup");
const appServer = join(releaseDir, "app", "server");

function fail(message) {
  console.error(JSON.stringify({ ok: false, error: message }));
  process.exit(1);
}

if (dataDir === workDir) fail("work dir must differ from data dir");
if (workDir.startsWith(dataDir + "/") || dataDir.startsWith(workDir + "/")) {
  fail("work dir and data dir must not contain each other");
}
if (!existsSync(dataDir)) fail("data dir missing");
if (!existsSync(appServer)) fail("release app/server missing");
if (existsSync(join(workDir, "starfall.db"))) fail("work dir already initialized");

mkdirSync(workDir, { recursive: true, mode: 0o700 });

for (const name of [
  "cloud-saves.json",
  "cloud-saves.json.bak",
  "auth.json",
  "leaderboard.json",
  "cloud.secret",
  "auth.secret",
]) {
  const source = join(dataDir, name);
  if (!existsSync(source)) continue;
  copyFileSync(source, join(workDir, name));
}

const sourceDb = join(dataDir, "starfall.db");
if (existsSync(sourceDb)) {
  const db = new DatabaseSync(sourceDb, { readOnly: true });
  try {
    db.exec(`VACUUM INTO '${join(workDir, "starfall.db").replace(/'/g, "''")}';`);
  } finally {
    db.close();
  }
}

const env = {
  ...process.env,
  STARFALL_DATA_DIR: workDir,
};

function run(script, args = []) {
  return execFileSync(process.execPath, [join(appServer, script), ...args], {
    cwd: appServer,
    env,
    encoding: "utf8",
    timeout: 120_000,
  });
}

try {
  run("migration-preflight.mjs");
  const migration = JSON.parse(run("migrate-to-sqlite.mjs"));
  const verify = JSON.parse(run("verify-export.mjs"));
  const dbFile = join(workDir, "starfall.db");
  const db = new DatabaseSync(dbFile, { readOnly: true });
  let counts;
  let integrity;
  try {
    counts = {
      players: db.prepare("SELECT COUNT(*) AS c FROM players").get().c,
      identities: db.prepare("SELECT COUNT(*) AS c FROM player_identities").get().c,
      operations: db.prepare("SELECT COUNT(*) AS c FROM operations").get().c,
      scores: db.prepare("SELECT COUNT(*) AS c FROM leaderboard_scores").get().c,
    };
    integrity = Object.values(db.prepare("PRAGMA integrity_check").get())[0];
  } finally {
    db.close();
  }
  const report = {
    ok: integrity === "ok" && verify.ok,
    workDir,
    bytes: statSync(dbFile).size,
    migration: {
      seeded: migration.seeded,
      skippedExisting: migration.skippedExisting,
      missingCloud: migration.missingCloud,
      invalidSaves: migration.invalidSaves?.length ?? 0,
      failed: migration.failed?.length ?? 0,
    },
    counts,
    integrity,
    exportRoundTrip: verify.ok,
  };
  console.log(JSON.stringify(report, null, 2));
  if (cleanup) {
    rmSync(workDir, { recursive: true, force: true });
  }
  process.exit(report.ok ? 0 : 1);
} catch (error) {
  console.error(JSON.stringify({ ok: false, workDir, error: String(error.message ?? error) }));
  process.exit(1);
}
