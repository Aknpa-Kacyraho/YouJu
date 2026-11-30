import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { checkSessionForStream } from "@/platform/realtime/session-heartbeat";
import { GET as roomStreamRoute } from "@/app/api/rooms/[code]/stream/route";
import { GET as gameStreamRoute } from "@/app/api/games/[gameId]/stream/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { createRoom, joinRoom } from "@/platform/rooms/service";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return {
    headers,
    userId: session?.user?.id as string,
    sessionId: session?.session?.id as string,
  };
}

async function signUpWithPassword(email: string) {
  const password = "CorrectHorseBattery9!";
  const response = await auth.api.signUpEmail({
    body: { email, password, name: "心跳测试用户" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return {
    email,
    password,
    headers,
    userId: session?.user?.id as string,
    sessionId: session?.session?.id as string,
  };
}

async function signInWithPassword(email: string, password: string) {
  const response = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return {
    headers,
    userId: session?.user?.id as string,
    sessionId: session?.session?.id as string,
  };
}

function request(
  path: string,
  options: { headers: Headers },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  return new Request(`http://localhost:3000${path}`, {
    method: "GET",
    headers,
  });
}

async function openRoomStream(headers: Headers, code: string) {
  const response = await roomStreamRoute(
    request(`/api/rooms/${code}/stream`, { headers }),
    { params: Promise.resolve({ code }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return response.body!.getReader();
}

async function openGameStream(headers: Headers, gameId: string) {
  const response = await gameStreamRoute(
    request(`/api/games/${gameId}/stream`, { headers }),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return response.body!.getReader();
}

async function createQuickGame() {
  const host = await signInGuest();
  const player = await signInGuest();
  const room = await createRoom(host.userId, {
    name: "心跳对局",
    maxPlayers: 2,
  });
  await joinRoom(room.code, player.userId);

  const started = await startGameRoute(
    new Request(`http://localhost:3000/api/rooms/${room.code}/start`, {
      method: "POST",
      headers: new Headers({
        ...Object.fromEntries(host.headers.entries()),
        origin: "http://localhost:3000",
        "content-type": "application/json",
      }),
      body: JSON.stringify({
        gameType: "engine-fixture",
        config: { roundsPerPlayer: 1 },
      }),
    }),
    { params: Promise.resolve({ code: room.code }) },
  );
  expect(started.status).toBe(200);
  const payload = (await started.json()) as { data: { gameId: string } };
  return { host, player, room, gameId: payload.data.gameId };
}

function timeout<T>(promise: Promise<T>, ms = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("SSE 等待超时")), ms);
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

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const result = await timeout(reader.read());
    if (result.done) return text;
    text += decoder.decode(result.value, { stream: true });
    if (text.includes(needle)) return text;
  }
}

async function readUntilDone(
  reader: ReadableStreamDefaultReader<Uint8Array>,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = "";
  while (true) {
    const result = await timeout(reader.read());
    if (result.done) return text;
    text += decoder.decode(result.value, { stream: true });
  }
}

async function waitFor(check: () => boolean, ms = 1000): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > ms) throw new Error("等待条件超时");
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function useIntervalFakeTimers() {
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval"],
  });
}

describe("P4-2 A4 session heartbeat", () => {
  it("closes within the 60s heartbeat window after a CLI-style session delete", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "CLI 撤销",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await prisma.session.deleteMany({ where: { id: user.sessionId } });
    vi.advanceTimersByTime(60_000);
    await waitFor(() => roomHub.roomConnectionCount(room.code) === 0);

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready"); // ready 在删除前已消费
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes a game stream within the heartbeat window after a CLI-style session delete", async () => {
    const { player, gameId } = await createQuickGame();
    useIntervalFakeTimers();
    const reader = await openGameStream(player.headers, gameId);
    await readUntil(reader, "event: ready");
    expect(gameHub.roomConnectionCount(gameId)).toBe(1);

    await prisma.session.deleteMany({ where: { id: player.sessionId } });
    vi.advanceTimersByTime(60_000);
    await waitFor(() => gameHub.roomConnectionCount(gameId) === 0);

    await readUntilDone(reader);
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes a naturally expired session", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "自然过期",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    await prisma.session.update({
      where: { id: user.sessionId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    vi.advanceTimersByTime(60_000);
    await waitFor(() => roomHub.roomConnectionCount(room.code) === 0);

    await readUntilDone(reader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("closes only the invalid session of a multi-session user", async () => {
    const email = `p4-a4-multi-${crypto.randomUUID()}@example.test`;
    const first = await signUpWithPassword(email);
    const second = await signInWithPassword(first.email, first.password);
    const room = await createRoom(first.userId, {
      name: "多 Session",
      maxPlayers: 2,
    });

    useIntervalFakeTimers();
    const firstReader = await openRoomStream(first.headers, room.code);
    const secondReader = await openRoomStream(second.headers, room.code);
    await readUntil(firstReader, "event: ready");
    await readUntil(secondReader, "event: ready");
    expect(roomHub.userConnectionCount(room.code, first.userId)).toBe(2);

    await prisma.session.deleteMany({ where: { id: first.sessionId } });
    vi.advanceTimersByTime(60_000);
    await waitFor(() => roomHub.userConnectionCount(room.code, first.userId) === 1);

    await readUntilDone(firstReader);
    expect(roomHub.userConnectionCount(room.code, first.userId)).toBe(1);
    expect(await prisma.session.count({ where: { userId: first.userId } })).toBe(1);

    await secondReader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("closes all connections of a suspended user via heartbeat", async () => {
    const email = `p4-a4-ban-${crypto.randomUUID()}@example.test`;
    const first = await signUpWithPassword(email);
    const second = await signInWithPassword(first.email, first.password);
    const room = await createRoom(first.userId, {
      name: "封禁心跳",
      maxPlayers: 2,
    });

    useIntervalFakeTimers();
    const firstReader = await openRoomStream(first.headers, room.code);
    const secondReader = await openRoomStream(second.headers, room.code);
    await readUntil(firstReader, "event: ready");
    await readUntil(secondReader, "event: ready");
    expect(roomHub.userConnectionCount(room.code, first.userId)).toBe(2);

    await prisma.user.update({
      where: { id: first.userId },
      data: { status: "SUSPENDED" },
    });
    vi.advanceTimersByTime(60_000);
    await waitFor(() => roomHub.roomConnectionCount(room.code) === 0);

    await readUntilDone(firstReader);
    await readUntilDone(secondReader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(gameHub.totalConnectionCount()).toBe(0);
  });

  it("skips a transient DB failure and closes after three consecutive failures", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "DB 失败",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    const failure = vi
      .spyOn(prisma.session, "findUnique")
      .mockRejectedValue(new Error("simulated DB failure"));

    vi.advanceTimersByTime(60_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    vi.advanceTimersByTime(60_000);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    vi.advanceTimersByTime(60_000);
    await waitFor(() => roomHub.roomConnectionCount(room.code) === 0);

    await readUntilDone(reader);
    expect(failure).toHaveBeenCalledTimes(3);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not close twice or leak timers when cancelled during an in-flight check", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "心跳中取消",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let calls = 0;
    vi.spyOn(prisma.session, "findUnique").mockImplementation(
      (async () => {
        calls += 1;
        await gate;
        return {
          expiresAt: new Date(Date.now() + 60_000),
          user: { status: "ACTIVE" },
        } as never;
      }) as unknown as typeof prisma.session.findUnique,
    );

    vi.advanceTimersByTime(60_000);
    await waitFor(() => calls === 1);

    await reader.cancel();
    release();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cleans up both ping and revalidation timers and listener on close", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "timer 清理",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(2);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("bounds 500 concurrent heartbeat checks to the configured DB concurrency", async () => {
    let active = 0;
    let maxActive = 0;
    let queries = 0;
    vi.spyOn(prisma.session, "findUnique").mockImplementation(
      (async () => {
        queries += 1;
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setImmediate(resolve));
        active -= 1;
        return {
          expiresAt: new Date(Date.now() + 60_000),
          user: { status: "ACTIVE" },
        } as never;
      }) as unknown as typeof prisma.session.findUnique,
    );

    const started = performance.now();
    const results = await Promise.all(
      Array.from({ length: 500 }, () => checkSessionForStream("test-session")),
    );
    const durationMs = performance.now() - started;

    expect(results.every((result) => result === "valid")).toBe(true);
    expect(queries).toBe(500);
    expect(maxActive).toBeLessThanOrEqual(10);
    expect(durationMs).toBeLessThan(5_000);
  });
});
