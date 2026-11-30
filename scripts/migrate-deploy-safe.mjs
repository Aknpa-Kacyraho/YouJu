import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { log, resolveDbPath, runBackup, sendAlert } from "./p4-1-lib.mjs";

const npx = process.platform === "win32" ? "npx.cmd" : "npx";

async function main() {
  const dbPath = resolveDbPath(process.env);
  if (existsSync(dbPath)) {
    await runBackup({ reason: "pre-migrate" });
  } else {
    log("backup_skipped_fresh_database", { db: dbPath });
  }

  const result = spawnSync(npx, ["prisma", "migrate", "deploy"], {
    cwd: process.cwd(),
    env: process.env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const reason = `prisma migrate deploy exited with ${result.status}`;
    log("migration_failed", { reason });
    await sendAlert({ event: "migration_failed", reason });
    process.exitCode = result.status ?? 1;
    return;
  }
  log("migration_succeeded");
}

main().catch(async (error) => {
  const reason = error instanceof Error ? error.message : String(error);
  log("migration_safe_failed", { reason });
  await sendAlert({ event: "migration_safe_failed", reason });
  process.exitCode = 1;
});
