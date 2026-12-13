import { join } from "node:path";

import { verifyExport } from "./verify-export.mjs";

const dbFile = process.env.STARFALL_DATA_DIR
  ? join(process.env.STARFALL_DATA_DIR, "starfall.db")
  : process.argv[2];
try {
  const result = verifyExport({ dbFile });
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.ok ? 0 : 1);
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error.message ?? error) }));
  process.exit(1);
}
