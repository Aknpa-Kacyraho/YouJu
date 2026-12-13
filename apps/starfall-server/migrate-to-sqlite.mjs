#!/usr/bin/env node
/**
 * JSON → SQLite 迁移。
 *
 * 只读源 JSON；迁移前写冷备目录；不删除源文件。
 * 旧排行榜积分不导入，归档为 leaderboard-archive-<ts>.json，新赛季从零开始。
 *
 * 用法：
 *   STARFALL_DATA_DIR=/opt/starfall/data node migrate-to-sqlite.mjs
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { deriveCloudKey } from "./auth.mjs";
import { hashSyncKey, validateSave } from "./cloud-save.mjs";
import { collectPreflight } from "./migration-preflight.mjs";
import { GameStore } from "./game-store.mjs";
import { migrateSave } from "./game-core.mjs";

const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(process.cwd(), "data");
const AUTH_FILE = join(DATA_DIR, "auth.json");
const CLOUD_FILE = join(DATA_DIR, "cloud-saves.json");
const LEADERBOARD_FILE = join(DATA_DIR, "leaderboard.json");
const DB_FILE = join(DATA_DIR, "starfall.db");
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const archiveDir = join(DATA_DIR, `migration-archive-${stamp}`);

function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, "utf8"));
}

const preflight = collectPreflight({ dataDir: DATA_DIR, env: process.env });
if (preflight.errors.length > 0) {
  console.error("migration preflight failed:");
  console.error(JSON.stringify(preflight, null, 2));
  process.exit(1);
}

const auth = readJson(AUTH_FILE, { accounts: {} });
const cloud = readJson(CLOUD_FILE, { accounts: {} });
const leaderboard = readJson(LEADERBOARD_FILE, null);
const accounts = auth.accounts ?? {};
const cloudAccounts = cloud.accounts ?? {};

mkdirSync(archiveDir, { recursive: true });
for (const file of [AUTH_FILE, CLOUD_FILE, LEADERBOARD_FILE]) {
  if (existsSync(file)) {
    copyFileSync(file, join(archiveDir, file.split(/[\\/]/).pop()));
  }
}

const secret =
  process.env.STARFALL_CLOUD_SECRET?.trim() ||
  readFileSync(join(DATA_DIR, "cloud.secret"), "utf8").trim();
const store = new GameStore({ file: DB_FILE });
const report = {
  migrationId: randomUUID(),
  startedAt: new Date().toISOString(),
  archiveDir,
  totalAccounts: Object.keys(accounts).length,
  seeded: 0,
  skippedExisting: 0,
  missingCloud: 0,
  invalidSaves: [],
  failed: [],
  leaderboardArchived: Boolean(leaderboard),
};

try {
  for (const [userId, account] of Object.entries(accounts)) {
    if (!account || typeof account.playerId !== "string") {
      report.failed.push({ userId, reason: "INVALID_ACCOUNT" });
      continue;
    }
    const hash = hashSyncKey(deriveCloudKey(secret, userId));
    const cloudAccount = cloudAccounts[hash];
    if (!cloudAccount?.save) {
      report.missingCloud += 1;
      continue;
    }
    const invalid = validateSave(cloudAccount.save);
    if (invalid) {
      report.invalidSaves.push({ userId, reason: invalid });
      continue;
    }
    const state = {
      ...migrateSave(cloudAccount.save, Date.now()),
      explorePoints: 0,
      exploreWeek: null,
      weeklyGoal: null,
      leaderboardResetAt: Date.now(),
    };
    try {
      const result = store.seedPlayer({
        userId,
        playerId: account.playerId,
        displayName: account.displayName,
        state,
      });
      if (result.skipped) report.skippedExisting += 1;
      else report.seeded += 1;
    } catch (error) {
      report.failed.push({
        userId,
        reason: error?.code ?? error?.message ?? "SEED_FAILED",
      });
    }
  }

  if (leaderboard) {
    const archiveName = `leaderboard-archive-${stamp}.json`;
    writeFileSync(
      join(DATA_DIR, archiveName),
      JSON.stringify(leaderboard, null, 2),
    );
    report.leaderboardArchiveFile = archiveName;
  }

  const integrity = store.db.prepare("PRAGMA integrity_check").get();
  report.integrityCheck = Object.values(integrity ?? {})[0] ?? "unknown";
  report.players = store.db
    .prepare("SELECT COUNT(*) AS count FROM players")
    .get()?.count;
  report.finishedAt = new Date().toISOString();
  writeFileSync(
    join(archiveDir, "migration-report.json"),
    JSON.stringify(report, null, 2),
  );
  writeFileSync(
    join(DATA_DIR, `migration-report-${stamp}.json`),
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report, null, 2));
  if (report.failed.length > 0 || report.invalidSaves.length > 0) {
    process.exitCode = 1;
  }
} finally {
  store.close();
}

export { report };
