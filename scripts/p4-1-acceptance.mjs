import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import {
  runBackup,
  runRestore,
  validateDatabase,
} from "./p4-1-lib.mjs";

const ROOT = process.cwd();
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const DATA = path.join(ROOT, "data");
const SOURCE_DB = path.join(DATA, "p4-1-source.db");
const RESTORED_DB = path.join(DATA, "p4-1-restored.db");
const WRONG_DB = path.join(DATA, "p4-1-wrong.db");
const CORRUPT_TARGET_DB = path.join(DATA, "p4-1-corrupt-target.db");
const EXISTING_TARGET_DB = path.join(DATA, "p4-1-existing.db");
const CORRUPT_SOURCE_DB = path.join(DATA, "p4-1-corrupt.db");
const BACKUP_DIR = path.join(DATA, "p4-1-backups");
const OFFSITE_DIR = path.join(DATA, "p4-1-offsite");
const IDENTITY = path.join(DATA, "p4-1-age-identity.txt");
const WRONG_IDENTITY = path.join(DATA, "p4-1-age-wrong.txt");
const SEED_HTTP = path.join(DATA, "p4-1-http-seed.json");
const SEED_DATA = path.join(DATA, "p4-1-data-seed.json");
const EVIDENCE = path.join(DATA, "p4-1-acceptance-evidence.json");
const CORRUPT_BACKUP = path.join(DATA, "p4-1-corrupt.age");
const PORT = 3240;
const BASE = `http://localhost:${PORT}`;
const SECRET = "p4-1-acceptance-secret-at-least-32-characters";
const PASSWORD = "CorrectHorseBattery9!";
const checks = [];
const evidence = { startedAt: new Date().toISOString(), checks };
let activeAlertServer = null;
let activeSourceWriter = null;

function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function envForDb(dbPath, extra = {}) {
  return {
    ...process.env,
    DATABASE_URL: `file:./${path.relative(ROOT, dbPath).replaceAll("\\", "/")}`,
    APP_URL: BASE,
    BETTER_AUTH_SECRET: SECRET,
    ENABLE_PERSISTENT_FIXTURE: "true",
    ...extra,
  };
}

function run(command, args, env, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env,
    encoding: "utf8",
    shell: options.shell ?? process.platform === "win32",
    timeout: 120_000,
    maxBuffer: 10 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(
      `${path.basename(command)} failed (${result.status}): ${
        result.stderr || result.stdout || "unknown"
      }`,
    );
  }
  return result;
}

function migrate(dbPath) {
  run(NPX, ["prisma", "migrate", "deploy"], envForDb(dbPath));
}

function seedHttp() {
  run(
    NPX,
    ["tsx", "scripts/p3-3-4-http-seed.ts"],
    envForDb(SOURCE_DB, {
      P3_E2E_SEED_OUT: SEED_HTTP,
    }),
  );
  return JSON.parse(readFileSync(SEED_HTTP, "utf8"));
}

function seedData() {
  run(
    NPX,
    ["tsx", "scripts/p3-3-4-seed.ts"],
    envForDb(SOURCE_DB, {
      P3_E2E_MODE: "full",
      P3_E2E_SEED_OUT: SEED_DATA,
    }),
  );
  return JSON.parse(readFileSync(SEED_DATA, "utf8"));
}

function resolveAgeTools() {
  if (process.env.P4_AGE_BIN) {
    return {
      ageBin: process.env.P4_AGE_BIN,
      keygenBin:
        process.env.P4_AGE_KEYGEN_BIN ??
        path.join(path.dirname(process.env.P4_AGE_BIN), "age-keygen"),
      mode: "external-age",
    };
  }
  const realAge = path.join(DATA, "tools", "age", "age.exe");
  const realKeygen = path.join(DATA, "tools", "age", "age-keygen.exe");
  if (existsSync(realAge) && existsSync(realKeygen)) {
    return { ageBin: realAge, keygenBin: realKeygen, mode: "age" };
  }
  if (process.platform === "win32") {
    if (process.env.P4_ALLOW_TEST_AGE !== "true") {
      throw new Error(
        "age is not available; install age or set P4_ALLOW_TEST_AGE=true only for local test-double runs",
      );
    }
    return {
      ageBin: path.join(ROOT, "scripts", "p4-test-age-shim.cmd"),
      keygenBin: path.join(ROOT, "scripts", "p4-test-age-keygen.cmd"),
      mode: "test-double",
    };
  }
  throw new Error("age is not available; install age or set P4_AGE_BIN");
}

