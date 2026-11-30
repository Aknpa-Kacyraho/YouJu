import { runRestore, writeJson } from "./p4-1-lib.mjs";

runRestore()
  .then(async (result) => {
    if (process.env.RESTORE_RESULT_JSON) {
      await writeJson(process.env.RESTORE_RESULT_JSON, result);
    }
    console.log(
      JSON.stringify({
        event: "restore_cli_succeeded",
        target: result.target,
        tables: result.validation.tables,
        migrations: result.validation.migrations,
      }),
    );
  })
  .catch((error) => {
    console.error(
      JSON.stringify({
        event: "restore_cli_failed",
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  });
