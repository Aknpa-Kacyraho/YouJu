import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

import { GameStore } from "./game-store.mjs";

const dir = join(tmpdir(), `starfall-backup-${randomUUID()}`);
const dataDir = join(dir, "data");
mkdirSync(dataDir, { recursive: true });
const dbFile = join(dataDir, "starfall.db");
const store = new GameStore({ file: dbFile });
store.ensurePlayer({
  userId: "user-backup-1",
  playerId: "player-backup-1",
  displayName: "备份测试",
});
store.close();
writeFileSync(join(dataDir, "auth.json"), JSON.stringify({ accounts: {} }));

const result = spawnSync(process.execPath, ["backup-db.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    STARFALL_DATA_DIR: dataDir,
    BACKUP_DIR: join(dir, "backups"),
  },
  encoding: "utf8",
});
if (result.status !== 0) {
  console.error(result.stdout);
  console.error(result.stderr);
  throw new Error(`backup failed with ${result.status}`);
}
const report = JSON.parse(result.stdout);
if (!report.ok || report.integrity !== "ok") throw new Error("integrity");
if (report.players !== 1) throw new Error("players count");
const check = new DatabaseSync(report.file);
const count = check.prepare("SELECT COUNT(*) AS count FROM players").get()?.count;
check.close();
if (count !== 1) throw new Error("backup data missing");
rmSync(dir, { recursive: true, force: true });
console.log("backup tests passed");
