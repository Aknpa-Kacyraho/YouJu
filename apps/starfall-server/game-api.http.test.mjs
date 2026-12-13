import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { AuthStore } from "./auth.mjs";
import { createNewSave } from "./game-core.mjs";

const dir = join(tmpdir(), `starfall-http-${randomUUID()}`);
mkdirSync(dir, { recursive: true });
const authSecret = "test-auth-secret-0123456789abcdef0123456789abcdef";
const cloudSecret = "test-cloud-secret-0123456789abcdef0123456789abcdef";
const auth = new AuthStore({ dataDir: dir, secret: authSecret });
auth.upsertAccount({ userId: "user-http-1", displayName: "HTTP 测试" });
const session = auth.createSession("user-http-1");

const port = await new Promise((resolve) => {
  const probe = createServer();
  probe.listen(0, "127.0.0.1", () => {
    const value = probe.address().port;
    probe.close(() => resolve(value));
  });
});

const child = spawn(process.execPath, ["server.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    STARFALL_DATA_DIR: dir,
    STARFALL_AUTH_SECRET: authSecret,
    STARFALL_CLOUD_SECRET: cloudSecret,
  },
  stdio: ["ignore", "pipe", "pipe"],
});

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("server start timeout")), 10_000);
  child.stdout.on("data", (chunk) => {
    const text = String(chunk);
    if (text.includes("listening")) {
      clearTimeout(timer);
      resolve();
    }
  });
  child.on("exit", (code) => {
    clearTimeout(timer);
    reject(new Error(`server exited ${code}`));
  });
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Cookie: `sg_session=${session.token}`,
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function requestAnonymous(path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

try {
  const health = await requestAnonymous("/api/health");
  assert(health.status === 200, `health ${health.status}`);
  assert(
    health.body.auth && health.body.auth.degraded === false,
    "health exposes healthy auth store",
  );

  const empty = await request("/api/game/v1/state");
  assert(empty.status === 404, `state before import ${empty.status}`);

  const localSave = {
    ...createNewSave(1_800_000_000_000),
    gold: 100_000,
    explorePoints: 99,
  };
  const imported = await request("/api/game/v1/import", {
    method: "POST",
    body: JSON.stringify({ localSave }),
  });
  assert(imported.status === 200, `import ${imported.status}`);
  assert(imported.body.data.state.explorePoints === 0, "points reset");

  const state = await request("/api/game/v1/state");
  assert(state.status === 200, "state after import");

  const action = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId: randomUUID(),
      type: "click.batch",
      payload: { count: 1 },
    }),
  });
  assert(action.status === 200, `action ${action.status}`);
  assert(action.body.data.revision === 2, "revision bump");

  const enterBody = JSON.stringify({ operationId: randomUUID() });
  const entered = await request("/api/game/v1/session.enter", {
    method: "POST",
    body: enterBody,
  });
  assert(entered.status === 200 && entered.body.data.state, "session enter");
  const enterReplay = await request("/api/game/v1/session.enter", {
    method: "POST",
    body: enterBody,
  });
  assert(enterReplay.body.data.replay === true, "session enter replay");
  assert(
    enterReplay.body.data.state &&
      enterReplay.body.data.revision === entered.body.data.revision,
    "session enter replay returns state without new revision",
  );

  const board = await request("/api/game/v1/leaderboard");
  assert(board.status === 200, "leaderboard");
  assert(board.body.data.target === 1200, "S1 target");
  assert(board.body.data.season === "S1", "S1 season");
  assert(board.body.data.me?.name, "logged-in leaderboard me");

  const anonymousBoard = await requestAnonymous("/api/game/v1/leaderboard");
  assert(anonymousBoard.status === 200, "anonymous leaderboard");
  assert(anonymousBoard.body.data.me === null, "anonymous me is null");
  assert(anonymousBoard.body.data.target === 1200, "anonymous target");

  const anonymousState = await requestAnonymous("/api/game/v1/state");
  assert(anonymousState.status === 401, "anonymous state stays protected");

  const retiredGet = await requestAnonymous("/api/leaderboard");
  assert(retiredGet.status === 410, "legacy leaderboard GET retired");
  const retiredPost = await requestAnonymous("/api/leaderboard/submit", {
    method: "POST",
    body: "{}",
  });
  assert(retiredPost.status === 410, "legacy leaderboard POST retired");

  const build = await request("/api/game/v1/build");
  assert(build.status === 200, "build state");
  assert(build.body.data.project.id === "star-bridge", "build project");
  assert(build.body.data.me && build.body.data.me.points === 0, "build me");

  const buildOperation = randomUUID();
  const contribution = await request("/api/game/v1/build/contribute", {
    method: "POST",
    body: JSON.stringify({ operationId: buildOperation, points: 1 }),
  });
  assert(contribution.status === 200, `build contribute ${contribution.status}`);
  assert(
    contribution.body.data.result.acceptedPoints === 1,
    "build accepted point",
  );
  assert(
    contribution.body.data.state.gold < 100_000,
    "build deducts gold",
  );

  const contributionReplay = await request("/api/game/v1/build/contribute", {
    method: "POST",
    body: JSON.stringify({ operationId: buildOperation, points: 1 }),
  });
  assert(contributionReplay.status === 200, "build replay status");
  assert(contributionReplay.body.data.replay === true, "build replay flag");

  const claim = await request("/api/game/v1/build/claim", {
    method: "POST",
    body: JSON.stringify({ operationId: randomUUID(), tierId: "first" }),
  });
  assert(claim.status === 200, `build claim ${claim.status}`);

  const paidStart = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId: randomUUID(),
      type: "paidExpedition.start",
      payload: {},
    }),
  });
  assert(paidStart.status === 200, `paid expedition start ${paidStart.status}`);
  assert(
    paidStart.body.data.state.paidExpedition.active,
    "paid expedition active",
  );

  const paidEarlyClaim = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId: randomUUID(),
      type: "paidExpedition.claim",
      payload: {},
    }),
  });
  assert(paidEarlyClaim.status === 422, "paid expedition early claim rejected");

  const guestBuild = await fetch(`http://127.0.0.1:${port}/api/game/v1/build`);
  const guestBuildBody = await guestBuild.json();
  assert(guestBuild.status === 200, "guest build state");
  assert(guestBuildBody.data.me === null, "guest has no personal build state");

  const ack = await request("/api/game/v1/import/cleanup-ack", {
    method: "POST",
    body: "{}",
  });
  assert(ack.status === 200, "cleanup ack");

  console.log("game-api http tests passed");
} finally {
  await new Promise((resolve) => {
    const done = () => resolve();
    child.once("exit", done);
    child.kill();
    setTimeout(done, 2000);
  });
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // Windows 上子进程可能还持有 DB 文件；临时目录留给系统清理。
  }
}
