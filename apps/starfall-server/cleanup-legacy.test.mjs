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
import { createHash, randomUUID } from "node:crypto";

const dir = join(tmpdir(), `starfall-cleanup-${randomUUID()}`);
mkdirSync(dir, { recursive: true });
const cloudFile = join(dir, "cloud-saves.json");
const authFile = join(dir, "auth.json");
const baselineFile = join(dir, "legacy-cleanup-baseline.json");
writeFileSync(
  cloudFile,
  JSON.stringify({
    schemaVersion: 1,
    accounts: { a: { revision: 1 }, b: { revision: 2 } },
  }),
);
writeFileSync(
  `${cloudFile}.bak`,
  JSON.stringify({ schemaVersion: 1, accounts: { a: { revision: 0 } } }),
);
writeFileSync(authFile, JSON.stringify({ accounts: {}, sessions: {} }));

function writeBaseline() {
  const hash = (file) =>
    createHash("sha256").update(readFileSync(file)).digest("hex");
  writeFileSync(
    baselineFile,
    JSON.stringify({
      holdUntil: "2026-12-27",
      cloudSaves: { sha256: hash(cloudFile) },
      auth: { sha256: hash(authFile) },
    }),
  );
}

writeBaseline();

function run(apply = false) {
  return spawnSync(
    process.execPath,
    apply
      ? ["cleanup-legacy.mjs", "--apply", "--confirm-delete-legacy-data"]
      : ["cleanup-legacy.mjs"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        STARFALL_DATA_DIR: dir,
        STARFALL_LEGACY_CLEANUP_HOLD_UNTIL: "2000-01-01",
      },
      encoding: "utf8",
    },
  );
}

const dry = run();
if (dry.status !== 0) throw new Error("dry run failed");
const dryReport = JSON.parse(dry.stdout);
if (dryReport.dryRun !== true || dryReport.wouldRemove !== 2) {
  throw new Error("dry run report");
}
if (Object.keys(JSON.parse(readFileSync(cloudFile, "utf8")).accounts).length !== 2) {
  throw new Error("dry run should not modify");
}

const first = run(true);
if (first.status !== 0) {
  console.error(first.stdout);
  console.error(first.stderr);
  throw new Error(`cleanup failed ${first.status}`);
}
const report = JSON.parse(first.stdout);
if (report.removed !== 2) throw new Error("removed count");
const cloud = JSON.parse(readFileSync(cloudFile, "utf8"));
if (Object.keys(cloud.accounts).length !== 0) throw new Error("accounts not empty");
const backup = JSON.parse(readFileSync(`${cloudFile}.bak`, "utf8"));
if (Object.keys(backup.accounts).length !== 0) throw new Error("backup not empty");
if (!existsSync(report.archiveDir)) throw new Error("archive missing");

writeBaseline();
const second = run(true);
if (second.status !== 0) throw new Error("second run failed");
if (JSON.parse(second.stdout).removed !== 0) throw new Error("not idempotent");

rmSync(dir, { recursive: true, force: true });
console.log("cleanup tests passed");
