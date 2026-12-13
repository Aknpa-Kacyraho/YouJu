import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { createNewSave, startExpedition, weekKey } from "./game-core.mjs";
import { GameStore } from "./game-store.mjs";
import { handleGameApi } from "./game-api.mjs";
import { hashSyncKey, validateSave } from "./cloud-save.mjs";

const dir = join(tmpdir(), `starfall-rollback-${randomUUID()}`);
const store = new GameStore({ file: join(dir, "test.db") });

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req, limit = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("body too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const player = store.ensurePlayer({
  userId: "rollback",
  playerId: "player-rollback",
  displayName: "回滚测试",
});
const session = {
  userId: "rollback",
  playerId: player.playerId,
  displayName: player.displayName,
};

const save = createNewSave(store.now());
save.characters.aru = { owned: true, stars: 0, shards: 0 };
save.characters.ember = { owned: true, stars: 0, shards: 0 };
const started = startExpedition(
  save,
  "forest",
  "lysia",
  ["aru", "ember"],
  store.now(),
);
if (!started.ok) throw new Error("failed to seed expedition");
started.save.expedition.active.endsAt = store.now() - 1;
store.db
  .prepare("UPDATE players SET save_json=? WHERE user_id=?")
  .run(JSON.stringify(started.save), "rollback");

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  await handleGameApi(req, res, url, {
    store,
    session,
    json,
    readBody,
    cloudSaves: { get: () => null, remove: () => ({ ok: true }) },
    cloudSecret: "test-cloud-secret-0123456789abcdef",
    deriveCloudKey: () => "derived-key",
    hashSyncKey,
    validateSave,
    getClientIp: () => "127.0.0.1",
  });
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function claim() {
  const response = await fetch(
    `http://127.0.0.1:${port}/api/game/v1/action`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId: randomUUID(),
        type: "expedition.claim",
      }),
    },
  );
  return { status: response.status, body: await response.json() };
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

try {
  const before = store.getPlayer("rollback");
  store.db.exec(`
    CREATE TRIGGER fail_leaderboard
    BEFORE INSERT ON leaderboard_scores
    BEGIN
      SELECT RAISE(ABORT, 'leaderboard unavailable');
    END;
  `);

  const failed = await claim();
  assert(failed.status >= 500, `claim fails closed: ${failed.status}`);
  const after = store.getPlayer("rollback");
  assert(after.revision === before.revision, "revision rolled back");
  assert(
    after.state.explorePoints === before.state.explorePoints,
    "explore points rolled back",
  );
  assert(after.state.gold === before.state.gold, "gold rolled back");
  assert(
    after.state.expedition.active?.endsAt ===
      before.state.expedition.active?.endsAt,
    "expedition still claimable",
  );
  assert(store.getWeeklyProgress(weekKey(store.now())) === 0, "progress rolled back");

  store.db.exec("DROP TRIGGER fail_leaderboard;");
  const retry = await claim();
  assert(retry.status === 200, `retry succeeds: ${retry.status}`);
  const final = store.getPlayer("rollback");
  assert(
    final.state.explorePoints > (before.state.explorePoints ?? 0),
    "retry awards points",
  );

  console.log("claim rollback tests passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
