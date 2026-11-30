import Database from "better-sqlite3";

const BASE_URL = process.env.P2B_BASE_URL ?? "http://localhost:3100";
const DB_PATH = process.env.P2B_DB_PATH ?? "data/acceptance-p2b.db";
const ADMIN_EMAIL = process.env.P2B_ADMIN_EMAIL ?? "p2b-admin@example.test";
const ADMIN_PASSWORD = process.env.P2B_ADMIN_PASSWORD;
const results = [];

function assert(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function applySetCookies(jar, setCookies) {
  for (const raw of setCookies) {
    const [pair, ...attributes] = raw.split(";").map((part) => part.trim());
    const separator = pair.indexOf("=");
    if (separator < 0) continue;
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    const maxAge = attributes.find((attribute) =>
      attribute.toLowerCase().startsWith("max-age="),
    );
    if (!value || (maxAge && Number(maxAge.split("=")[1]) <= 0)) jar.delete(name);
    else jar.set(name, value);
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function request(path, options = {}) {
  const { method = "GET", body, jar } = options;
  const headers = { Origin: BASE_URL };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (jar && jar.size > 0) headers.Cookie = cookieHeader(jar);
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (jar) applySetCookies(jar, setCookies);
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, setCookies, text, json };
}

function queryOne(sql, ...params) {
  const database = new Database(DB_PATH, { readonly: true, timeout: 5000 });
  try {
    return database.prepare(sql).get(...params);
  } finally {
    database.close();
  }
}

async function guest(name) {
  const jar = new Map();
  const response = await request("/api/auth/guest", {
    method: "POST",
    body: { name },
    jar,
  });
  assert(`guest ${name}`, response.status === 200, `status=${response.status}`);
  return { jar, response };
}

async function login(email, password) {
  const jar = new Map();
  const response = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email, password },
    jar,
  });
  assert("admin login", response.status === 200, `status=${response.status}`);
  return { jar, response };
}

async function me(jar) {
  const response = await request("/api/auth/me", { jar });
  return response.json?.data?.user;
}

async function createRoom(jar, maxPlayers = 4) {
  const response = await request("/api/rooms", {
    method: "POST",
    body: { name: "P2-B 暗牌竞速验收房", maxPlayers },
    jar,
  });
  assert("create room", response.status === 200, `status=${response.status}`);
  return response.json?.data?.room;
}

async function joinRoom(jar, code) {
  return request(`/api/rooms/${code}/join`, { method: "POST", jar });
}

async function startGame(jar, code, gameType = "demo-quick") {
  return request(`/api/rooms/${code}/start`, {
    method: "POST",
    body: { gameType },
    jar,
  });
}

async function gameView(jar, gameId) {
  return request(`/api/games/${gameId}`, { jar });
}

async function play(jar, gameId, actionId, card) {
  return request(`/api/games/${gameId}/actions`, {
    method: "POST",
    body: { actionId, type: "play", payload: { card } },
    jar,
  });
}

function openGameStream(jar, gameId) {
  return fetch(`${BASE_URL}/api/games/${gameId}/stream`, {
    headers: {
      Accept: "text/event-stream",
      Origin: BASE_URL,
      ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
    },
  });
}

async function readUntil(reader, needle, timeoutMs = 5000) {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const timeout = new Promise((_, reject) =>
      setTimeout(
        () => reject(new Error(`timeout waiting for ${needle}`)),
        Math.max(1, deadline - Date.now()),
      ),
    );
    const result = await Promise.race([reader.read(), timeout]);
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
    if (buffer.includes(needle)) return buffer;
  }
  throw new Error(`stream ended before ${needle}: ${buffer.slice(0, 400)}`);
}

function parseStateRow(gameId) {
  const row = queryOne('select "state" from "Game" where id = ?', gameId);
  return row ? JSON.parse(row.state) : null;
}

