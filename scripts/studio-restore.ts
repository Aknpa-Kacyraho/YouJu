import "dotenv/config";
import { runStudioRestore } from "../src/lib/studio-backup";

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const backupPath =
    argValue("--snapshot") ?? process.env["RESTORE_STUDIO_BACKUP"];
  const targetDir =
    argValue("--target") ?? process.env["RESTORE_STUDIO_DIR"];
  const identity =
    argValue("--identity") ?? process.env["BACKUP_AGE_IDENTITY"];
  const mediaTargetDir =
    argValue("--media-target") ?? process.env["STUDIO_MEDIA_TARGET_DIR"];
  const force = process.argv.includes("--force");

  if (!backupPath) {
    throw new Error(
      "--snapshot or RESTORE_STUDIO_BACKUP is required",
    );
  }
  if (!targetDir) {
    throw new Error("--target or RESTORE_STUDIO_DIR is required");
  }

  const result = await runStudioRestore({
    backupPath,
    targetDir,
    mediaTargetDir,
    identity,
    force,
    keepWorkDir: process.argv.includes("--keep-workdir"),
  });

  console.log(
    JSON.stringify({
      event: "studio_restore_cli_succeeded",
      target: result.target,
      mediaTarget: result.mediaTarget,
      previous: result.previous,
      previousMedia: result.previousMedia,
      files: result.manifest.files.map((file) => file.name),
      validation: result.validation,
    }),
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      JSON.stringify({
        event: "studio_restore_cli_failed",
        reason: error instanceof Error ? error.message : String(error),
      }),
    );
    process.exitCode = 1;
  });
