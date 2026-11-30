import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";

const ROOT = process.cwd();
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const DATA_DIR = path.join(ROOT, "data");
const MAIN_DB = path.join(DATA_DIR, "p3-3-4-restart.db");
const FAILURE_DB = path.join(DATA_DIR, "p3-3-4-failure.db");
const MAIN_PORT = 3210;
const FAILURE_PORT = 3211;
const SECRET = "p3-3-4-e2e-secret-at-least-32-characters";
const checks = [];
const evidence = { startedAt: new Date().toISOString(), checks };

function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function dbUrl(dbPath) {
  return `file:./${path.relative(ROOT, dbPath).replaceAll("\\", "/")}`;
}

function serverEnv(dbPath, port) {
  return {
    ...process.env,
    DATABASE_URL: dbUrl(dbPath),
    APP_URL: `http://localhost:${port}`,
    BETTER_AUTH_SECRET: SECRET,
    ENABLE_PERSISTENT_FIXTURE: "true",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    PORT: String(port),
  };
}

function seedEnv(dbPath, mode, outputPath) {
  return {
    ...process.env,
    DATABASE_URL: dbUrl(dbPath),
    APP_URL: `http://localhost:${MAIN_PORT}`,
    BETTER_AUTH_SECRET: SECRET,
    ENABLE_PERSISTENT_FIXTURE: "true",
    P3_E2E_MODE: mode,
    P3_E2E_RUN_ID: String(Date.now()),
    P3_E2E_SEED_OUT: outputPath,
  };
}

function removeDb(dbPath) {
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
}

