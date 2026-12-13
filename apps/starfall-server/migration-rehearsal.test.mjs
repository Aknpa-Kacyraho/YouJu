import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { deriveCloudKey } from "./auth.mjs";
import { hashSyncKey } from "./cloud-save.mjs";
import { createNewSave } from "./game-core.mjs";
import { GameStore } from "./game-store.mjs";
import { verifyExport } from "./verify-export.mjs";

const dir = join(tmpdir(), `starfall-rehearsal-${randomUUID()}`);
mkdirSync(dir, { recursive: true });
const secret = "rehearsal-cloud-secret-0123456789abcdef0123456789";
writeFileSync(join(dir, "cloud.secret"), `${secret}\n`);

const accounts = {};
const cloudAccounts = {};
const players = {};
const TOTAL = 24;
const WITH_CLOUD = 20;

for (let i = 0; i < TOTAL; i += 1) {
  const userId = `user-rehearsal-${i}`;
  const playerId = `player-rehearsal-${i}`;
  accounts[userId] = {
    playerId,
    displayName: `演练团长${i}`,
    linkedAt: 1,
    lastLoginAt: 1,
  };
  players[playerId] = { name: `演练团长${i}`, total: 0, weekScore: 0 };
  if (i < WITH_CLOUD) {
    const v3 = createNewSave(1_800_000_000_000 + i);
    const { lastSettledAt, rulesVersion: _rulesVersion, ...rest } = v3;
    const v2 = { ...rest, version: 2, lastTickAt: lastSettledAt };
    const hash = hashSyncKey(deriveCloudKey(secret, userId));
    cloudAccounts[hash] = {
      id: randomUUID(),
      createdAt: 1,
      updatedAt: 2 + i,
      revision: 1,
      checksum: null,
      saveSize: JSON.stringify(v2).length,
      save: v2,
      history: [],
      pendingRotation: null,
    };
  }
}

writeFileSync(
  join(dir, "auth.json"),
  JSON.stringify({ schemaVersion: 1, accounts, sessions: {} }),
);
writeFileSync(
  join(dir, "cloud-saves.json"),
  JSON.stringify({ schemaVersion: 1, accounts: cloudAccounts }),
);
writeFileSync(
  join(dir, "leaderboard.json"),
  JSON.stringify({ players, weeks: {} }),
);

function run(script) {
  return spawnSync(process.execPath, [script], {
    cwd: process.cwd(),
    env: { ...process.env, STARFALL_DATA_DIR: dir },
    encoding: "utf8",
  });
}

const preflight = run("migration-preflight.mjs");
if (preflight.status !== 0) {
  console.error(preflight.stdout);
  console.error(preflight.stderr);
  throw new Error("preflight failed");
}
const first = run("migrate-to-sqlite.mjs");
if (first.status !== 0) {
  console.error(first.stdout);
  console.error(first.stderr);
  throw new Error("first migration failed");
}
const firstReport = JSON.parse(first.stdout);
if (firstReport.seeded !== WITH_CLOUD) throw new Error("seeded count");
if (firstReport.missingCloud !== TOTAL - WITH_CLOUD) {
  throw new Error("missing cloud count");
}

const second = run("migrate-to-sqlite.mjs");
if (second.status !== 0) throw new Error("second migration failed");
const secondReport = JSON.parse(second.stdout);
if (secondReport.seeded !== 0) throw new Error("migration not idempotent");
if (secondReport.skippedExisting !== WITH_CLOUD) {
  throw new Error("skipped count");
}

const store = new GameStore({ file: join(dir, "starfall.db") });
const count = store.db.prepare("SELECT COUNT(*) AS count FROM players").get()?.count;
if (count !== WITH_CLOUD) throw new Error("players count");
const sample = store.getPlayer("user-rehearsal-0");
if (!sample || sample.state.version !== 3 || sample.state.explorePoints !== 0) {
  throw new Error("sample migration");
}
store.close();

const verify = verifyExport({ dbFile: join(dir, "starfall.db") });
if (!verify.ok) {
  console.error(JSON.stringify(verify.mismatches, null, 2));
  throw new Error("rehearsal export round-trip");
}

const cleanupDry = run("cleanup-legacy.mjs");
if (cleanupDry.status !== 0) throw new Error("cleanup dry run failed");
const dry = JSON.parse(cleanupDry.stdout);
if (dry.dryRun !== true || dry.wouldRemove !== WITH_CLOUD) {
  throw new Error("cleanup dry run count");
}

try {
  rmSync(dir, { recursive: true, force: true });
} catch {
  // Windows 文件锁；临时目录交给系统清理。
}
console.log("migration rehearsal tests passed");