async function main() {
  if (!ADMIN_PASSWORD) throw new Error("P2B_ADMIN_PASSWORD is required");

  const health = await fetch(`${BASE_URL}/api/health`);
  assert("health", health.status === 200, `status=${health.status}`);

  const admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const adminMe = await me(admin.jar);
  assert("admin has user", Boolean(adminMe?.id), adminMe?.id ?? "missing");

  const host = await guest("暗牌房主");
  const second = await guest("暗牌二号");
  const third = await guest("暗牌三号");
  const hostMe = await me(host.jar);
  assert("room host has user", Boolean(hostMe?.id));

  const gamesResponse = await request("/api/games", { jar: host.jar });
  const games = gamesResponse.json?.data?.games ?? [];
  const demo = games.find((game) => game.id === "demo-quick");
  assert("game list includes demo-quick", Boolean(demo));
  assert(
    "demo-quick supports 4-6 players",
    demo?.players?.min === 4 && demo?.players?.max === 6,
  );

  const room = await createRoom(host.jar, 4);
  const joinSecond = await joinRoom(second.jar, room.code);
  const joinThird = await joinRoom(third.jar, room.code);
  const joinAdmin = await joinRoom(admin.jar, room.code);
  assert(
    "three players join room",
    joinSecond.status === 200 &&
      joinThird.status === 200 &&
      joinAdmin.status === 200,
  );

  const nonHostStart = await startGame(second.jar, room.code);
  assert("non-host start rejected", nonHostStart.status === 403, `status=${nonHostStart.status}`);
  const start = await startGame(host.jar, room.code);
  assert("host starts demo-quick", start.status === 200, `status=${start.status}`);
  const gameId = start.json?.data?.gameId;
  assert("start returns game id", Boolean(gameId), gameId ?? "missing");
  assert("start reports created", start.json?.data?.started === true);

  const duplicateStart = await startGame(host.jar, room.code);
  assert(
    "duplicate start idempotent",
    duplicateStart.status === 200 &&
      duplicateStart.json?.data?.started === false &&
      duplicateStart.json?.data?.gameId === gameId,
  );

  const roomAfterStart = await request(`/api/rooms/${room.code}`, { jar: host.jar });
  assert(
    "room enters IN_GAME",
    roomAfterStart.json?.data?.room.status === "IN_GAME",
  );

  const gameRow = queryOne('select * from "Game" where id = ?', gameId);
  const state = parseStateRow(gameId);
  assert("game persisted ACTIVE", gameRow?.status === "ACTIVE", gameRow?.status);
  assert(
    "demo state has 4 private hands",
    Boolean(state?.hands) &&
      Object.keys(state.hands).length === 4 &&
      Object.values(state.hands).every((hand) => hand.length === 3),
  );

  const players = [
    { name: "房主", jar: host.jar },
    { name: "二号", jar: second.jar },
    { name: "三号", jar: third.jar },
    { name: "管理员", jar: admin.jar },
  ];
  const views = [];
  for (const player of players) {
    const response = await gameView(player.jar, gameId);
    assert(`${player.name} game view`, response.status === 200, `status=${response.status}`);
    const game = response.json?.data?.game;
    assert(`${player.name} game name`, game?.gameName === "暗牌竞速");
    assert(`${player.name} has 3 private cards`, game?.view?.yourHand?.length === 3);
    assert(
      `${player.name} projection has no full state`,
      !("state" in game) && !("hands" in game.view) && !("pending" in game.view),
    );
    views.push(game);
  }

  const hostHand = new Set(views[0]?.view?.yourHand ?? []);
  const secondHand = new Set(views[1]?.view?.yourHand ?? []);
  assert(
    "players receive different private hands",
    [...hostHand].every((card) => !secondHand.has(card)),
  );

  const stream = await openGameStream(host.jar, gameId);
  assert("host game SSE opens", stream.status === 200, `status=${stream.status}`);
  const reader = stream.body?.getReader();
  if (reader) {
    const ready = await readUntil(reader, "event: ready");
    assert("game SSE ready", ready.includes("event: ready"));
  } else {
    assert("game SSE reader", false);
  }

  const wrongTurn = await play(second.jar, gameId, "accept-wrong-turn", views[1].view.yourHand[0]);
  assert("wrong turn rejected", wrongTurn.status === 422, `status=${wrongTurn.status}`);

  const illegalCard = await play(host.jar, gameId, "accept-illegal-card", 999);
  assert("illegal card rejected", illegalCard.status === 422, `status=${illegalCard.status}`);

  const hostCard = views[0].view.yourHand[0];
  const firstPlay = await play(host.jar, gameId, "accept-host-1", hostCard);
  assert("host first play accepted", firstPlay.status === 200, `status=${firstPlay.status}`);
  assert("first play revision 1", firstPlay.json?.data?.revision === 1);

  if (reader) {
    const update = await readUntil(reader, "event: game.updated");
    assert("game SSE revision signal", update.includes("event: game.updated"));
    await reader.cancel();
  }

  const hostAfter = await gameView(host.jar, gameId);
  const secondAfter = await gameView(second.jar, gameId);
  const hostAfterView = hostAfter.json?.data?.game?.view;
  const secondAfterView = secondAfter.json?.data?.game?.view;
  assert(
    "own pending card only visible to self",
    hostAfterView?.yourPendingCard === hostCard &&
      secondAfterView?.yourPendingCard === null,
  );
  assert(
    "public played seat visible",
    JSON.stringify(secondAfterView?.playedSeats) === "[0]",
  );
  assert(
    "other player cannot see pending card key",
    !JSON.stringify(secondAfterView).includes('"card":'),
  );

  const duplicate = await play(host.jar, gameId, "accept-host-1", hostCard);
  assert(
    "action idempotent",
    duplicate.status === 200 &&
      duplicate.json?.data?.idempotent === true &&
      duplicate.json?.data?.revision === 1,
  );

  const reused = await play(second.jar, gameId, "accept-host-1", secondAfterView?.yourHand?.[0] ?? 1);
  assert("actionId reuse rejected", reused.status === 409, `status=${reused.status}`);

  const secondView = await gameView(second.jar, gameId);
  const secondCards = secondView.json?.data?.game?.view?.yourHand ?? [];
  const concurrent = await Promise.all([
    play(second.jar, gameId, "accept-concurrent-a", secondCards[0]),
    play(second.jar, gameId, "accept-concurrent-b", secondCards[1]),
  ]);
  const concurrentSuccesses = concurrent.filter((response) => response.status === 200);
  assert("one concurrent action wins", concurrentSuccesses.length === 1, concurrent.map((response) => response.status).join(","));
  const afterConcurrent = queryOne('select "revision" from "Game" where id = ?', gameId);
  assert("revision after concurrency", afterConcurrent?.revision === 2, String(afterConcurrent?.revision));

  const chatDuringGame = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "对局中房间聊天仍可用" },
    jar: third.jar,
  });
  assert("room chat allowed during game", chatDuringGame.status === 200, `status=${chatDuringGame.status}`);

  let successfulActions = 2;
  for (let turn = 0; turn < 12; turn += 1) {
    const hostViewResponse = await gameView(host.jar, gameId);
    const hostView = hostViewResponse.json?.data?.game;
    if (hostView?.finished) {
      break;
    }
    const turnSeat = hostView?.view?.turnSeat;
    if (typeof turnSeat !== "number" || !players[turnSeat]) {
      assert("valid turn seat", false, String(turnSeat));
      break;
    }
    const actorViewResponse = await gameView(players[turnSeat].jar, gameId);
    const actorView = actorViewResponse.json?.data?.game?.view;
    const card = actorView?.yourHand?.[0];
    if (typeof card !== "number") {
      assert("actor has a card", false, String(card));
      break;
    }
    const response = await play(
      players[turnSeat].jar,
      gameId,
      `accept-turn-${successfulActions}`,
      card,
    );
    assert(
      `turn ${successfulActions + 1} accepted`,
      response.status === 200,
      `status=${response.status}`,
    );
    if (response.status !== 200) break;
    successfulActions += 1;
  }

  const finishedView = await gameView(host.jar, gameId);
  const game = finishedView.json?.data?.game;
  assert("all 12 plays completed", successfulActions === 12, String(successfulActions));
  assert("game finished", game?.finished === true && game?.status === "FINISHED");
  assert(
    "outcome contains winners",
    Array.isArray(game?.outcome?.winnerSeats) && game.outcome.winnerSeats.length >= 1,
  );
  assert(
    "three rounds revealed",
    game?.view?.revealed?.length === 3,
  );

  const refreshedView = await gameView(host.jar, gameId);
  assert(
    "refresh restores same revision",
    refreshedView.json?.data?.game?.revision === game?.revision &&
      refreshedView.json?.data?.game?.finished === true,
  );

  const finishedRoom = await request(`/api/rooms/${room.code}`, { jar: host.jar });
  assert(
    "room finished",
    finishedRoom.json?.data?.room.status === "FINISHED",
  );

  const afterFinish = await play(host.jar, gameId, "accept-after-finish", 1);
  assert("finished game rejects action", afterFinish.status === 409, `status=${afterFinish.status}`);
  const chatAfterFinish = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "结束后消息" },
    jar: third.jar,
  });
  assert("finished room chat rejected", chatAfterFinish.status === 409, `status=${chatAfterFinish.status}`);

  const nonHostClose = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: second.jar,
  });
  assert("non-host close rejected", nonHostClose.status === 403, `status=${nonHostClose.status}`);
  const close = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: host.jar,
  });
  assert("host closes finished room", close.status === 200, `status=${close.status}`);
  assert("room closed", close.json?.data?.room?.status === "CLOSED");
  const readAfterClose = await gameView(host.jar, gameId);
  assert("finished game view remains readable", readAfterClose.status === 200);

  const failed = results.filter((result) => !result.ok);
  console.log(`\n[p2b-acceptance] ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("\n[p2b-acceptance] fatal error");
  console.error(error);
  process.exitCode = 1;
});
