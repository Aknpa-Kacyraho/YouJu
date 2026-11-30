import { spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import {
  copyFile,
  mkdir,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGunzip, createGzip } from "node:zlib";
import path from "node:path";
import Database from "better-sqlite3";

const REQUIRED_TABLES = [
  "_prisma_migrations",
  "user",
  "account",
  "session",
  "Room",
  "Game",
  "GameDay",
  "Submission",
  "SubmissionRevision",
  "GameSnapshot",
  "AdminAuditLog",
];

export function log(event, extra = {}) {
  console.log(
    JSON.stringify({ at: new Date().toISOString(), event, ...extra }),
  );
}

export function resolveDbPath(env = process.env) {
  if (env.BACKUP_DB_PATH) return path.resolve(env.BACKUP_DB_PATH);
  const url = env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL or BACKUP_DB_PATH is required");
  }
  if (!url.startsWith("file:")) {
    return path.resolve(url);
  }
  const raw = url.slice("file:".length).split("?")[0];
  return path.resolve(raw);
}

export function backupRoot(env = process.env) {
  return path.resolve(env.BACKUP_DIR ?? "backups");
}

export function timestamp(date = new Date()) {
  const iso = date.toISOString();
  return `${iso.slice(0, 10).replaceAll("-", "")}T${iso
    .slice(11, 23)
    .replaceAll(":", "")
    .replace(".", "")}Z`;
}

async function pathExists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

async function moveFile(source, target) {
  try {
    await rename(source, target);
  } catch {
    await copyFile(source, target);
    await rm(source, { force: true });
  }
}

export async function sha256File(file) {
  const hash = createHash("sha256");
  await pipeline(createReadStream(file), hash);
  return hash.digest("hex");
}

export async function gzipFile(source, target) {
  await pipeline(
    createReadStream(source),
    createGzip({ level: 9 }),
    createWriteStream(target),
  );
}

export async function gunzipFile(source, target) {
  await pipeline(
    createReadStream(source),
    createGunzip(),
    createWriteStream(target),
  );
}

