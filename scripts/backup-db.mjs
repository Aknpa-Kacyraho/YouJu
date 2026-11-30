import { runBackup } from "./p4-1-lib.mjs";

runBackup()
  .then((result) => {
    console.log(
      JSON.stringify({
        event: "backup_cli_succeeded",
        backup: result.backup,
        bytes: result.bytes,
      }),
    );
  })
  .catch((error) => {
    console.error(
      JSON.stringify({
        event: "backup_cli_failed",
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  });
