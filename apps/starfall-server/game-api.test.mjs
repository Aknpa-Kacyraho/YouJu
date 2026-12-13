import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { createNewSave } from "./game-core.mjs";
import { GameStore } from "./game-store.mjs";
import { handleGameApi } from "./game-api.mjs";
import { hashSyncKey, validateSave } from "./cloud-save.mjs";

const dir = join(tmpdir(), `starfall-api-${randomUUID()}`);
const store = new GameStore({ file: join(dir, "test.db") });
const session = {
  userId: "user-api-1",
  playerId: "player-api-1",
  displayName: "接口测试",
};

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        const error = new Error("body too large");
        error.code = "BODY_TOO_LARGE";
        reject(error);
        return;
      }
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

const cloudSaves = {
  get: () => null,
  remove: () => ({ ok: true, deleted: false }),
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname.startsWith("/api/game/")) {
    await handleGameApi(req, res, url, {
      store,
      session,
      json,
      readBody,
      cloudSaves,
      cloudSecret: "test-cloud-secret-0123456789abcdef",
      deriveCloudKey: () => "derived-key",
      hashSyncKey,
      validateSave,
    });
    return;
  }
  json(res, 404, { ok: false, error: { code: "NOT_FOUND", message: "not found" } });
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await response.json();
  return { status: response.status, body };
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

try {
  const empty = await request("/api/game/v1/state");
  assert(empty.status === 404, "state before import should be 404");

  const oldClient = await request("/api/game/v1/state", {
    headers: { "X-Starfall-Client": "web/0.9.0" },
  });
  assert(oldClient.status === 426, "old client should get 426");
  assert(
    oldClient.body.error.code === "CLIENT_UPGRADE_REQUIRED",
    "old client error code",
  );

  const missingHeader = await request("/api/game/v1/state");
  assert(missingHeader.status === 404, "missing client header should not 426");

  const v3 = createNewSave(1_800_000_000_000);
  const { lastSettledAt, rulesVersion: _rulesVersion, ...v2Fields } = v3;
  const localSave = {
    ...v2Fields,
    version: 2,
    lastTickAt: lastSettledAt,
    explorePoints: 123,
    exploreWeek: { week: "2027-01-11", score: 123 },
    weeklyGoal: { week: "2027-01-11", claimed: ["spark"] },
  };
  const imported = await request("/api/game/v1/import", {
    method: "POST",
    body: JSON.stringify({ localSave }),
  });
  assert(imported.status === 200, `import status ${imported.status}`);
  assert(imported.body.data.state.version === 3, "v2 migrated to v3");
  assert(
    imported.body.data.state.lastSettledAt === lastSettledAt,
    "lastSettledAt preserved",
  );
  assert(imported.body.data.state.explorePoints === 0, "explore points reset");
  assert(imported.body.data.state.exploreWeek === null, "explore week reset");
  assert(imported.body.data.state.weeklyGoal === null, "weekly goal reset");
  assert(imported.body.data.cleanupRequired === true, "cleanup required");

  const state = await request("/api/game/v1/state");
  assert(state.status === 200, "state after import");
  assert(state.body.data.revision === 1, "initial revision");

  const operationId = randomUUID();
  const click = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId,
      type: "click.batch",
      payload: { count: 1 },
    }),
  });
  assert(click.status === 200, `click status ${click.status}`);
  assert(click.body.data.revision === 2, "click bumps revision");

  const replay = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId,
      type: "click.batch",
      payload: { count: 1 },
    }),
  });
  assert(replay.status === 200 && replay.body.data.replay === true, "replay");

  const pull = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId: randomUUID(),
      type: "gacha.pull",
      payload: { bannerId: "standard", count: 10 },
      expectedRevision: 2,
    }),
  });
  assert(pull.status === 200, `pull status ${pull.status}`);
  assert(pull.body.data.state.contracts === 0, "ten pull costs 100");
  assert(pull.body.data.result.results.length === 10, "ten results");

  const stale = await request("/api/game/v1/action", {
    method: "POST",
    body: JSON.stringify({
      operationId: randomUUID(),
      type: "click.batch",
      payload: { count: 1 },
      expectedRevision: 1,
    }),
  });
  assert(stale.status === 409, "stale revision conflict");

  const board = await request("/api/game/v1/leaderboard");
  assert(board.status === 200, "leaderboard status");
  assert(board.body.data.week, "leaderboard week");

  const ack = await request("/api/game/v1/import/cleanup-ack", {
    method: "POST",
    body: "{}",
  });
  assert(ack.status === 200 && ack.body.data.migrationStatus === "COMPLETED", "cleanup ack");

  console.log("game-api tests passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
