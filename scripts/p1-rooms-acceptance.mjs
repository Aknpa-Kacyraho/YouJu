import Database from "better-sqlite3";

const BASE_URL = process.env.P1_BASE_URL ?? "http://localhost:3000";
const DB_PATH = process.env.P1_DB_PATH ?? "data/acceptance-rooms.db";
const ADMIN_EMAIL = process.env.P1_ADMIN_EMAIL ?? "rooms-admin@example.test";
const ADMIN_PASSWORD = process.env.P1_ADMIN_PASSWORD;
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

function db() {
  return new Database(DB_PATH, { readonly: true, timeout: 5000 });
}

function queryOne(sql, ...params) {
  const database = db();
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

async function createRoom(jar, name, maxPlayers = 4) {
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

function openStream(jar, code) {
  return fetch(`${BASE_URL}/api/rooms/${code}/stream`, {
    headers: {
      Accept: "text/event-stream",
      Origin: BASE_URL,
      ...(jar.size > 0 ? { Cookie: cookieHeader(jar) } : {}),
    },
  });
}

async function readUntil(reader, needle, timeoutMs = 4000) {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`timeout waiting for ${needle}`)), Math.max(1, deadline - Date.now())),
    );
    const result = await Promise.race([reader.read(), timeout]);
    if (result.done) break;
    buffer += decoder.decode(result.value, { stream: true });
    if (buffer.includes(needle)) return buffer;
  }
  throw new Error(`stream ended before ${needle}: ${buffer.slice(0, 300)}`);
}

