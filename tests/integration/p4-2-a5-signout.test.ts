import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { POST as authPostRoute } from "@/app/api/auth/[...all]/route";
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
    body: { email, password, name: "Signout 测试用户" },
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

function request(path: string, headers: Headers): Request {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  return new Request(`http://localhost:3000${path}`, {
    method: "GET",
    headers: next,
  });
}

async function signOut(headers: Headers): Promise<Response> {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  return authPostRoute(
    new Request("http://localhost:3000/api/auth/sign-out", {
      method: "POST",
      headers: next,
    }),
  );
}

async function openRoomStream(headers: Headers, code: string) {
  const response = await roomStreamRoute(
    request(`/api/rooms/${code}/stream`, headers),
    { params: Promise.resolve({ code }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return response.body!.getReader();
}

async function openGameStream(headers: Headers, gameId: string) {
  const response = await gameStreamRoute(
    request(`/api/games/${gameId}/stream`, headers),
    { params: Promise.resolve({ gameId }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return response.body!.getReader();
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
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
}

async function createQuickGame() {
  const host = await signInGuest();
  const player = await signInGuest();
  const room = await createRoom(host.userId, {
    name: "Signout 对局",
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

describe("P4-2 A5 HTTP sign-out wrapper", () => {
  it("closes the current session's room and game SSE after a successful sign-out", async () => {
    const { host, gameId, room } = await createQuickGame();
    useIntervalFakeTimers();
    const roomReader = await openRoomStream(host.headers, room.code);
    const gameReader = await openGameStream(host.headers, gameId);
    await readUntil(roomReader, "event: ready");
    await readUntil(gameReader, "event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(gameHub.roomConnectionCount(gameId)).toBe(1);
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(4);

    const response = await signOut(host.headers);
    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().length).toBeGreaterThan(0);

    await readUntilDone(roomReader);
    await readUntilDone(gameReader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
    expect(await prisma.session.count({ where: { userId: host.userId } })).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps another session of the same user connected", async () => {
    const email = `p4-a5-multi-${crypto.randomUUID()}@example.test`;
    const first = await signUpWithPassword(email);
    const second = await signInWithPassword(first.email, first.password);
    const room = await createRoom(first.userId, {
      name: "Signout 多设备",
      maxPlayers: 2,
    });

    const firstReader = await openRoomStream(first.headers, room.code);
    const secondReader = await openRoomStream(second.headers, room.code);
    await readUntil(firstReader, "event: ready");
    await readUntil(secondReader, "event: ready");
    expect(roomHub.userConnectionCount(room.code, first.userId)).toBe(2);

    const response = await signOut(first.headers);
    expect(response.status).toBe(200);
    await readUntilDone(firstReader);
    expect(roomHub.userConnectionCount(room.code, first.userId)).toBe(1);
    expect(await prisma.session.count({ where: { userId: first.userId } })).toBe(1);

    roomHub.publish(room.code, {
      type: "room.updated",
      data: { code: room.code, version: 2 },
    });
    expect(await readUntil(secondReader, "event: room.updated")).toContain(
      "event: room.updated",
    );
    await secondReader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("is idempotent on repeated sign-out", async () => {
    const email = `p4-a5-repeat-${crypto.randomUUID()}@example.test`;
    const first = await signUpWithPassword(email);
    const second = await signInWithPassword(first.email, first.password);
    const room = await createRoom(first.userId, {
      name: "Signout 重复",
      maxPlayers: 2,
    });
    const firstReader = await openRoomStream(first.headers, room.code);
    const secondReader = await openRoomStream(second.headers, room.code);
    await readUntil(firstReader, "event: ready");
    await readUntil(secondReader, "event: ready");

    const firstResponse = await signOut(first.headers);
    expect(firstResponse.status).toBe(200);
    await readUntilDone(firstReader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    const secondResponse = await signOut(first.headers);
    expect(secondResponse.status).toBeLessThan(500);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(await prisma.session.count({ where: { userId: first.userId } })).toBe(1);

    await secondReader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("does not fail or disconnect anything for an invalid or expired session", async () => {
    const invalid = new Request("http://localhost:3000/api/auth/sign-out", {
      method: "POST",
      headers: new Headers({ origin: "http://localhost:3000" }),
    });
    const invalidResponse = await authPostRoute(invalid);
    expect(invalidResponse.status).toBeLessThan(500);

    const user = await signUpWithPassword(
      `p4-a5-expired-${crypto.randomUUID()}@example.test`,
    );
    const room = await createRoom(user.userId, {
      name: "Signout 过期",
      maxPlayers: 2,
    });
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");
    await prisma.session.update({
      where: { id: user.sessionId },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });
    const expiredResponse = await signOut(user.headers);
    expect(expiredResponse.status).toBeLessThan(500);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("does not disconnect when Better Auth sign-out fails", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "Signout 失败",
      maxPlayers: 2,
    });
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    vi.spyOn(auth, "handler").mockResolvedValueOnce(
      new Response("forced sign-out failure", { status: 500 }),
    );

    const response = await signOut(user.headers);
    expect(response.status).toBe(500);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(await prisma.session.count({ where: { userId: user.userId } })).toBe(1);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("cleans the listener and both timers after sign-out", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "Signout 清理",
      maxPlayers: 2,
    });
    useIntervalFakeTimers();
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(vi.getTimerCount()).toBeGreaterThanOrEqual(2);

    const response = await signOut(user.headers);
    expect(response.status).toBe(200);
    await readUntilDone(reader);

    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(await prisma.session.count({ where: { userId: user.userId } })).toBe(0);
  });

  it("is a no-op when the SSE is already disconnected", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "Signout 已断",
      maxPlayers: 2,
    });
    const reader = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");
    await reader.cancel();
    await waitFor(() => roomHub.roomConnectionCount(room.code) === 0);

    const response = await signOut(user.headers);
    expect(response.status).toBe(200);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });
});
