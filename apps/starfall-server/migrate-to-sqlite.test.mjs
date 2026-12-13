import { spawnSync } from "node:child_process";
import {
  existsSync,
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

const dir = join(tmpdir(), `starfall-migrate-${randomUUID()}`);
mkdirSync(dir, { recursive: true });
const secret = "test-cloud-secret-0123456789abcdef0123456789abcdef";
const userId = "user-migrate-1";
const playerId = "player-migrate-1";
const hash = hashSyncKey(deriveCloudKey(secret, userId));
const save = {
  ...createNewSave(1_800_000_000_000),
  explorePoints: 321,
  exploreWeek: { week: "2027-01-11", score: 321 },
  weeklyGoal: { week: "2027-01-11", claimed: ["spark"] },
};

writeFileSync(join(dir, "cloud.secret"), `${secret}\n`);
writeFileSync(
  join(dir, "auth.json"),
  JSON.stringify({
    schemaVersion: 1,
    accounts: {
      [userId]: {
        playerId,
        displayName: "迁移测试",
        linkedAt: 1,
        lastLoginAt: 1,
      },
    },
    sessions: {},
  }),
);
writeFileSync(
  join(dir, "cloud-saves.json"),
  JSON.stringify({
    schemaVersion: 1,
    accounts: {
      [hash]: {
        id: randomUUID(),
        createdAt: 1,
        updatedAt: 2,
        revision: 1,
        checksum: null,
        saveSize: JSON.stringify(save).length,
        save,
        history: [],
        pendingRotation: null,
      },
    },
  }),
);
writeFileSync(
  join(dir, "leaderboard.json"),
  JSON.stringify({ players: { [playerId]: { name: "迁移测试", total: 10 } }, weeks: {} }),
);

const result = spawnSync(process.execPath, ["migrate-to-sqlite.mjs"], {
  cwd: process.cwd(),
  env: { ...process.env, STARFALL_DATA_DIR: dir },
  encoding: "utf8",
});
if (result.status !== 0) {
  console.error(result.stdout);
  console.error(result.stderr);
  throw new Error(`migration failed with ${result.status}`);
}
const report = JSON.parse(result.stdout);
if (report.seeded !== 1) throw new Error("should seed one account");
if (report.integrityCheck !== "ok") throw new Error("integrity check");

const store = new GameStore({ file: join(dir, "starfall.db") });
const player = store.getPlayer(userId);
if (!player) throw new Error("player missing");
if (player.state.explorePoints !== 0) throw new Error("explore points not reset");
if (player.state.exploreWeek !== null) throw new Error("explore week not reset");
if (player.state.weeklyGoal !== null) throw new Error("weekly goal not reset");
if (player.playerId !== playerId) throw new Error("player id mismatch");
const scores = store.db
  .prepare("SELECT COUNT(*) AS count FROM leaderboard_scores")
  .get();
if (scores.count !== 0) throw new Error("leaderboard should start empty");
store.close();

const archives = readFileSync(join(dir, "auth.json"), "utf8");
if (!archives.includes(userId)) throw new Error("source auth should remain");
if (!existsSync(report.archiveDir)) throw new Error("archive dir missing");

rmSync(dir, { recursive: true, force: true });
console.log("migration tests passed");