function migrate(dbPath) {
  const result = spawnSync(NPX, ["prisma", "migrate", "deploy"], {
    cwd: ROOT,
    env: serverEnv(dbPath, MAIN_PORT),
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  if (result.status !== 0) {
    throw new Error(
      `migrate failed: ${result.stderr || result.stdout || "unknown"}`,
    );
  }
}

function seed(dbPath, mode, outputPath) {
  const result = spawnSync(NPX, ["tsx", "scripts/p3-3-4-seed.ts"], {
    cwd: ROOT,
    env: seedEnv(dbPath, mode, outputPath),
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  if (result.status !== 0) {
    throw new Error(
      `seed failed: ${result.stderr || result.stdout || "unknown"}`,
    );
  }
  return JSON.parse(readFileSync(outputPath, "utf8"));
}

function startServer(dbPath, port) {
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-p", String(port)],
    {
      cwd: ROOT,
      env: serverEnv(dbPath, port),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const logs = [];
  child.stdout?.on("data", (chunk) => logs.push(String(chunk)));
  child.stderr?.on("data", (chunk) => logs.push(String(chunk)));
  return { child, logs };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(child, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) return false;
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`, {
        signal: AbortSignal.timeout(1_000),
      });
      if (response.status === 200) return true;
    } catch {
      // server not ready yet
    }
    await wait(200);
  }
  return false;
}

function waitForExit(child, timeoutMs) {
  if (child.exitCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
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
  await waitForExit(child, 10_000);
}

function query(dbPath, sql, params = []) {
  const db = new Database(dbPath, { readonly: true, timeout: 5_000 });
  try {
    return db.prepare(sql).all(...params);
  } finally {
    db.close();
  }
}

async function main() {
  if (!existsSync(NEXT_BIN)) {
    throw new Error("next binary not found; run npm run build first");
  }
  mkdirSync(DATA_DIR, { recursive: true });
  for (const db of [MAIN_DB, FAILURE_DB]) removeDb(db);

  const seedMainPath = path.join(DATA_DIR, "p3-3-4-seed-main.json");
  const seedFailurePath = path.join(DATA_DIR, "p3-3-4-seed-failure.json");

  migrate(MAIN_DB);
  check("main database migrated", true);

  let mainServer = startServer(MAIN_DB, MAIN_PORT);
  let healthy = await waitForHealth(mainServer.child, MAIN_PORT, 30_000);
  check("production server started", healthy);
  if (!healthy) throw new Error("main server did not become healthy");

  const mainSeed = seed(MAIN_DB, "full", seedMainPath);
  const beforeRows = query(
    MAIN_DB,
    `select id, status, "settleAttemptId", "settlementSeed", "previewHash", "previewedAt"
     from "GameDay" where id = ?`,
    [mainSeed.settling.dayId],
  );
  const before = beforeRows[0];
  check(
    "SETTLING persisted before restart",
    before?.status === "SETTLING" &&
      before?.settleAttemptId === mainSeed.settling.attemptId,
    before?.status ?? "missing",
  );
  check(
    "settlementSeed/previewHash persisted before restart",
    Boolean(before?.settlementSeed) && Boolean(before?.previewHash),
  );

  await stopServer(mainServer.child);
  check("production server stopped", mainServer.child.exitCode !== null);

  mainServer = startServer(MAIN_DB, MAIN_PORT);
  healthy = await waitForHealth(mainServer.child, MAIN_PORT, 30_000);
  check("production server restarted", healthy);
  if (!healthy) throw new Error("main server did not restart");

  const afterRows = query(
    MAIN_DB,
    `select id, status, "settleAttemptId", "settlementSeed", "previewHash", "previewedAt",
            "interruptedAt", "settleError"
     from "GameDay" where id = ?`,
    [mainSeed.settling.dayId],
  );
  const after = afterRows[0];
  check(
    "restart recovery completed before first health request",
    after?.status === "LOCKED",
    after?.status ?? "missing",
  );
  check(
    "recovered day kept settlementSeed",
    after?.settlementSeed === before?.settlementSeed,
  );
  check(
    "recovered day kept previewHash",
    after?.previewHash === before?.previewHash,
  );
  check(
    "recovered day kept previewedAt",
    String(after?.previewedAt) === String(before?.previewedAt),
  );
  check(
    "recovered day cleared attempt and recorded interruption",
    after?.settleAttemptId === null &&
      after?.interruptedAt !== null &&
      after?.settleError === "interrupted",
  );

  const interruptedAudits = query(
    MAIN_DB,
    `select "actorId", detail from "AdminAuditLog"
     where action = 'SETTLE_INTERRUPTED' and "targetId" = ?`,
    [mainSeed.settling.dayId],
  );
  const interruptedAudit = interruptedAudits[0];
  let auditDetail = null;
  try {
    auditDetail = interruptedAudit?.detail
      ? JSON.parse(interruptedAudit.detail)
      : null;
  } catch {
    auditDetail = null;
  }
  check(
    "SETTLE_INTERRUPTED audit written by SYSTEM",
    interruptedAudits.length === 1 &&
      interruptedAudit?.actorId === "system" &&
      auditDetail?.actorType === "SYSTEM",
    interruptedAudit?.actorId ?? "missing",
  );

  const systemRows = query(
    MAIN_DB,
    `select id, name, role, status from "user" where id = 'system'`,
  );
  check(
    "SYSTEM actor exists and cannot log in",
    systemRows.length === 1 &&
      systemRows[0].status === "SUSPENDED" &&
      systemRows[0].name === "SYSTEM",
  );

  const settledRows = query(
    MAIN_DB,
    `select status from "GameDay" where id = ?`,
    [mainSeed.settled.dayId],
  );
  check(
    "previously SETTLED day unaffected by restart recovery",
    settledRows[0]?.status === "SETTLED",
  );

  await stopServer(mainServer.child);
  check("restarted server stopped", mainServer.child.exitCode !== null);

  // Failure injection: SETTLING exists, but the SYSTEM email is already owned
  // by a different user, so ensureSystemActor must fail during register().
  migrate(FAILURE_DB);
  const failureSeed = seed(FAILURE_DB, "failure", seedFailurePath);
  const failureDay = query(
    FAILURE_DB,
    `select status from "GameDay" where id = ?`,
    [failureSeed.settling.dayId],
  );
  check("failure fixture has persisted SETTLING", failureDay[0]?.status === "SETTLING");

  const failureServer = startServer(FAILURE_DB, FAILURE_PORT);
  const failureHealthy = await waitForHealth(
    failureServer.child,
    FAILURE_PORT,
    15_000,
  );
  const failureExit = await waitForExit(failureServer.child, 15_000);
  if (failureHealthy) {
    check("recovery failure blocks serving", false, "health endpoint responded");
  } else {
    check(
      "recovery failure blocks serving",
      true,
      failureExit === null ? "server did not serve" : `server exited (${failureExit})`,
    );
  }
  await stopServer(failureServer.child);

  evidence.finishedAt = new Date().toISOString();
  evidence.main = {
    seed: mainSeed,
    before: before ?? null,
    after: after ?? null,
    interruptedAudit: interruptedAudit ?? null,
    systemActor: systemRows[0] ?? null,
    settledDayStatus: settledRows[0]?.status ?? null,
    serverLogTail: mainServer.logs.join("").slice(-2_000),
  };
  evidence.failure = {
    seed: failureSeed,
    healthResponded: failureHealthy,
    exitCode: failureExit,
    serverLogTail: failureServer.logs.join("").slice(-2_000),
  };
  const evidencePath = path.join(DATA_DIR, "p3-3-4-restart-evidence.json");
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), "utf8");
  console.log(`[p3-3-4] evidence: ${evidencePath}`);

  for (const db of [MAIN_DB, FAILURE_DB]) removeDb(db);
  rmSync(seedMainPath, { force: true });
  rmSync(seedFailurePath, { force: true });

  const failed = checks.filter((item) => !item.ok);
  console.log(
    `[p3-3-4] ${checks.length - failed.length}/${checks.length} checks passed`,
  );
  if (failed.length > 0) process.exitCode = 1;
}

main().catch(async (error) => {
  console.error("[p3-3-4] fatal error");
  console.error(error);
  for (const db of [MAIN_DB, FAILURE_DB]) removeDb(db);
  process.exitCode = 1;
});
