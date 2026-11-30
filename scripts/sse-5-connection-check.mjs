import { randomUUID } from "node:crypto";

const DEFAULT_BASE_URL = "http://127.0.0.1:3000";
const DEFAULT_TIMEOUT_MS = 20_000;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

class CheckError extends Error {
  constructor(stage, code, status) {
    super(code);
    this.stage = stage;
    this.code = code;
    this.status = status;
  }
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, stage) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new CheckError(stage, "TIMEOUT")),
      ms,
    );
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function parseBaseUrl() {
  const raw = process.env.SSE_CHECK_BASE_URL ?? DEFAULT_BASE_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new CheckError("base_url", "INVALID_URL");
  }

  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new CheckError("base_url", "NON_LOOPBACK");
  }
  if (
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new CheckError("base_url", "INVALID_BASE_URL");
  }

  return url.origin;
}

function parseTimeout() {
  const raw = Number(process.env.SSE_CHECK_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_TIMEOUT_MS;
  return Math.max(1_000, Math.min(raw, 120_000));
}

function cookieHeader(response) {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  return cookies
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

async function requestJson(baseUrl, path, options = {}) {
  const headers = new Headers(options.headers ?? {});
  headers.set("origin", baseUrl);
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch {
    throw new CheckError(options.stage ?? "network", "NETWORK_ERROR");
  }

  if (response.status === 429) {
    throw new CheckError("rate_limited", "RATE_LIMITED", response.status);
  }
  if (!response.ok) {
    throw new CheckError(options.stage ?? "http", "HTTP_ERROR", response.status);
  }

  const payload = await response.json().catch(() => null);
  return { response, payload };
}

async function createGuest(baseUrl, label) {
  const { response } = await requestJson(baseUrl, "/api/auth/guest", {
    method: "POST",
    stage: "guest",
    body: { name: label },
  });
  const cookie = cookieHeader(response);
  if (!cookie) {
    throw new CheckError("guest", "MISSING_COOKIE");
  }
  return {
    headers: new Headers({ cookie, origin: baseUrl }),
  };
}

async function createRoom(baseUrl, guest, name) {
  const { payload } = await requestJson(baseUrl, "/api/rooms", {
    method: "POST",
    stage: "room",
    headers: guest.headers,
    body: { name, maxPlayers: 2 },
  });
  const code = payload?.data?.room?.code;
  if (typeof code !== "string" || !code) {
    throw new CheckError("room", "INVALID_ROOM");
  }
  return code;
}

async function joinRoom(baseUrl, guest, code) {
  await requestJson(baseUrl, `/api/rooms/${encodeURIComponent(code)}/join`, {
    method: "POST",
    stage: "join",
    headers: guest.headers,
  });
}

async function readUntil(reader, needle, timeoutMs, stage) {
  const decoder = new TextDecoder();
  let text = "";
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    let result;
    try {
      result = await withTimeout(reader.read(), remaining, stage);
    } catch (error) {
      if (error instanceof CheckError) throw error;
      throw new CheckError(stage, "READ_ERROR");
    }
    if (result.done) break;
    text += decoder.decode(result.value, { stream: true });
    if (text.includes(needle)) return text;
  }

  throw new CheckError(stage, "TIMEOUT");
}

async function openSse(baseUrl, guest, path, stage) {
  const controller = new AbortController();
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: "GET",
      headers: new Headers({
        cookie: guest.headers.get("cookie") ?? "",
        origin: baseUrl,
        accept: "text/event-stream",
      }),
      signal: controller.signal,
    });
  } catch {
    throw new CheckError(stage, "NETWORK_ERROR");
  }

  if (response.status === 429) {
    controller.abort();
    throw new CheckError("rate_limited", "RATE_LIMITED", response.status);
  }
  if (response.status !== 200) {
    controller.abort();
    throw new CheckError(stage, "HTTP_ERROR", response.status);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("text/event-stream")) {
    controller.abort();
    await response.body?.cancel().catch(() => {});
    throw new CheckError(stage, "INVALID_CONTENT_TYPE");
  }

  if (!response.body) {
    controller.abort();
    throw new CheckError(stage, "MISSING_STREAM");
  }

  const reader = response.body.getReader();
  return { reader, controller, response };
}

