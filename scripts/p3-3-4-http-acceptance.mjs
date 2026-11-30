import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
const NEXT_BIN = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
const DATA_DIR = path.join(ROOT, "data");
const DB_PATH = path.join(DATA_DIR, "p3-3-4-http.db");
const PORT = 3220;
const BASE = `http://localhost:${PORT}`;
const SECRET = "p3-3-4-http-secret-at-least-32-characters";
const checks = [];
const evidence = { startedAt: new Date().toISOString(), checks };

function check(name, ok, detail = "") {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function dbUrl() {
  return `file:./${path.relative(ROOT, DB_PATH).replaceAll("\\", "/")}`;
}

function env() {
  return {
    ...process.env,
    DATABASE_URL: dbUrl(),
    APP_URL: BASE,
    BETTER_AUTH_SECRET: SECRET,
    ENABLE_PERSISTENT_FIXTURE: "true",
    NODE_ENV: "production",
    NEXT_TELEMETRY_DISABLED: "1",
    PORT: String(PORT),
  };
}

function removeDb() {
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
}

function migrate() {
  const result = spawnSync(NPX, ["prisma", "migrate", "deploy"], {
    cwd: ROOT,
    env: env(),
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || "migrate failed");
  }
}

function seed() {
  const outputPath = path.join(DATA_DIR, "p3-3-4-http-seed.json");
  const result = spawnSync(NPX, ["tsx", "scripts/p3-3-4-http-seed.ts"], {
    cwd: ROOT,
    env: { ...env(), P3_E2E_SEED_OUT: outputPath },
    encoding: "utf8",
    shell: true,
    timeout: 120_000,
  });
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || "seed failed");
  }
  return JSON.parse(readFileSync(outputPath, "utf8"));
}

