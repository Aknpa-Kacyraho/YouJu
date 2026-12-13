import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import {
  createNewSave,
  startExpedition,
  weekKey,
} from "./game-core.mjs";
import { GameStore } from "./game-store.mjs";
import { handleGameApi } from "./game-api.mjs";
import { hashSyncKey, validateSave } from "./cloud-save.mjs";

const dir = join(tmpdir(), `starfall-claim-${randomUUID()}`);
const store = new GameStore({ file: join(dir, "test.db") });
const week = weekKey(store.now());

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

const cloudSaves = { get: () => null, remove: () => ({ ok: true }) };
const sessions = {};

function seedPlayer(userId, save) {
  const player = store.ensurePlayer({
    userId,
    playerId: `player-${userId}`,
    displayName: `玩家 ${userId}`,
  });
  store.db
    .prepare("UPDATE players SET save_json=? WHERE user_id=?")
    .run(JSON.stringify(save), userId);
  sessions[userId] = {
    userId,
    playerId: player.playerId,
    displayName: player.displayName,
  };
  return player;
}

const expeditionSave = createNewSave(store.now());
expeditionSave.characters.aru = { owned: true, stars: 0, shards: 0 };
expeditionSave.characters.ember = { owned: true, stars: 0, shards: 0 };
const started = startExpedition(
  expeditionSave,
  "forest",
  "lysia",
  ["aru", "ember"],
  store.now(),
);
if (!started.ok) throw new Error("failed to seed expedition");
started.save.expedition.active.endsAt = store.now() - 1;
seedPlayer("exp", started.save);

const weeklySave = {
  ...createNewSave(store.now()),
  exploreWeek: { week, score: 1 },
  weeklyGoal: null,
};
seedPlayer("weekly", weeklySave);
store.addLeaderboardScore({
  playerId: sessions.weekly.playerId,
  displayName: sessions.weekly.displayName,
  week,
  score: 1,
});

store.db
  .prepare("UPDATE leaderboard_weeks SET progress = ? WHERE week = ?")
  .run(300, week);

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  const key = req.headers["x-test-session"];
  await handleGameApi(req, res, url, {
    store,
    session: key ? sessions[key] ?? null : null,
    json,
    readBody,
    cloudSaves,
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

async function request(path, { sessionKey, ...options } = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(sessionKey ? { "x-test-session": sessionKey } : {}),
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function action(sessionKey, operationId, type, payload = {}) {
  return await request("/api/game/v1/action", {
    sessionKey,
    method: "POST",
    body: JSON.stringify({ operationId, type, payload }),
  });
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

try {
  const claimA = action("exp", randomUUID(), "expedition.claim");
  const claimB = action("exp", randomUUID(), "expedition.claim");
  const [resultA, resultB] = await Promise.all([claimA, claimB]);
  const statuses = [resultA.status, resultB.status].sort();
  assert(statuses[0] === 200 && statuses[1] === 422, "expedition claim once");
  const success = resultA.status === 200 ? resultA : resultB;
  const points = success.body.data.result?.reward?.explorePoints;
  assert(Number.isInteger(points) && points > 0, "explore points awarded");

  const scoreRow = store.db
    .prepare(
      "SELECT week_score, total FROM leaderboard_scores WHERE player_id=?",
    )
    .get(sessions.exp.playerId);
  assert(scoreRow.week_score === points, "leaderboard score once");
  assert(scoreRow.total === points, "leaderboard total once");
  const progress = store.getWeeklyProgress(week);
  assert(progress === 300 + points, "weekly progress once");

  const weeklyA = action("weekly", randomUUID(), "weekly.claim", {
    tierId: "spark",
    kind: "weekly",
    week: "1999-01-01",
    progress: 999_999,
  });
  const weeklyB = action("weekly", randomUUID(), "weekly.claim", {
    tierId: "spark",
    kind: "weekly",
  });
  const [weeklyResultA, weeklyResultB] = await Promise.all([weeklyA, weeklyB]);
  const weeklyStatuses = [weeklyResultA.status, weeklyResultB.status].sort();
  assert(
    weeklyStatuses[0] === 200 && weeklyStatuses[1] === 422,
    "weekly claim once",
  );

  const weeklyState = store.getPlayer("weekly");
  assert(
    weeklyState.state.weeklyGoal?.claimed?.filter((id) => id === "spark")
      .length === 1,
    "weekly claimed once",
  );
  assert(
    weeklyState.state.gold === weeklySave.gold + 200,
    "weekly reward once",
  );

  console.log("claim concurrency tests passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