export function runCommand(command, args, options = {}) {
  const useShell =
    process.platform === "win32" && /\.(cmd|bat)$/i.test(command);
  const result = spawnSync(command, args, {
    cwd: options.cwd ?? process.cwd(),
    env: options.env ?? process.env,
    encoding: "utf8",
    timeout: options.timeoutMs ?? 120_000,
    maxBuffer: 10 * 1024 * 1024,
    shell: useShell,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} failed (${result.status}): ${
        result.stderr || result.stdout || "unknown error"
      }`,
    );
  }
  return result;
}

export async function sendAlert(payload, env = process.env) {
  const webhook = env.BACKUP_ALERT_WEBHOOK;
  if (!webhook) return;
  try {
    const response = await fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        at: new Date().toISOString(),
        ...payload,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      log("alert_failed", { status: response.status });
    }
  } catch (error) {
    log("alert_failed", {
      reason: error instanceof Error ? error.message : String(error),
    });
  }
}

export function validateDatabase(dbPath) {
  const db = new Database(dbPath, {
    readonly: true,
    fileMustExist: true,
    timeout: 5_000,
  });
  try {
    const integrity = db.prepare("PRAGMA integrity_check").all();
    if (
      integrity.length !== 1 ||
      String(integrity[0]?.integrity_check) !== "ok"
    ) {
      throw new Error("SQLite integrity_check failed");
    }
    const foreignKeys = db.prepare("PRAGMA foreign_key_check").all();
    if (foreignKeys.length > 0) {
      throw new Error("SQLite foreign_key_check failed");
    }

    const tables = new Set(
      db
        .prepare("select name from sqlite_master where type = 'table'")
        .all()
        .map((row) => row.name),
    );
    const missing = REQUIRED_TABLES.filter((table) => !tables.has(table));
    if (missing.length > 0) {
      throw new Error(`missing required tables: ${missing.join(", ")}`);
    }

    const unfinishedMigrations = db
      .prepare(
        "select count(*) as count from _prisma_migrations where finished_at is null",
      )
      .get();
    if (Number(unfinishedMigrations?.count ?? 0) !== 0) {
      throw new Error("database has unfinished Prisma migrations");
    }

    const count = (table) =>
      Number(
        db.prepare(`select count(*) as count from "${table}"`).get()?.count ??
          0,
      );

    return {
      integrity: "ok",
      tables: tables.size,
      migrations: count("_prisma_migrations"),
      users: count("user"),
      accounts: count("account"),
      sessions: count("session"),
      rooms: count("Room"),
      games: count("Game"),
      days: count("GameDay"),
      submissions: count("Submission"),
      revisions: count("SubmissionRevision"),
      snapshots: count("GameSnapshot"),
      audits: count("AdminAuditLog"),
      settlingDays: Number(
        db
          .prepare(
            "select count(*) as count from \"GameDay\" where status = 'SETTLING'",
          )
          .get()?.count ?? 0,
      ),
    };
  } finally {
    db.close();
  }
}

function readRecipients(env = process.env) {
  const inline = (env.BACKUP_AGE_RECIPIENT ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (inline.length > 0) return inline;
  if (env.BACKUP_AGE_RECIPIENTS_FILE) {
    const content = readFileSync(env.BACKUP_AGE_RECIPIENTS_FILE, "utf8");
    const fromFile = content
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter((value) => value && !value.startsWith("#"));
    if (fromFile.length > 0) return fromFile;
  }
  throw new Error(
    "BACKUP_AGE_RECIPIENT or BACKUP_AGE_RECIPIENTS_FILE is required",
  );
}

export function ageBin(env = process.env) {
  return env.BACKUP_AGE_BIN ?? "age";
}

function checkAge(bin) {
  runCommand(bin, ["--version"]);
}

export async function encryptAge(input, output, recipients, env = process.env) {
  const bin = ageBin(env);
  checkAge(bin);
  await rm(output, { force: true });
  const args = [];
  for (const recipient of recipients) args.push("-r", recipient);
  args.push("-o", output, input);
  runCommand(bin, args);
  const header = (await readFile(output)).subarray(0, 21).toString("utf8");
  if (!header.startsWith("age-encryption.org/v1")) {
    throw new Error("encrypted backup does not have an age header");
  }
}

export async function decryptAge(
  input,
  output,
  identity,
  env = process.env,
) {
  const bin = ageBin(env);
  checkAge(bin);
  await rm(output, { force: true });
  runCommand(bin, ["-d", "-i", identity, "-o", output, input]);
  if (!(await pathExists(output))) {
    throw new Error("age decryption produced no output");
  }
}

async function writeSidecars(backupPath, validation) {
  const hash = await sha256File(backupPath);
  const info = await stat(backupPath);
  await writeFile(`${backupPath}.sha256`, `${hash}  ${path.basename(backupPath)}\n`);
  await writeFile(
    `${backupPath}.meta.json`,
    JSON.stringify(
      {
        file: path.basename(backupPath),
        sha256: hash,
        bytes: info.size,
        createdAt: new Date().toISOString(),
        validation,
      },
      null,
      2,
    ),
  );
  return { hash, bytes: info.size };
}

async function copySidecars(source, targetDir) {
  await copyFile(source, path.join(targetDir, path.basename(source)));
  await copyFile(
    `${source}.sha256`,
    path.join(targetDir, `${path.basename(source)}.sha256`),
  );
  await copyFile(
    `${source}.meta.json`,
    path.join(targetDir, `${path.basename(source)}.meta.json`),
  );
}

async function pruneDir(dir, keepDays) {
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return 0;
  }
  for (const name of names) {
    if (!/^youju-.*\.db\.gz\.age$/.test(name)) continue;
    const file = path.join(dir, name);
    const info = await stat(file);
    if (info.mtimeMs >= cutoff) continue;
    await rm(file, { force: true });
    await rm(`${file}.sha256`, { force: true });
    await rm(`${file}.meta.json`, { force: true });
    removed += 1;
  }
  return removed;
}

export async function runBackup(options = {}) {
  const env = options.env ?? process.env;
  const now = options.now ?? new Date();
  const dbPath = options.dbPath ?? resolveDbPath(env);
  const root = backupRoot(env);
  const dailyDir = path.join(root, "daily");
  const weeklyDir = path.join(root, "weekly");
  const stagingDir = path.join(root, "staging");
  const stamp = timestamp(now);
  const suffix = randomUUID().slice(0, 8);
  const base = `youju-${stamp}-${suffix}`;
  const rawPath = path.join(stagingDir, `${base}.db`);
  const gzPath = path.join(stagingDir, `${base}.db.gz`);
  const agePath = path.join(stagingDir, `${base}.db.gz.age`);

  const cleanup = async () => {
    await rm(rawPath, { force: true });
    await rm(`${rawPath}-wal`, { force: true });
    await rm(`${rawPath}-shm`, { force: true });
    await rm(gzPath, { force: true });
    await rm(agePath, { force: true });
  };

  try {
    if (!(await pathExists(dbPath))) {
      throw new Error(`database not found: ${dbPath}`);
    }
    const recipients = readRecipients(env);
    checkAge(ageBin(env));
    await ensureDir(dailyDir);
    await ensureDir(weeklyDir);
    await ensureDir(stagingDir);

    const db = new Database(dbPath, { fileMustExist: true, timeout: 5_000 });
    try {
      await db.backup(rawPath);
    } finally {
      db.close();
    }
    const validation = validateDatabase(rawPath);

    await gzipFile(rawPath, gzPath);
    await encryptAge(gzPath, agePath, recipients, env);

    const finalPath = path.join(dailyDir, `${base}.db.gz.age`);
    await moveFile(agePath, finalPath);
    const sidecars = await writeSidecars(finalPath, validation);

    let weeklyPath = null;
    if (env.BACKUP_WEEKLY_FORCE === "true" || now.getUTCDay() === 0) {
      weeklyPath = path.join(weeklyDir, path.basename(finalPath));
      await copyFile(finalPath, weeklyPath);
      await copySidecars(finalPath, weeklyDir);
    }

    let offsitePath = null;
    if (env.BACKUP_OFFSITE_DIR) {
      const offsiteDir = path.resolve(env.BACKUP_OFFSITE_DIR);
      await ensureDir(offsiteDir);
      offsitePath = path.join(offsiteDir, path.basename(finalPath));
      await copyFile(finalPath, offsitePath);
      await copySidecars(finalPath, offsiteDir);
      const copiedHash = await sha256File(offsitePath);
      if (copiedHash !== sidecars.hash) {
        throw new Error("offsite backup checksum mismatch");
      }
    }

    const removedDaily = await pruneDir(
      dailyDir,
      Number(env.BACKUP_KEEP_DAYS ?? 14),
    );
    const removedWeekly = await pruneDir(
      weeklyDir,
      Number(env.BACKUP_WEEKLY_KEEP_DAYS ?? 56),
    );

    await cleanup();
    const result = {
      backup: finalPath,
      sha256: sidecars.hash,
      bytes: sidecars.bytes,
      validation,
      weekly: weeklyPath,
      offsite: offsitePath,
      pruned: { daily: removedDaily, weekly: removedWeekly },
    };
    log("backup_succeeded", {
      reason: options.reason ?? "manual",
      backup: finalPath,
      bytes: sidecars.bytes,
      offsite: Boolean(offsitePath),
      pruned: result.pruned,
    });
    return result;
  } catch (error) {
    await cleanup();
    const reason = error instanceof Error ? error.message : String(error);
    log("backup_failed", { reason });
    await sendAlert({ event: "backup_failed", reason }, env);
    throw error;
  }
}

export async function runRestore(options = {}) {
  const env = options.env ?? process.env;
  const backupPath = options.backupPath ?? env.RESTORE_BACKUP;
  const targetPath = options.targetPath ?? env.RESTORE_DB_PATH;
  const identity = options.identity ?? env.BACKUP_AGE_IDENTITY;
  if (!backupPath) throw new Error("RESTORE_BACKUP is required");
  if (!targetPath) throw new Error("RESTORE_DB_PATH is required");
  if (!identity) throw new Error("BACKUP_AGE_IDENTITY is required");
  if (!(await pathExists(backupPath))) {
    throw new Error(`backup not found: ${backupPath}`);
  }
  if (!(await pathExists(identity))) {
    throw new Error(`age identity not found: ${identity}`);
  }

  const root = backupRoot(env);
  const relativeIdentity = path.relative(root, path.resolve(identity));
  if (
    relativeIdentity === "" ||
    (!relativeIdentity.startsWith("..") && !path.isAbsolute(relativeIdentity))
  ) {
    throw new Error("age identity must not be stored inside the backup directory");
  }
  if ((await pathExists(targetPath)) && env.RESTORE_FORCE !== "true") {
    throw new Error(
      `restore target already exists: ${targetPath}; set RESTORE_FORCE=true to replace it`,
    );
  }

  const workDir = path.resolve(env.RESTORE_WORK_DIR ?? path.join(root, "restore-work"));
  await ensureDir(workDir);
  const base = `restore-${timestamp()}-${randomUUID().slice(0, 8)}`;
  const gzPath = path.join(workDir, `${base}.db.gz`);
  const rawPath = path.join(workDir, `${base}.db`);
  const tempTarget = `${targetPath}.restoring`;

  const cleanup = async () => {
    await rm(gzPath, { force: true });
    await rm(rawPath, { force: true });
    await rm(`${rawPath}-wal`, { force: true });
    await rm(`${rawPath}-shm`, { force: true });
    await rm(tempTarget, { force: true });
    await rm(`${tempTarget}-wal`, { force: true });
    await rm(`${tempTarget}-shm`, { force: true });
  };

  try {
    await decryptAge(backupPath, gzPath, identity, env);
    await gunzipFile(gzPath, rawPath);
    validateDatabase(rawPath);
    await ensureDir(path.dirname(targetPath));

    await moveFile(rawPath, tempTarget);
    const finalValidation = validateDatabase(tempTarget);

    if (await pathExists(targetPath)) {
      if (env.RESTORE_FORCE !== "true") {
        throw new Error("restore target exists");
      }
      const previous = `${targetPath}.pre-restore-${timestamp()}`;
      await moveFile(targetPath, previous);
      for (const suffix of ["-wal", "-shm"]) {
        if (await pathExists(`${targetPath}${suffix}`)) {
          await moveFile(`${targetPath}${suffix}`, `${previous}${suffix}`);
        }
      }
    }

    await moveFile(tempTarget, targetPath);
    await cleanup();
    const result = {
      target: targetPath,
      validation: finalValidation,
      sourceBackup: backupPath,
    };
    log("restore_succeeded", {
      target: targetPath,
      tables: finalValidation.tables,
      migrations: finalValidation.migrations,
    });
    return result;
  } catch (error) {
    await cleanup();
    const reason = error instanceof Error ? error.message : String(error);
    log("restore_failed", { reason });
    await sendAlert({ event: "restore_failed", reason }, env);
    throw error;
  }
}

export async function writeJson(file, value) {
  await writeFile(file, JSON.stringify(value, null, 2));
}

export async function fileInfo(file) {
  const info = await stat(file);
  return { bytes: info.size, mtimeMs: info.mtimeMs };
}
