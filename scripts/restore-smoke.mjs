import path from "node:path";
import { log, validateDatabase } from "./p4-1-lib.mjs";

const dbPath = process.env.RESTORE_DB_PATH;
if (!dbPath) {
  console.error(
    JSON.stringify({ event: "restore_smoke_failed", reason: "RESTORE_DB_PATH required" }),
  );
  process.exit(1);
}

try {
  const validation = validateDatabase(path.resolve(dbPath));
  const requireData = process.env.RESTORE_SMOKE_REQUIRE_DATA !== "false";
  const checks = {
    migrations: validation.migrations > 0,
    users: validation.users > 0,
    accounts: validation.accounts > 0,
    games: validation.games > 0,
    days: validation.days > 0,
    revisions: validation.revisions > 0,
    snapshots: validation.snapshots > 0,
    audits: validation.audits > 0,
  };
  const failed = requireData
    ? Object.entries(checks)
        .filter(([, ok]) => !ok)
        .map(([name]) => name)
    : [];
  if (failed.length > 0) {
    throw new Error(`restore smoke missing data: ${failed.join(", ")}`);
  }
  log("restore_smoke_succeeded", {
    db: path.resolve(dbPath),
    validation,
    requireData,
  });
} catch (error) {
  console.error(
    JSON.stringify({
      event: "restore_smoke_failed",
      reason: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
}
