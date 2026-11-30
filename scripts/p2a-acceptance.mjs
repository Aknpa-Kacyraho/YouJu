import Database from "better-sqlite3";

const BASE_URL = process.env.P2A_BASE_URL ?? "http://localhost:3100";
const DB_PATH = process.env.P2A_DB_PATH ?? "data/acceptance-p2a.db";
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
  return jar;
}

async function createRoom(jar, name, maxPlayers = 2) {
  const response = await request("/api/rooms", {
    method: "POST",
    body: { name, maxPlayers },
    jar,
  });
  assert(`create room ${name}`, response.status === 200, `status=${response.status}`);
  return response.json?.data?.room;
}

async function joinRoom(jar, code) {
  return request(`/api/rooms/${code}/join`, { method: "POST", jar });
}

async function startGame(jar, code, body = {
  gameType: "engine-fixture",
  config: { roundsPerPlayer: 1 },
}) {
  return request(`/api/rooms/${code}/start`, {
    method: "POST",
    body,
    jar,
  });
}

async function gameAction(jar, gameId, body) {
  return request(`/api/games/${gameId}/actions`, {
    method: "POST",
    body,
    jar,
  });
}

function openRoomStream(jar, code) {
  return fetch(`${BASE_URL}/api/rooms/${code}/stream`, {
    headers: {
      Accept: "text/event-stream",
      Origin: BASE_URL,
      ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
    },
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

async function main() {
  const health = await fetch(`${BASE_URL}/api/health`);
  assert("health", health.status === 200, `status=${health.status}`);

  const hostJar = await guest("P2A房主");
  const memberJar = await guest("P2A成员");
  const outsiderJar = await guest("P2A路人");

  const room = await createRoom(hostJar, "P2-A HTTP 验收房", 2);
  assert("room status starts LOBBY", room?.status === "LOBBY", room?.status);
  const join = await joinRoom(memberJar, room.code);
  assert("member joins", join.status === 200 && join.json?.data?.joined === true);
  const duplicateJoin = await joinRoom(memberJar, room.code);
  assert(
    "duplicate join is idempotent",
    duplicateJoin.status === 200 && duplicateJoin.json?.data?.joined === false,
  );

  const memberRoomBefore = await request(`/api/rooms/${room.code}`, { jar: memberJar });
  assert(
    "room starts with two members",
    memberRoomBefore.json?.data?.room.members.length === 2,
  );

  const nonHostStart = await startGame(memberJar, room.code);
  assert("non-host start rejected", nonHostStart.status === 403, `status=${nonHostStart.status}`);
  const unknownGame = await startGame(hostJar, room.code, { gameType: "missing-game" });
  assert("unknown game rejected", unknownGame.status === 404, `status=${unknownGame.status}`);
  const invalidConfig = await startGame(hostJar, room.code, {
    gameType: "engine-fixture",
    config: { roundsPerPlayer: 0 },
  });
  assert("invalid config rejected", invalidConfig.status === 400, `status=${invalidConfig.status}`);
  const stillLobby = await request(`/api/rooms/${room.code}`, { jar: hostJar });
  assert(
    "failed starts leave room in LOBBY",
    stillLobby.json?.data?.room.status === "LOBBY",
  );

  const roomStream = await openRoomStream(memberJar, room.code);
  assert("member room SSE opens", roomStream.status === 200, `status=${roomStream.status}`);
  const roomReader = roomStream.body?.getReader();
  if (roomReader) {
    await readUntil(roomReader, "event: ready");
  } else {
    assert("member room SSE reader", false);
  }

  const start = await startGame(hostJar, room.code);
  assert("host starts game", start.status === 200, `status=${start.status}`);
  const gameId = start.json?.data?.gameId;
  assert("start returns game id", Boolean(gameId), gameId ?? "missing");
  assert("start reports created", start.json?.data?.started === true);

  if (roomReader) {
    const inGameEvent = await readUntil(roomReader, "event: room.updated");
    assert("room SSE reports IN_GAME", inGameEvent.includes("IN_GAME"));
    await roomReader.cancel();
  }

  const duplicateStart = await startGame(hostJar, room.code);
  assert(
    "duplicate start is idempotent",
    duplicateStart.status === 200 &&
      duplicateStart.json?.data?.started === false &&
      duplicateStart.json?.data?.gameId === gameId,
  );

  const roomAfterStart = await request(`/api/rooms/${room.code}`, { jar: memberJar });
  assert(
    "room status IN_GAME with game id",
    roomAfterStart.json?.data?.room.status === "IN_GAME" &&
      roomAfterStart.json?.data?.room.gameId === gameId,
  );
  const gameRow = queryOne('select * from "Game" where id = ?', gameId);
  assert("game persisted ACTIVE", gameRow?.status === "ACTIVE", gameRow?.status);
  const playerRows = queryOne(
    'select count(*) as c, count(distinct "seat") as seats from "GamePlayer" where "gameId" = ?',
    gameId,
  );
  assert("player snapshot persisted", playerRows?.c === 2 && playerRows?.seats === 2);

  const outsiderJoin = await joinRoom(outsiderJar, room.code);
  assert("IN_GAME join rejected", outsiderJoin.status === 409, `status=${outsiderJoin.status}`);
  const memberLeave = await request(`/api/rooms/${room.code}/leave`, {
    method: "POST",
    jar: memberJar,
  });
  assert("IN_GAME leave rejected", memberLeave.status === 409, `status=${memberLeave.status}`);
  const hostClose = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: hostJar,
  });
  assert("IN_GAME close rejected", hostClose.status === 409, `status=${hostClose.status}`);

  const liveChat = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "对局中房间聊天仍可用" },
    jar: memberJar,
  });
  assert("IN_GAME room chat allowed", liveChat.status === 200, `status=${liveChat.status}`);

  const outsiderView = await request(`/api/games/${gameId}`, { jar: outsiderJar });
  assert("non-player game view rejected", outsiderView.status === 403, `status=${outsiderView.status}`);

  const hostView = await request(`/api/games/${gameId}`, { jar: hostJar });
  const guestView = await request(`/api/games/${gameId}`, { jar: memberJar });
  assert("host game view", hostView.status === 200, `status=${hostView.status}`);
  assert("guest game view", guestView.status === 200, `status=${guestView.status}`);
  const hostSelfSecret = hostView.json?.data?.game?.view?.selfSecret;
  const guestSelfSecret = guestView.json?.data?.game?.view?.selfSecret;
  assert("host sees seat 0", hostView.json?.data?.game?.view?.selfSeat === 0);
  assert("guest sees seat 1", guestView.json?.data?.game?.view?.selfSeat === 1);
  assert(
    "hidden state not returned",
    !("state" in (hostView.json?.data?.game ?? {})) &&
      !hostView.text.includes('"secrets"'),
  );
  assert(
    "host cannot see guest secret",
    Boolean(guestSelfSecret) && !hostView.text.includes(guestSelfSecret),
  );
  assert(
    "guest cannot see host secret",
    Boolean(hostSelfSecret) && !guestView.text.includes(hostSelfSecret),
  );

  const wrongTurn = await gameAction(memberJar, gameId, {
    actionId: "accept-wrong-turn",
    type: "add",
    payload: { amount: 1 },
  });
  assert("wrong turn rejected", wrongTurn.status === 422, `status=${wrongTurn.status}`);

  const hostAction = await gameAction(hostJar, gameId, {
    actionId: "accept-host-1",
    type: "add",
    payload: { amount: 1 },
    actorId: guestSelfSecret ?? "forged",
    seat: 99,
  });
  assert("host action accepted", hostAction.status === 200, `status=${hostAction.status}`);
  assert("revision advances", hostAction.json?.data?.revision === 1);
  const actionRow = queryOne(
    'select "actorId" from "GameAction" where "gameId" = ? and "actionId" = ?',
    gameId,
    "accept-host-1",
  );
  const hostUserId = queryOne(
    'select "userId" from "GamePlayer" where "gameId" = ? and "seat" = 0',
    gameId,
  )?.userId;
  assert("actor comes from session", actionRow?.actorId === hostUserId);

  const duplicateAction = await gameAction(hostJar, gameId, {
    actionId: "accept-host-1",
    type: "add",
    payload: { amount: 1 },
  });
  assert(
    "duplicate action is idempotent",
    duplicateAction.status === 200 &&
      duplicateAction.json?.data?.idempotent === true &&
      duplicateAction.json?.data?.revision === 1,
  );

  const reusedAction = await gameAction(memberJar, gameId, {
    actionId: "accept-host-1",
    type: "add",
    payload: { amount: 1 },
  });
  assert("actionId reuse rejected", reusedAction.status === 409, `status=${reusedAction.status}`);

  const invalidPayload = await gameAction(memberJar, gameId, {
    actionId: "accept-invalid-payload",
    type: "add",
    payload: { amount: 0 },
  });
  assert("invalid action payload rejected", invalidPayload.status === 422, `status=${invalidPayload.status}`);

  const finalAction = await gameAction(memberJar, gameId, {
    actionId: "accept-guest-1",
    type: "add",
    payload: { amount: 1 },
  });
  assert("final action accepted", finalAction.status === 200, `status=${finalAction.status}`);
  assert(
    "game finished",
    finalAction.json?.data?.status === "FINISHED" &&
      finalAction.json?.data?.finished === true,
  );

  const finishedView = await request(`/api/games/${gameId}`, { jar: hostJar });
  assert(
    "finished view exposes outcome",
    finishedView.json?.data?.game?.finished === true &&
      Boolean(finishedView.json?.data?.game?.outcome),
  );
  const finishedRoom = await request(`/api/rooms/${room.code}`, { jar: memberJar });
  assert(
    "room status FINISHED",
    finishedRoom.json?.data?.room.status === "FINISHED",
  );

  const afterFinishAction = await gameAction(hostJar, gameId, {
    actionId: "accept-after-finish",
    type: "add",
    payload: { amount: 1 },
  });
  assert("finished game rejects action", afterFinishAction.status === 409, `status=${afterFinishAction.status}`);
  const afterFinishChat = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "结束后消息" },
    jar: memberJar,
  });
  assert("FINISHED room chat rejected", afterFinishChat.status === 409, `status=${afterFinishChat.status}`);
  const afterFinishJoin = await joinRoom(outsiderJar, room.code);
  assert("FINISHED join rejected", afterFinishJoin.status === 409, `status=${afterFinishJoin.status}`);
  const afterFinishLeave = await request(`/api/rooms/${room.code}/leave`, {
    method: "POST",
    jar: memberJar,
  });
  assert("FINISHED leave rejected", afterFinishLeave.status === 409, `status=${afterFinishLeave.status}`);
  const nonHostClose = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: memberJar,
  });
  assert("FINISHED non-host close rejected", nonHostClose.status === 403, `status=${nonHostClose.status}`);
  const hostCloseFinished = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: hostJar,
  });
  assert("FINISHED host close allowed", hostCloseFinished.status === 200, `status=${hostCloseFinished.status}`);
  assert(
    "room status CLOSED",
    hostCloseFinished.json?.data?.room?.status === "CLOSED",
  );
  const startAfterClose = await startGame(hostJar, room.code);
  assert("start after close rejected", startAfterClose.status === 409, `status=${startAfterClose.status}`);
  const viewAfterClose = await request(`/api/games/${gameId}`, { jar: hostJar });
  assert("finished game view remains readable", viewAfterClose.status === 200);

  const sseRoom = await createRoom(hostJar, "P2-A SSE 房", 2);
  await joinRoom(memberJar, sseRoom.code);
  const sseStart = await startGame(hostJar, sseRoom.code, {
    gameType: "engine-fixture",
    config: { roundsPerPlayer: 2 },
  });
  const sseGameId = sseStart.json?.data?.gameId;
  const deniedStream = await openGameStream(outsiderJar, sseGameId);
  assert("non-player game SSE rejected", deniedStream.status === 403, `status=${deniedStream.status}`);
  const gameStream = await openGameStream(hostJar, sseGameId);
  assert("player game SSE opens", gameStream.status === 200, `status=${gameStream.status}`);
  const gameReader = gameStream.body?.getReader();
  if (gameReader) {
    const ready = await readUntil(gameReader, "event: ready");
    assert("game SSE ready", ready.includes("event: ready"));
    const sseAction = await gameAction(hostJar, sseGameId, {
      actionId: "accept-sse-action",
      type: "add",
      payload: { amount: 1 },
    });
    assert("SSE action accepted", sseAction.status === 200, `status=${sseAction.status}`);
    const update = await readUntil(gameReader, "event: game.updated");
    assert("game SSE revision signal", update.includes("event: game.updated"));
    await gameReader.cancel();
  } else {
    assert("game SSE reader", false);
  }

  const raceRoom = await createRoom(hostJar, "P2-A 并发开局房", 2);
  await joinRoom(memberJar, raceRoom.code);
  const [raceA, raceB] = await Promise.all([
    startGame(hostJar, raceRoom.code, {
      gameType: "engine-fixture",
      config: { roundsPerPlayer: 2 },
    }),
    startGame(hostJar, raceRoom.code, {
      gameType: "engine-fixture",
      config: { roundsPerPlayer: 2 },
    }),
  ]);
  const raceIdA = raceA.json?.data?.gameId;
  const raceIdB = raceB.json?.data?.gameId;
  assert(
    "concurrent start both succeed",
    raceA.status === 200 && raceB.status === 200,
    `${raceA.status}/${raceB.status}`,
  );
  assert("concurrent start same game", Boolean(raceIdA) && raceIdA === raceIdB);
  const raceGames = queryOne(
    'select count(*) as c from "Game" where "id" = ?',
    raceIdA,
  );
  assert("concurrent start one game row", raceGames?.c === 1);

  const failed = results.filter((result) => !result.ok);
  console.log(`\n[p2a-acceptance] ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("\n[p2a-acceptance] fatal error");
  console.error(error);
  process.exitCode = 1;
});