async function expectPerUserLimit(baseUrl, guest, code) {
  const controller = new AbortController();
  let response;
  try {
    response = await fetch(
      `${baseUrl}/api/rooms/${encodeURIComponent(code)}/stream`,
      {
        method: "GET",
        headers: new Headers({
          cookie: guest.headers.get("cookie") ?? "",
          origin: baseUrl,
          accept: "text/event-stream",
        }),
        signal: controller.signal,
      },
    );
  } catch {
    throw new CheckError("limit", "NETWORK_ERROR");
  }

  if (response.status === 200) {
    controller.abort();
    throw new CheckError("limit", "LIMIT_NOT_ENFORCED", 200);
  }
  if (response.status !== 429) {
    throw new CheckError("limit", "UNEXPECTED_STATUS", response.status);
  }

  const payload = await response.json().catch(() => null);
  const codeValue = payload?.error?.code;
  if (codeValue !== "RATE_LIMITED") {
    throw new CheckError("limit", "UNEXPECTED_ERROR_CODE", 429);
  }
  return 429;
}

async function main() {
  const durationStart = performance.now();
  const connections = [];
  let baseUrl = null;

  const closeAll = async () => {
    for (const connection of connections) {
      connection.controller.abort();
      await connection.reader.cancel().catch(() => {});
    }
    connections.length = 0;
  };

  try {
    baseUrl = parseBaseUrl();
    const timeoutMs = parseTimeout();
    const skipPing = process.env.SSE_CHECK_SKIP_PING === "1";
    const health = await requestJson(baseUrl, "/api/health", {
      stage: "health",
    });
    if (health.payload?.ok !== true) {
      throw new CheckError("health", "HEALTH_DEGRADED", 200);
    }

    const guest1 = await createGuest(
      baseUrl,
      `SSE1-${randomUUID().slice(0, 4)}`,
    );
    const guest2 = await createGuest(
      baseUrl,
      `SSE2-${randomUUID().slice(0, 4)}`,
    );

    const roomA = await createRoom(baseUrl, guest1, "SSE Check A");
    await joinRoom(baseUrl, guest2, roomA);
    const roomB = await createRoom(baseUrl, guest2, "SSE Check B");
    await joinRoom(baseUrl, guest1, roomB);

    const open = async (guest, code, stage) => {
      const connection = await openSse(
        baseUrl,
        guest,
        `/api/rooms/${encodeURIComponent(code)}/stream`,
        stage,
      );
      try {
        await readUntil(connection.reader, "event: ready", timeoutMs, stage);
        connections.push(connection);
        return connection;
      } catch (error) {
        // ready 失败时该连接尚未进入 connections，必须在这里清理，
        // 否则 closeAll() 不会关闭它，reader/HTTP 连接会泄漏。
        connection.controller.abort();
        await connection.reader.cancel().catch(() => {});
        throw error;
      }
    };

    // Room A: guest1 x2, guest2 x1; Room B: guest1 x2.
    const a1 = await open(guest1, roomA, "sse-a1");
    const a2 = await open(guest1, roomA, "sse-a2");
    await open(guest2, roomA, "sse-a3");
    await open(guest1, roomB, "sse-b1");
    await open(guest1, roomB, "sse-b2");

    const limitStatus = await expectPerUserLimit(baseUrl, guest1, roomA);

    let heartbeat = null;
    if (!skipPing) {
      await readUntil(a1.reader, ": ping", timeoutMs, "ping");
      heartbeat = { seen: true, timeoutMs };
    } else {
      heartbeat = { seen: false, skipped: true };
    }

    a2.controller.abort();
    await a2.reader.cancel().catch(() => {});
    await delay(500);
    await open(guest1, roomA, "reconnect");

    await closeAll();
    await delay(100);

    return {
      ok: true,
      baseUrl,
      checks: {
        health: { status: 200 },
        guestCount: 2,
        roomCount: 2,
        connections: { requested: 5, ready: 5 },
        perUserLimit: { status: limitStatus, code: "RATE_LIMITED" },
        heartbeat,
        reconnect: { status: 200, ready: true },
        cleanup: { closed: true },
      },
      durationMs: Math.round(performance.now() - durationStart),
    };
  } catch (error) {
    await closeAll();
    if (error instanceof CheckError) {
      return {
        ok: false,
        stage: error.stage === "rate_limited" ? "rate_limited" : error.stage,
        error: {
          code: error.code,
          ...(error.status === undefined ? {} : { status: error.status }),
        },
        ...(error.stage === "rate_limited"
          ? { hint: "restart the local app or use a fresh test database" }
          : {}),
        durationMs: Math.round(performance.now() - durationStart),
      };
    }
    return {
      ok: false,
      stage: "unknown",
      error: { code: "UNKNOWN" },
      durationMs: Math.round(performance.now() - durationStart),
    };
  }
}

const result = await main();
console.log(JSON.stringify(result));
process.exitCode = result.ok ? 0 : 1;