async function main() {
  if (!ADMIN_PASSWORD) throw new Error("P1_ADMIN_PASSWORD is required");

  const health = await fetch(`${BASE_URL}/api/health`);
  assert("health", health.status === 200, `status=${health.status}`);

  const hostJar = await guest("房主");
  const memberJar = await guest("成员");
  const outsiderJar = await guest("路人");

  const room = await createRoom(hostJar, "HTTP 验收房", 2);
  assert("room code format", /^[0-9A-Z]{8}$/.test(room.code), room.code);

  const join = await joinRoom(memberJar, room.code);
  assert("member joins", join.status === 200 && join.json?.data?.joined === true);
  const duplicateJoin = await joinRoom(memberJar, room.code);
  assert(
    "duplicate join is idempotent",
    duplicateJoin.status === 200 && duplicateJoin.json?.data?.joined === false,
  );

  const outsiderJoin = await joinRoom(outsiderJar, room.code);
  assert("full room rejects join", outsiderJoin.status === 409, `status=${outsiderJoin.status}`);

  const outsiderRead = await request(`/api/rooms/${room.code}`, { jar: outsiderJar });
  assert(
    "non-member room view hides members",
    outsiderRead.status === 200 && outsiderRead.json?.data?.room.members.length === 0,
  );

  const outsiderChat = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "hello" },
    jar: outsiderJar,
  });
  assert("non-member chat rejected", outsiderChat.status === 403, `status=${outsiderChat.status}`);

  const memberRead = await request(`/api/rooms/${room.code}`, { jar: memberJar });
  assert(
    "member sees member list",
    memberRead.status === 200 && memberRead.json?.data?.room.members.length === 2,
  );

  const sent = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "你好，房间！" },
    jar: memberJar,
  });
  assert("member sends chat", sent.status === 200, `status=${sent.status}`);
  const messageId = sent.json?.data?.message?.id;
  assert("message id returned", Boolean(messageId), messageId ?? "missing");

  const history = await request(`/api/rooms/${room.code}/messages?limit=10`, {
    jar: hostJar,
  });
  assert(
    "host reads chat history",
    history.status === 200 && history.json?.data?.messages.length === 1,
  );

  const outsiderStream = await openStream(outsiderJar, room.code);
  assert("non-member SSE rejected", outsiderStream.status === 403, `status=${outsiderStream.status}`);

  const stream = await openStream(memberJar, room.code);
  assert("member SSE opens", stream.status === 200, `status=${stream.status}`);
  const reader = stream.body?.getReader();
  if (reader) {
    const ready = await readUntil(reader, "event: ready");
    assert("SSE ready event", ready.includes("event: ready"));

    const liveMessage = await request(`/api/rooms/${room.code}/messages`, {
      method: "POST",
      body: { body: "实时消息" },
      jar: hostJar,
    });
    assert("host sends live message", liveMessage.status === 200);
    const chatEvent = await readUntil(reader, "event: room.chat");
    assert("SSE chat signal", chatEvent.includes("event: room.chat"));
    await reader.cancel();
  } else {
    assert("SSE reader", false);
  }

  const rateRoom = await createRoom(hostJar, "限流测试房", 2);
  const rateJoin = await joinRoom(memberJar, rateRoom.code);
  assert("member joins rate-test room", rateJoin.status === 200, `status=${rateJoin.status}`);

  const statuses = [];
  for (let index = 0; index < 6; index += 1) {
    const response = await request(`/api/rooms/${rateRoom.code}/messages`, {
      method: "POST",
      body: { body: `rate-${index}` },
      jar: memberJar,
    });
    statuses.push(response.status);
  }
  assert(
    "chat rate limit",
    statuses.slice(0, 5).every((status) => status === 200) && statuses[5] === 429,
    statuses.join(","),
  );

  const closeStream = await openStream(memberJar, rateRoom.code);
  const closeReader = closeStream.body?.getReader();
  if (closeReader) {
    await readUntil(closeReader, "event: ready");
    const rateClose = await request(`/api/rooms/${rateRoom.code}/close`, {
      method: "POST",
      jar: hostJar,
    });
    assert("host closes SSE room", rateClose.status === 200, `status=${rateClose.status}`);
    const closedEvent = await readUntil(closeReader, "event: room.closed");
    assert("SSE closed signal", closedEvent.includes("event: room.closed"));
    await closeReader.cancel();
  } else {
    assert("SSE closed reader", false);
  }

  const nonHostClose = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: memberJar,
  });
  assert("non-host close rejected", nonHostClose.status === 403, `status=${nonHostClose.status}`);

  const hostClose = await request(`/api/rooms/${room.code}/close`, {
    method: "POST",
    jar: hostJar,
  });
  assert("host closes room", hostClose.status === 200, `status=${hostClose.status}`);
  const closedRead = await request(`/api/rooms/${room.code}`, { jar: memberJar });
  assert(
    "closed room status",
    closedRead.json?.data?.room.status === "CLOSED",
  );
  const closedJoin = await joinRoom(outsiderJar, room.code);
  assert("closed room join rejected", closedJoin.status === 409, `status=${closedJoin.status}`);
  const closedChat = await request(`/api/rooms/${room.code}/messages`, {
    method: "POST",
    body: { body: "after close" },
    jar: memberJar,
  });
  assert("closed room chat rejected", closedChat.status === 409, `status=${closedChat.status}`);

  const transferRoom = await createRoom(hostJar, "房主转移房", 4);
  const firstMember = await guest("第一成员");
  const secondMember = await guest("第二成员");
  await joinRoom(firstMember, transferRoom.code);
  await new Promise((resolve) => setTimeout(resolve, 20));
  await joinRoom(secondMember, transferRoom.code);

  const leaveHost = await request(`/api/rooms/${transferRoom.code}/leave`, {
    method: "POST",
    jar: hostJar,
  });
  assert("host leaves", leaveHost.status === 200, `status=${leaveHost.status}`);
  const transferred = await request(`/api/rooms/${transferRoom.code}`, {
    jar: firstMember,
  });
  assert(
    "host transferred to earliest member",
    transferred.json?.data?.room.isHost === true,
  );

  const emptyRoom = await createRoom(hostJar, "空房关闭测试", 2);
  const emptyLeave = await request(`/api/rooms/${emptyRoom.code}/leave`, {
    method: "POST",
    jar: hostJar,
  });
  assert("empty room closes", emptyLeave.status === 200 && emptyLeave.json?.data?.closed === true);
  const emptyAfter = await request(`/api/rooms/${emptyRoom.code}`, { jar: hostJar });
  assert("empty room status closed", emptyAfter.json?.data?.room.status === "CLOSED");

  const adminJar = new Map();
  const adminLogin = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    jar: adminJar,
  });
  assert("admin login", adminLogin.status === 200, `status=${adminLogin.status}`);
  if (messageId) {
    const deleted = await request(`/api/admin/messages/${messageId}/delete`, {
      method: "POST",
      jar: adminJar,
    });
    assert("admin deletes message", deleted.status === 200, `status=${deleted.status}`);
    const afterDelete = await request(`/api/rooms/${room.code}/messages?limit=10`, {
      jar: memberJar,
    });
    const target = afterDelete.json?.data?.messages.find((message) => message.id === messageId);
    assert("deleted message hidden", target?.deleted === true && target?.body === "");
    const audit = queryOne(
      'select * from "AdminAuditLog" where action = ? and "targetId" = ?',
      "CHAT_MESSAGE_DELETED",
      messageId,
    );
    assert("delete audit exists", Boolean(audit));
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n[rooms-acceptance] ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("\n[rooms-acceptance] fatal error");
  console.error(error);
  process.exitCode = 1;
});
