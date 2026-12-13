#!/usr/bin/env node
/**
 * 迁移后清理旧云存档（用户确认：迁移成功后立即删除活动数据）。
 *
 * - 先把 cloud-saves.json 复制到 migration-archive-<ts>/；
 * - 清空 cloud-saves.json 的 accounts（账号云存档 + 同步码全部下线）；
 * - 同时重写 .bak，防止被删账户从备份复活；
 * - 不删除 auth.json（Session 仍需要）。
 *
 * 只应在 migrate-to-sqlite.mjs 成功、integrity_check 通过、冷备可读后运行。
 */

import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";

const DATA_DIR = process.env.STARFALL_DATA_DIR ?? join(process.cwd(), "data");
const CLOUD_FILE = join(DATA_DIR, "cloud-saves.json");
const BACKUP_FILE = `${CLOUD_FILE}.bak`;
const AUTH_FILE = join(DATA_DIR, "auth.json");
const BASELINE_FILE =
  process.env.STARFALL_LEGACY_CLEANUP_BASELINE ??
  join(DATA_DIR, "legacy-cleanup-baseline.json");
const APPLY = process.argv.includes("--apply");
const CONFIRM = process.argv.includes("--confirm-delete-legacy-data");
const HOLD_UNTIL =
  process.env.STARFALL_LEGACY_CLEANUP_HOLD_UNTIL ?? "2026-12-27";
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const archiveDir = join(DATA_DIR, `migration-archive-cleanup-${stamp}`);

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

if (APPLY) {
  if (!CONFIRM) {
    console.error(
      JSON.stringify({
        ok: false,
        error: "CONFIRM_REQUIRED",
        hint: "add --confirm-delete-legacy-data after the 14-day review",
      }),
    );
    process.exit(1);
  }
  if (Date.now() < Date.parse(`${HOLD_UNTIL}T00:00:00Z`)) {
    console.error(
      JSON.stringify({
        ok: false,
        error: "LEGACY_CLEANUP_HOLD",
        holdUntil: HOLD_UNTIL,
      }),
    );
    process.exit(1);
  }
  if (!existsSync(BASELINE_FILE)) {
    console.error(JSON.stringify({ ok: false, error: "BASELINE_MISSING" }));
    process.exit(1);
  }
  let baseline;
  try {
    baseline = JSON.parse(readFileSync(BASELINE_FILE, "utf8"));
  } catch {
    console.error(JSON.stringify({ ok: false, error: "BASELINE_CORRUPT" }));
    process.exit(1);
  }
  for (const [key, file] of [
    ["cloudSaves", CLOUD_FILE],
    ["auth", AUTH_FILE],
  ]) {
    const expected = baseline?.[key]?.sha256;
    if (typeof expected !== "string" || !existsSync(file)) {
      console.error(
        JSON.stringify({ ok: false, error: "BASELINE_TARGET_MISSING", key }),
      );
      process.exit(1);
    }
    if (sha256(file) !== expected) {
      console.error(
        JSON.stringify({ ok: false, error: "BASELINE_MISMATCH", key }),
      );
      process.exit(1);
    }
  }
}

if (!DATA_DIR || resolve(DATA_DIR) === resolve("/")) {
  console.error(JSON.stringify({ ok: false, error: "REFUSE_ROOT_DATA_DIR" }));
  process.exit(1);
}

if (!existsSync(CLOUD_FILE)) {
  console.log(JSON.stringify({ ok: true, removed: 0, reason: "FILE_MISSING" }));
  process.exit(0);
}

function readAccounts(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" && parsed.accounts
      ? parsed.accounts
      : {};
  } catch {
    return null;
  }
}

const accounts = readAccounts(CLOUD_FILE);
if (accounts === null) {
  console.error(JSON.stringify({ ok: false, error: "CLOUD_FILE_CORRUPT" }));
  process.exit(1);
}
const removed = Object.keys(accounts).length;

if (!APPLY) {
  console.log(
    JSON.stringify(
      {
        ok: true,
        dryRun: true,
        wouldRemove: removed,
        cloudFile: CLOUD_FILE,
        hint: "确认后加 --apply 执行删除；执行前会写冷备。",
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

mkdirSync(archiveDir, { recursive: true });
copyFileSync(CLOUD_FILE, join(archiveDir, "cloud-saves-before-cleanup.json"));
if (existsSync(BACKUP_FILE)) {
  copyFileSync(BACKUP_FILE, join(archiveDir, "cloud-saves-before-cleanup.bak.json"));
}

const empty = JSON.stringify({ schemaVersion: 1, accounts: {} }, null, 2);
function atomicWrite(target, text) {
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, target);
}
atomicWrite(BACKUP_FILE, empty);
atomicWrite(CLOUD_FILE, empty);

console.log(
  JSON.stringify(
    {
      ok: true,
      removed,
      archiveDir,
      cloudFile: CLOUD_FILE,
      at: new Date().toISOString(),
    },
    null,
    2,
  ),
);
