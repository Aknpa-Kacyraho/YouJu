import { createServer } from "node:http";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { weekKey } from "./game-core.mjs";
import { GameStore } from "./game-store.mjs";
import { handleGameApi } from "./game-api.mjs";
import { hashSyncKey, validateSave } from "./cloud-save.mjs";

const dir = join(tmpdir(), `starfall-leaderboard-${randomUUID()}`);
const store = new GameStore({ file: join(dir, "test.db") });
const week = weekKey(store.now());
const previous = new Date(`${week}T00:00:00.000Z`);
previous.setUTCDate(previous.getUTCDate() - 7);
const historicalWeek = previous.toISOString().slice(0, 10);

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

function addPlayer(userId, displayName, score, scoreWeek = week) {
  const player = store.ensurePlayer({
    userId,
    playerId: `player-${userId}`,
    displayName,
  });
  sessions[userId] = {
    userId,
    playerId: player.playerId,
    displayName,
  };
  if (score > 0) {
    store.addLeaderboardScore({
      playerId: player.playerId,
      displayName,
      week: scoreWeek,
      score,
    });
  }
  return player;
}

addPlayer("a", "玩家 A", 900);
addPlayer("b", "玩家 B", 700);
addPlayer("c", "玩家 C", 700);
addPlayer("d", "玩家 D", 0);
addPlayer("e", "历史玩家", 100, historicalWeek);
for (let index = 0; index < 55; index += 1) {
  addPlayer(`rank-${index}`, `排名玩家 ${index}`, 10);
}
addPlayer("z", "末位玩家", 1);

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
    getClientIp: (request) =>
      request.headers["x-test-ip"] ?? "127.0.0.1",
  });
});

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function request(path, { sessionKey, ip, ...options } = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(sessionKey ? { "x-test-session": sessionKey } : {}),
    ...(ip ? { "x-test-ip": ip } : {}),
    ...(options.headers ?? {}),
  };
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    ...options,
    headers,
  });
  const body = await response.json();
  return {
    status: response.status,
    body,
    retryAfter: response.headers.get("retry-after"),
  };
}

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;

try {
  const anonymous = await request(`/api/game/v1/leaderboard?week=${week}`);
  assert(anonymous.status === 200, "anonymous leaderboard 200");
  assert(anonymous.body.data.me === null, "anonymous me null");
  assert(anonymous.body.data.season === "S1", "season");
  assert(anonymous.body.data.target === 1200, "target");
  assert(anonymous.body.data.weekly[0].name === "玩家 A", "top name");
  assert(anonymous.body.data.weekly[0].rank === 1, "rank 1");
  assert(anonymous.body.data.weekly[1].rank === 2, "tie rank 2");
  assert(anonymous.body.data.weekly[2].rank === 2, "tie rank 2 second");
  assert(
    anonymous.body.data.weekly.find((entry) => entry.name === "玩家 A")
      ?.rank === 1,
    "top rank stable",
  );

  const playerA = await request(`/api/game/v1/leaderboard?week=${week}`, {
    sessionKey: "a",
  });
  assert(playerA.status === 200, "logged leaderboard 200");
  assert(playerA.body.data.me.name === "玩家 A", "me name");
  assert(playerA.body.data.me.weeklyRank === 1, "me weekly rank");
  assert(playerA.body.data.me.overallRank === 1, "me overall rank");
  assert(playerA.body.data.me.weekScore === 900, "me week score");

  const playerD = await request(`/api/game/v1/leaderboard`, {
    sessionKey: "d",
  });
  assert(playerD.body.data.me.weekScore === 0, "no score week score");
  assert(playerD.body.data.me.weeklyRank === null, "no score weekly rank");
  assert(playerD.body.data.me.overallRank === null, "no score overall rank");

  const lastPlace = await request(`/api/game/v1/leaderboard`, {
    sessionKey: "z",
  });
  assert(
    lastPlace.body.data.me.weeklyRank > 50,
    "rank outside top 50 is exact",
  );

  const historical = await request(
    `/api/game/v1/leaderboard?week=${historicalWeek}`,
  );
  assert(historical.status === 200, "historical week 200");
  assert(
    historical.body.data.weekly.some((entry) => entry.name === "历史玩家"),
    "historical player visible",
  );

  const historicalMe = await request(
    `/api/game/v1/leaderboard?week=${historicalWeek}`,
    { sessionKey: "a" },
  );
  assert(
    historicalMe.body.data.me.weekScore === 900,
    "me stays on current week for historical queries",
  );

  const future = await request("/api/game/v1/leaderboard?week=2099-01-05");
  assert(future.status === 200, "future week 200");
  assert(future.body.data.weekly.length === 0, "future week empty");

  const invalid = await request("/api/game/v1/leaderboard?week=not-a-week");
  assert(invalid.status === 400, "invalid week 400");
  assert(invalid.body.error.code === "INVALID_WEEK", "invalid week code");

  const limitedIp = "203.0.113.77";
  let saw429 = false;
  for (let index = 0; index < 65; index += 1) {
    const result = await request("/api/game/v1/leaderboard", {
      ip: limitedIp,
    });
    if (result.status === 429) {
      saw429 = true;
      assert(result.retryAfter === "300", "retry-after header");
      break;
    }
  }
  assert(saw429, "anonymous rate limit triggers 429");

  console.log("leaderboard API tests passed");
} finally {
  await new Promise((resolve) => server.close(resolve));
  store.close();
  rmSync(dir, { recursive: true, force: true });
}