function generateIdentity(keygenBin, target) {
  rmSync(target, { force: true });
  const result = spawnSync(keygenBin, ["-o", target], {
    cwd: ROOT,
    encoding: "utf8",
    shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(keygenBin),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || "age-keygen failed");
  }
  const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const match = text.match(/Public key:\s*(\S+)/u);
  if (!match) throw new Error("age-keygen did not print a public key");
  return match[1];
}

function dbQuery(dbPath, sql, params = []) {
  const db = new Database(dbPath, { readonly: true, timeout: 5_000 });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function startServer(dbPath) {
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-p", String(PORT)],
    {
      cwd: ROOT,
      env: envForDb(dbPath),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const logs = [];
  child.stdout?.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr?.on("data", (chunk) => logs.push(String(chunk)));
  return { child, logs };
}

async function waitForHealth(child, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false;
    try {
      const response = await fetch(`${BASE}/api/health`, {
        signal: AbortSignal.timeout(1_000),
      });
      if (response.status === 200) return true;
    } catch {
      // retry
    }
    await wait(200);
  }
  return false;
}

async function stopServer(child) {
  if (child.exitCode !== null) return;
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
      encoding: "utf8",
      shell: true,
    });
  } else {
    child.kill("SIGTERM");
  }
  await new Promise((resolve) => {
    const timer = setTimeout(resolve, 10_000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function request(pathname, options = {}) {
  const headers = { Origin: BASE };
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${BASE}${pathname}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, headers: response.headers, text, json };
}

function countDailyBackups() {
  const dir = path.join(BACKUP_DIR, "daily");
  if (!existsSync(dir)) return 0;
  return readdirSyncCompat(dir).filter((name) => name.endsWith(".db.gz.age"))
    .length;
}

import { readdirSync as readdirSyncCompat } from "node:fs";

async function main() {
  mkdirSync(DATA, { recursive: true });
  for (const file of [
    SOURCE_DB,
    `${SOURCE_DB}-wal`,
    `${SOURCE_DB}-shm`,
    RESTORED_DB,
    `${RESTORED_DB}-wal`,
    `${RESTORED_DB}-shm`,
    WRONG_DB,
    CORRUPT_TARGET_DB,
    EXISTING_TARGET_DB,
    CORRUPT_SOURCE_DB,
    BACKUP_DIR,
    OFFSITE_DIR,
    IDENTITY,
    WRONG_IDENTITY,
    SEED_HTTP,
    SEED_DATA,
    CORRUPT_BACKUP,
  ]) {
    rmSync(file, { recursive: true, force: true });
  }

  migrate(SOURCE_DB);
  check("source database migrated", true);
  const httpSeed = seedHttp();
  const dataSeed = seedData();
  check("source auth accounts seeded", Boolean(httpSeed.admin?.id));
  check("source long-term data seeded", Boolean(dataSeed.settling?.gameId));

  const tools = resolveAgeTools();
  const recipient = generateIdentity(tools.keygenBin, IDENTITY);
  const wrongRecipient = generateIdentity(tools.keygenBin, WRONG_IDENTITY);
  check("age identity generated", Boolean(recipient));
  check("wrong identity generated for negative test", Boolean(wrongRecipient));

  let alertPayload = null;
  const alertServer = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      try {
        alertPayload = JSON.parse(body);
      } catch {
        alertPayload = { raw: body };
      }
      res.statusCode = 200;
      res.end("ok");
    });
  });
  await new Promise((resolve) => alertServer.listen(0, "127.0.0.1", resolve));
  activeAlertServer = alertServer;
  const alertPort = alertServer.address().port;
  const alertWebhook = `http://127.0.0.1:${alertPort}/alert`;

  const backupEnv = {
    ...process.env,
    BACKUP_DB_PATH: SOURCE_DB,
    BACKUP_DIR,
    BACKUP_OFFSITE_DIR: OFFSITE_DIR,
    BACKUP_AGE_RECIPIENT: recipient,
    BACKUP_AGE_BIN: tools.ageBin,
    BACKUP_ALERT_WEBHOOK: alertWebhook,
    BACKUP_WEEKLY_FORCE: "true",
    BACKUP_KEEP_DAYS: "14",
  };

  const sourceWriter = new Database(SOURCE_DB);
  activeSourceWriter = sourceWriter;
  let writeCount = 0;
  const writer = setInterval(() => {
    try {
      sourceWriter
        .prepare(
          'insert into "SystemCheck" ("id", "label", "payload") values (?, ?, ?)',
        )
        .run(`p4-${writeCount}`, `writer-${writeCount}`, "{}");
      writeCount += 1;
    } catch {
      // keep backup test independent from writer errors
    }
  }, 10);

  const backup = await runBackup({ env: backupEnv });
  clearInterval(writer);
  sourceWriter.close();
  activeSourceWriter = null;
  check("backup succeeded while source was writable", Boolean(backup.backup));
  check("backup is encrypted", backup.backup.endsWith(".db.gz.age"));
  check("backup validation is ok", backup.validation.integrity === "ok");
  check("backup produced checksum sidecar", existsSync(`${backup.backup}.sha256`));
  check("backup produced metadata sidecar", existsSync(`${backup.backup}.meta.json`));
  check("offsite backup copied", Boolean(backup.offsite) && existsSync(backup.offsite));
  const dailyCount = countDailyBackups();
  check("daily retention directory has backup", dailyCount >= 1);
  const dailyNames = readdirSyncCompat(path.join(BACKUP_DIR, "daily"));
  check(
    "retention directory contains no plaintext database",
    dailyNames.every(
      (name) => name.endsWith(".db.gz.age") || name.endsWith(".sha256") || name.endsWith(".meta.json"),
    ),
  );

  const oldBackup = path.join(
    BACKUP_DIR,
    "daily",
    "youju-20000101T000000000Z-retention.db.gz.age",
  );
  writeFileSync(oldBackup, "old backup marker", "utf8");
  const oldTime = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
  utimesSync(oldBackup, oldTime, oldTime);
  const retentionBackup = await runBackup({ env: backupEnv });
  check(
    "retention prunes expired daily backup",
    retentionBackup.pruned.daily >= 1 && !existsSync(oldBackup),
  );

  const failedBackupCount = countDailyBackups();
  const missingRecipient = await runBackup({
    env: { ...backupEnv, BACKUP_AGE_RECIPIENT: "" },
  }).catch((error) => error);
  await wait(100);
  check(
    "backup failure is rejected without retention entry",
    missingRecipient instanceof Error &&
      countDailyBackups() === failedBackupCount,
  );
  check(
    "backup failure sends alert webhook",
    alertPayload?.event === "backup_failed",
    alertPayload?.event ?? "missing",
  );

  writeFileSync(CORRUPT_SOURCE_DB, "not a sqlite database", "utf8");
  const corruptSource = await runBackup({
    env: {
      ...backupEnv,
      BACKUP_DB_PATH: CORRUPT_SOURCE_DB,
      BACKUP_ALERT_WEBHOOK: "",
    },
  }).catch((error) => error);
  check(
    "corrupt source backup fails",
    corruptSource instanceof Error &&
      countDailyBackups() === failedBackupCount,
  );

  const wrongRestore = await runRestore({
    env: {
      ...process.env,
      BACKUP_DIR,
      RESTORE_BACKUP: backup.backup,
      RESTORE_DB_PATH: WRONG_DB,
      BACKUP_AGE_IDENTITY: WRONG_IDENTITY,
      BACKUP_AGE_BIN: tools.ageBin,
      RESTORE_WORK_DIR: path.join(DATA, "p4-1-restore-work"),
    },
  }).catch((error) => error);
  check(
    "wrong age identity is rejected without target",
    wrongRestore instanceof Error && !existsSync(WRONG_DB),
  );

  copyFileSync(backup.backup, CORRUPT_BACKUP);
  const corruptData = readFileSync(CORRUPT_BACKUP);
  corruptData[Math.floor(corruptData.length / 2)] ^= 0xff;
  writeFileSync(CORRUPT_BACKUP, corruptData);
  const corruptRestore = await runRestore({
    env: {
      ...process.env,
      BACKUP_DIR,
      RESTORE_BACKUP: CORRUPT_BACKUP,
      RESTORE_DB_PATH: CORRUPT_TARGET_DB,
      BACKUP_AGE_IDENTITY: IDENTITY,
      BACKUP_AGE_BIN: tools.ageBin,
      RESTORE_WORK_DIR: path.join(DATA, "p4-1-restore-work"),
    },
  }).catch((error) => error);
  check(
    "corrupt encrypted backup is rejected without target",
    corruptRestore instanceof Error && !existsSync(CORRUPT_TARGET_DB),
  );

  writeFileSync(EXISTING_TARGET_DB, "existing target", "utf8");
  const existingRestore = await runRestore({
    env: {
      ...process.env,
      BACKUP_DIR,
      RESTORE_BACKUP: backup.backup,
      RESTORE_DB_PATH: EXISTING_TARGET_DB,
      BACKUP_AGE_IDENTITY: IDENTITY,
      BACKUP_AGE_BIN: tools.ageBin,
      RESTORE_WORK_DIR: path.join(DATA, "p4-1-restore-work"),
    },
  }).catch((error) => error);
  check(
    "restore refuses existing target without force",
    existingRestore instanceof Error &&
      readFileSync(EXISTING_TARGET_DB, "utf8") === "existing target",
  );

  const restored = await runRestore({
    env: {
      ...process.env,
      BACKUP_DIR,
      RESTORE_BACKUP: backup.backup,
      RESTORE_DB_PATH: RESTORED_DB,
      BACKUP_AGE_IDENTITY: IDENTITY,
      BACKUP_AGE_BIN: tools.ageBin,
      RESTORE_WORK_DIR: path.join(DATA, "p4-1-restore-work"),
    },
  });
  check("valid backup restores to fresh target", existsSync(restored.target));
  const restoredValidation = validateDatabase(RESTORED_DB);
  check(
    "restored database has key tables and business rows",
    restoredValidation.games > 0 &&
      restoredValidation.days > 0 &&
      restoredValidation.revisions > 0 &&
      restoredValidation.snapshots > 0 &&
      restoredValidation.audits > 0,
  );

  const smokeResult = spawnSync(
    process.execPath,
    ["scripts/restore-smoke.mjs"],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        RESTORE_DB_PATH: RESTORED_DB,
        RESTORE_SMOKE_REQUIRE_DATA: "true",
      },
      encoding: "utf8",
    },
  );
  check(
    "restored database passes data smoke",
    smokeResult.status === 0,
    (smokeResult.stdout || smokeResult.stderr).trim().slice(-300),
  );

  const server = startServer(RESTORED_DB);
  const healthy = await waitForHealth(server.child);
  check("restored database starts production server", healthy);
  if (healthy) {
    const recovered = dbQuery(
      RESTORED_DB,
      `select "status" from "GameDay" where id = ?`,
      [dataSeed.settling.dayId],
    );
    check(
      "startup recovery on restored database turns SETTLING into LOCKED",
      recovered[0]?.status === "LOCKED",
    );
    const audit = dbQuery(
      RESTORED_DB,
      `select "actorId", "detail" from "AdminAuditLog"
       where action = 'SETTLE_INTERRUPTED' and "targetId" = ?`,
      [dataSeed.settling.dayId],
    );
    let auditDetail = null;
    try {
      auditDetail = audit[0]?.detail ? JSON.parse(audit[0].detail) : null;
    } catch {
      auditDetail = null;
    }
    check(
      "restored database recovery audit uses SYSTEM",
      audit.length === 1 &&
        audit[0].actorId === "system" &&
        auditDetail?.actorType === "SYSTEM",
    );

    const login = await request("/api/auth/sign-in/email", {
      method: "POST",
      body: { email: httpSeed.admin.email, password: PASSWORD },
    });
    const cookie = login.headers
      .getSetCookie()
      .map((value) => value.split(";")[0])
      .filter(Boolean)
      .join("; ");
    check("admin login works after restore", login.status === 200 && Boolean(cookie));

    const games = await request("/api/admin/games?limit=5", { cookie });
    check(
      "admin game data readable after restore",
      games.status === 200 &&
        (games.json?.data?.games?.length ?? 0) > 0,
    );
    const roomCreate = await request("/api/rooms", {
      method: "POST",
      cookie,
      body: { name: "P4-1 恢复 Smoke", maxPlayers: 4 },
    });
    check("room create works after restore", roomCreate.status === 200);
    const roomCode = roomCreate.json?.data?.room?.code;
    const rooms = await request(`/api/rooms/${roomCode}`, { cookie });
    check(
      "room readable after restore",
      rooms.status === 200 &&
        rooms.json?.data?.room?.code === roomCode,
    );
  }
  await stopServer(server.child);

  const beforeMigrationBackup = countDailyBackups();
  const migrateSafe = spawnSync(
    process.execPath,
    ["scripts/migrate-deploy-safe.mjs"],
    {
      cwd: ROOT,
      env: {
        ...backupEnv,
        DATABASE_URL: `file:./${path.relative(ROOT, SOURCE_DB).replaceAll("\\", "/")}`,
      },
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  check(
    "migration-safe creates pre-migration backup and succeeds",
    migrateSafe.status === 0 &&
      countDailyBackups() > beforeMigrationBackup,
    (migrateSafe.stderr || migrateSafe.stdout || "").trim().slice(-300),
  );

  evidence.finishedAt = new Date().toISOString();
  evidence.encryptionMode = tools.mode;
  evidence.sourceValidation = validateDatabase(SOURCE_DB);
  evidence.restoredValidation = restoredValidation;
  evidence.backup = {
    path: backup.backup,
    bytes: backup.bytes,
    offsite: backup.offsite,
    sha256: backup.sha256,
  };
  evidence.serverLogTail = server.logs.join("").slice(-2_000);
  alertServer.close();
  activeAlertServer = null;
  writeFileSync(EVIDENCE, JSON.stringify(evidence, null, 2));

  for (const file of [
    SOURCE_DB,
    `${SOURCE_DB}-wal`,
    `${SOURCE_DB}-shm`,
    RESTORED_DB,
    `${RESTORED_DB}-wal`,
    `${RESTORED_DB}-shm`,
    WRONG_DB,
    CORRUPT_TARGET_DB,
    EXISTING_TARGET_DB,
    CORRUPT_SOURCE_DB,
    CORRUPT_BACKUP,
    SEED_HTTP,
    SEED_DATA,
    IDENTITY,
    WRONG_IDENTITY,
  ]) {
    rmSync(file, { recursive: true, force: true });
  }
  for (const dir of [
    BACKUP_DIR,
    OFFSITE_DIR,
    path.join(DATA, "p4-1-restore-work"),
  ]) {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`[p4-1] evidence: ${EVIDENCE}`);
  const failed = checks.filter((item) => !item.ok);
  console.log(
    `[p4-1] ${checks.length - failed.length}/${checks.length} checks passed`,
  );
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("[p4-1] fatal error");
  console.error(error);
  activeSourceWriter?.close();
  activeAlertServer?.close();
  process.exitCode = 1;
});
