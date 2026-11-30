import "dotenv/config";
import {
  checkStudioSnapshot,
  runStudioBackup,
} from "../src/lib/studio-backup";

async function main(): Promise<void> {
  const checkIndex = process.argv.indexOf("--check");
  if (checkIndex >= 0) {
    const target = process.argv[checkIndex + 1];
    if (!target) throw new Error("--check requires a snapshot directory");
    const manifest = await checkStudioSnapshot(target);
    console.log(
      JSON.stringify({
        event: "studio_snapshot_checked",
        files: manifest.files.map((file) => file.name),
        createdAt: manifest.createdAt,
      }),
    );
    return;
  }

  const result = await runStudioBackup({ reason: "cli" });
  console.log(
    JSON.stringify({
      event: "studio_backup_cli_succeeded",
      archive: result.archive,
      sha256: result.sha256,
      bytes: result.bytes,
      encrypted: result.encrypted,
      files: result.manifest.files.map((file) => file.name),
      weekly: result.weekly,
      offsite: result.offsite,
      pruned: result.pruned,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      JSON.stringify({
        event: "studio_backup_cli_failed",
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  });