function startServer() {
  const child = spawn(
    process.execPath,
    [NEXT_BIN, "start", "-p", String(PORT)],
    {
      cwd: ROOT,
      env: env(),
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

async function waitForHealth(child, timeoutMs) {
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
    redirect: "manual",
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, text, json, headers: response.headers };
}

async function readUntil(reader, predicate, timeoutMs = 10_000) {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await Promise.race([
      reader.read(),
      new Promise((resolve) => setTimeout(() => resolve(null), 250)),
    ]);
    if (!result) continue;
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
    if (predicate(buffer)) return buffer;
  }
  return buffer;
}

async function main() {
  mkdirSync(DATA_DIR, { recursive: true });
  removeDb();
  migrate();
  check("HTTP E2E database migrated", true);

  const server = startServer();
  const healthy = await waitForHealth(server.child, 30_000);
  check("production server started for HTTP E2E", healthy);
  if (!healthy) throw new Error("server did not become healthy");

  const seeded = seed();
  const admin = seeded.admin;
  const players = seeded.players;
  const outsider = seeded.outsider;

  const create = await request("/api/admin/games", {
    method: "POST",
    cookie: admin.cookie,
    body: {
      gameType: "persistent-fixture",
      participants: players.map((player) => ({ userId: player.id })),
      config: { finishAfterDay: 2 },
      cycle: {
        totalDays: 3,
        submissionDurationMs: 3_600_000,
        timezone: "Asia/Shanghai",
        firstDayOpensAt: new Date(Date.now() - 1_000).toISOString(),
      },
    },
  });
  check("admin creates persistent game via HTTP", create.status === 200);
  const gameId = create.json?.data?.game?.gameId;
  check("game id returned", Boolean(gameId));

  const adminView = await request(`/api/admin/games/${gameId}`, {
    cookie: admin.cookie,
  });
  check("admin public view opens", adminView.status === 200);
  check(
    "admin view hides state/secret fields",
    !adminView.text.includes("\"state\"") &&
      !adminView.text.includes("\"settlementSeed\"") &&
      !adminView.text.includes("\"snapshot\"") &&
      !adminView.text.includes("\"submissions\""),
  );

  const outsiderView = await request(`/api/games/${gameId}`, {
    cookie: outsider.cookie,
  });
  check("non-participant player view is 404", outsiderView.status === 404);
  const outsiderHistory = await request(`/api/games/${gameId}/history`, {
    cookie: outsider.cookie,
  });
  check("non-participant history is 404", outsiderHistory.status === 404);
  const outsiderAdmin = await request(`/api/admin/games/${gameId}`, {
    cookie: outsider.cookie,
  });
  check("non-admin admin view is 403", outsiderAdmin.status === 403);

  const guestResponse = await request("/api/auth/guest", {
    method: "POST",
    body: { name: "P3-3-4 游客" },
  });
  const guestCookie = guestResponse.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .filter(Boolean)
    .join("; ");
  const guestView = await request(`/api/games/${gameId}`, {
    cookie: guestCookie,
  });
  check("guest persistent view is registered-only 403", guestView.status === 403);
  const guestAdmin = await request(`/api/admin/games/${gameId}`, {
    cookie: guestCookie,
  });
  check("guest admin endpoint is 403", guestAdmin.status === 403);

  for (const [index, player] of players.slice(0, 2).entries()) {
    const submission = await request(`/api/games/${gameId}/submissions`, {
      method: "POST",
      cookie: player.cookie,
      body: {
        dayNumber: 1,
        requestId: `http-submit-${index}`,
        expectedRevision: 0,
        payload: { value: index === 0 ? 7 : 3 },
      },
    });
    check(`player ${index + 1} submits via HTTP`, submission.status === 200);
  }
  const ownHistory = await request(`/api/games/${gameId}/submissions`, {
    cookie: players[0].cookie,
  });
  const otherHistory = await request(`/api/games/${gameId}/submissions`, {
    cookie: players[2].cookie,
  });
  check("player submission history opens", ownHistory.status === 200);
  check(
    "player history exposes only own revisions",
    otherHistory.status === 200 &&
      (otherHistory.json?.data?.history?.revisions?.length ?? 0) === 0,
  );

  const pause = await request(`/api/admin/games/${gameId}/days/1/pause`, {
    method: "POST",
    cookie: admin.cookie,
  });
  check("OPEN pause succeeds", pause.status === 200);
  const pausedView = await request(`/api/games/${gameId}`, {
    cookie: players[0].cookie,
  });
  check("player sees PAUSED", pausedView.json?.data?.game?.day?.status === "PAUSED");
  const previewPaused = await request(
    `/api/admin/games/${gameId}/days/1/preview`,
    { method: "POST", cookie: admin.cookie },
  );
  check("PAUSED preview rejected", previewPaused.status === 409);
  const resume = await request(`/api/admin/games/${gameId}/days/1/resume`, {
    method: "POST",
    cookie: admin.cookie,
  });
  check("OPEN resume succeeds", resume.status === 200);

  const streamResponse = await fetch(`${BASE}/api/games/${gameId}/stream`, {
    headers: { Cookie: players[0].cookie, Origin: BASE },
  });
  check("persistent SSE opens", streamResponse.status === 200);
  const reader = streamResponse.body?.getReader();
  const ssePromise = reader
    ? readUntil(
        reader,
        (buffer) =>
          buffer.includes("event: day.updated") &&
          buffer.includes("\"status\":\"SETTLED\"") &&
          buffer.includes("event: game.updated"),
      )
    : Promise.resolve("");

  const lock = await request(`/api/admin/games/${gameId}/days/1/lock`, {
    method: "POST",
    cookie: admin.cookie,
  });
  check("admin locks day", lock.status === 200);
  const preview = await request(`/api/admin/games/${gameId}/days/1/preview`, {
    method: "POST",
    cookie: admin.cookie,
  });
  check("admin previews day", preview.status === 200);
  const previewHash = preview.json?.data?.preview?.previewHash;
  const attemptId = crypto.randomUUID();
  const settle = await request(`/api/admin/games/${gameId}/days/1/settle`, {
    method: "POST",
    cookie: admin.cookie,
    body: { settleAttemptId: attemptId, previewHash },
  });
  check("admin settles day", settle.status === 200);
  check(
    "settlement creates next day",
    settle.json?.data?.settlement?.nextDay?.dayNumber === 2,
  );
  const sseText = await ssePromise;
  check(
    "SSE emits SETTLED and game.updated after commit",
    sseText.includes("event: day.updated") &&
      sseText.includes("\"status\":\"SETTLED\"") &&
      sseText.includes("event: game.updated"),
  );
  check(
    "SSE contains no state/payload/snapshot/seed",
    !sseText.includes("\"state\"") &&
      !sseText.includes("\"payload\"") &&
      !sseText.includes("\"snapshot\"") &&
      !sseText.includes("settlementSeed"),
  );
  await reader?.cancel();

  const afterSseView = await request(`/api/games/${gameId}`, {
    cookie: players[0].cookie,
  });
  check(
    "client re-fetch after SSE sees next day",
    afterSseView.status === 200 &&
      afterSseView.json?.data?.game?.day?.dayNumber === 2 &&
      afterSseView.json?.data?.game?.day?.status === "OPEN",
  );
  const repeatedView = await request(`/api/games/${gameId}`, {
    cookie: players[0].cookie,
  });
  check(
    "repeated signals do not duplicate state",
    repeatedView.json?.data?.game?.revision ===
      afterSseView.json?.data?.game?.revision,
  );

  const history = await request(`/api/games/${gameId}/history`, {
    cookie: players[1].cookie,
  });
  check(
    "public history returns settled day report",
    history.status === 200 && history.json?.data?.history?.days?.length === 1,
  );
  check(
    "history contains no state/payload/snapshot",
    !history.text.includes("\"state\"") &&
      !history.text.includes("\"payload\"") &&
      !history.text.includes("\"snapshot\""),
  );

  const replay = await request(`/api/admin/games/${gameId}/days/1/settle`, {
    method: "POST",
    cookie: admin.cookie,
    body: { settleAttemptId: attemptId, previewHash },
  });
  check(
    "same attempt settlement replay is idempotent",
    replay.status === 200 &&
      replay.json?.data?.settlement?.idempotent === true,
  );
  const conflictingAttempt = await request(
    `/api/admin/games/${gameId}/days/1/settle`,
    {
      method: "POST",
      cookie: admin.cookie,
      body: { settleAttemptId: crypto.randomUUID(), previewHash },
    },
  );
  check(
    "different attempt settlement conflicts",
    conflictingAttempt.status === 409,
  );

  const rollback = await request(
    `/api/admin/games/${gameId}/days/1/rollback`,
    {
      method: "POST",
      cookie: admin.cookie,
      body: { reason: "HTTP E2E 回滚" },
    },
  );
  check("rollback succeeds while next day is empty", rollback.status === 200);
  check(
    "rollback returns LOCKED and monotonic revision",
    rollback.json?.data?.rollback?.status === "LOCKED" &&
      rollback.json?.data?.rollback?.revision === 2,
  );
  const historyAfterRollback = await request(
    `/api/games/${gameId}/history`,
    { cookie: players[0].cookie },
  );
  check(
    "rolled back day removed from public history",
    (historyAfterRollback.json?.data?.history?.days?.length ?? -1) === 0,
  );

  const secondPreview = await request(
    `/api/admin/games/${gameId}/days/1/preview`,
    { method: "POST", cookie: admin.cookie },
  );
  check("re-preview after rollback succeeds", secondPreview.status === 200);
  const secondSettle = await request(
    `/api/admin/games/${gameId}/days/1/settle`,
    {
      method: "POST",
      cookie: admin.cookie,
      body: {
        settleAttemptId: crypto.randomUUID(),
        previewHash: secondPreview.json?.data?.preview?.previewHash,
      },
    },
  );
  check("re-settle after rollback succeeds", secondSettle.status === 200);
  check(
    "re-settle reuses next day 2",
    secondSettle.json?.data?.settlement?.nextDay?.dayNumber === 2,
  );

  const lock2 = await request(`/api/admin/games/${gameId}/days/2/lock`, {
    method: "POST",
    cookie: admin.cookie,
  });
  check("LOCKED day 2 locks", lock2.status === 200);
  const pauseLocked = await request(
    `/api/admin/games/${gameId}/days/2/pause`,
    { method: "POST", cookie: admin.cookie },
  );
  check("LOCKED pause succeeds", pauseLocked.status === 200);
  const previewLockedPaused = await request(
    `/api/admin/games/${gameId}/days/2/preview`,
    { method: "POST", cookie: admin.cookie },
  );
  check(
    "LOCKED PAUSED preview rejected",
    previewLockedPaused.status === 409,
  );
  const resumeLocked = await request(
    `/api/admin/games/${gameId}/days/2/resume`,
    { method: "POST", cookie: admin.cookie },
  );
  check("LOCKED resume succeeds", resumeLocked.status === 200);

  const day2Preview = await request(
    `/api/admin/games/${gameId}/days/2/preview`,
    { method: "POST", cookie: admin.cookie },
  );
  check("day 2 preview opens", day2Preview.status === 200);
  const finish = await request(`/api/admin/games/${gameId}/days/2/settle`, {
    method: "POST",
    cookie: admin.cookie,
    body: {
      settleAttemptId: crypto.randomUUID(),
      previewHash: day2Preview.json?.data?.preview?.previewHash,
    },
  });
  check("final settlement finishes game", finish.status === 200);
  check(
    "finished game has no next day",
    finish.json?.data?.settlement?.status === "FINISHED" &&
      finish.json?.data?.settlement?.nextDay === null,
  );
  const finalView = await request(`/api/games/${gameId}`, {
    cookie: players[0].cookie,
  });
  check(
    "player view reports FINISHED",
    finalView.json?.data?.game?.status === "FINISHED",
  );

  // QUICK smoke: room creation, join, start, and player view remain functional.
  const room = await request("/api/rooms", {
    method: "POST",
    cookie: players[0].cookie,
    body: { name: "P3-3-4 QUICK 回归", maxPlayers: 4 },
  });
  check("QUICK room create succeeds", room.status === 200);
  const roomCode = room.json?.data?.room?.code;
  for (const player of players.slice(1)) {
    const join = await request(`/api/rooms/${roomCode}/join`, {
      method: "POST",
      cookie: player.cookie,
    });
    check(`QUICK player joins room`, join.status === 200);
  }
  const start = await request(`/api/rooms/${roomCode}/start`, {
    method: "POST",
    cookie: players[0].cookie,
    body: { gameType: "demo-quick", config: {} },
  });
  check("QUICK demo-quick start succeeds", start.status === 200);
  const quickGameId = start.json?.data?.gameId;
  const quickView = await request(`/api/games/${quickGameId}`, {
    cookie: players[0].cookie,
  });
  check("QUICK player view opens", quickView.status === 200);

  await stopServer(server.child);
  evidence.finishedAt = new Date().toISOString();
  evidence.gameId = gameId;
  evidence.quickGameId = quickGameId;
  evidence.sseTail = sseText.slice(-1_500);
  evidence.serverLogTail = server.logs.join("").slice(-2_000);
  const evidencePath = path.join(DATA_DIR, "p3-3-4-http-evidence.json");
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2), "utf8");
  console.log(`[p3-3-4-http] evidence: ${evidencePath}`);

  removeDb();
  rmSync(path.join(DATA_DIR, "p3-3-4-http-seed.json"), { force: true });
  const failed = checks.filter((item) => !item.ok);
  console.log(
    `[p3-3-4-http] ${checks.length - failed.length}/${checks.length} checks passed`,
  );
  if (failed.length > 0) process.exitCode = 1;
}

main().catch(async (error) => {
  console.error("[p3-3-4-http] fatal error");
  console.error(error);
  removeDb();
  process.exitCode = 1;
});
