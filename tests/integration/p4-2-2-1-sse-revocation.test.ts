import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { roomHub } from "@/platform/realtime/room-hub";
import { resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as leaveRoomRoute } from "@/app/api/rooms/[code]/leave/route";
import { POST as closeRoomRoute } from "@/app/api/rooms/[code]/close/route";
import { GET as streamRoute } from "@/app/api/rooms/[code]/stream/route";
import { POST as postMessageRoute } from "@/app/api/rooms/[code]/messages/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as gameStreamRoute } from "@/app/api/games/[gameId]/stream/route";
import { POST as setUserStatusRoute } from "@/app/api/admin/users/[id]/status/route";
import { gameHub } from "@/platform/realtime/game-hub";
import {
  createRoom as createRoomService,
  joinRoom as joinRoomService,
} from "@/platform/rooms/service";

beforeEach(async () => {
  await resetDatabase();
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
  return { headers, userId: session?.user?.id as string };
}

async function signUpAdmin() {
  const response = await auth.api.signUpEmail({
    body: {
      email: `p4-2-2-1-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "SSE 管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session?.user?.id as string);
  return { headers, userId: session?.user?.id as string };
}

function request(
  path: string,
  options: { method?: string; headers: Headers; body?: unknown },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function createRoom(userId: string) {
  return createRoomService(userId, {
    name: "SSE 生命周期",
    maxPlayers: 2,
  });
}

async function joinRoom(userId: string, code: string) {
  return joinRoomService(code, userId);
}

async function openRoomStream(headers: Headers, code: string) {
  const response = await streamRoute(
    request(`/api/rooms/${code}/stream`, { headers }),
    { params: Promise.resolve({ code }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return { response, reader: response.body!.getReader() };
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

describe("P4-2.2.1 SSE permission revocation", () => {
  it("closes the leaving member's stream and rejects reconnects", async () => {
    const host = await signInGuest();
    const member = await signInGuest();
    const room = await createRoom(host.userId);
    await joinRoom(member.userId, room.code);

    const { reader } = await openRoomStream(member.headers, room.code);
    await readUntil(reader, "event: ready");

    const leave = await leaveRoomRoute(
      request(`/api/rooms/${room.code}/leave`, {
        method: "POST",
        headers: member.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(leave.status).toBe(200);

    await readUntilDone(reader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);

    const reconnect = await streamRoute(
      request(`/api/rooms/${room.code}/stream`, { headers: member.headers }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(reconnect.status).toBe(403);
  });

  it("sends room.closed and cleans all listeners when the room closes", async () => {
    const host = await signInGuest();
    const member = await signInGuest();
    const room = await createRoom(host.userId);
    await joinRoom(member.userId, room.code);

    const { reader } = await openRoomStream(member.headers, room.code);
    await readUntil(reader, "event: ready");

    const close = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: host.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(close.status).toBe(200);

    const text = await readUntilDone(reader);
    expect(text).toContain("event: room.closed");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("disconnects all of a banned user's room streams", async () => {
    const admin = await signUpAdmin();
    const target = await signInGuest();
    const roomA = await createRoom(target.userId);
    const roomB = await createRoom(target.userId);

    const streamA = await openRoomStream(target.headers, roomA.code);
    const streamB = await openRoomStream(target.headers, roomB.code);
    await readUntil(streamA.reader, "event: ready");
    await readUntil(streamB.reader, "event: ready");

    const suspend = await setUserStatusRoute(
      request(`/api/admin/users/${target.userId}/status`, {
        method: "POST",
        headers: admin.headers,
        body: { status: "SUSPENDED" },
      }),
      { params: Promise.resolve({ id: target.userId }) },
    );
    expect(suspend.status).toBe(200);

    await readUntilDone(streamA.reader);
    await readUntilDone(streamB.reader);
    expect(roomHub.roomConnectionCount(roomA.code)).toBe(0);
    expect(roomHub.roomConnectionCount(roomB.code)).toBe(0);
  });

  it("only disconnects the room the user leaves, not their other rooms", async () => {
    const user = await signInGuest();
    const roomA = await createRoom(user.userId);
    const roomB = await createRoom(user.userId);

    const streamA = await openRoomStream(user.headers, roomA.code);
    const streamB = await openRoomStream(user.headers, roomB.code);
    await readUntil(streamA.reader, "event: ready");
    await readUntil(streamB.reader, "event: ready");

    const leave = await leaveRoomRoute(
      request(`/api/rooms/${roomA.code}/leave`, {
        method: "POST",
        headers: user.headers,
      }),
      { params: Promise.resolve({ code: roomA.code }) },
    );
    expect(leave.status).toBe(200);

    await readUntilDone(streamA.reader);
    expect(roomHub.roomConnectionCount(roomA.code)).toBe(0);
    expect(roomHub.roomConnectionCount(roomB.code)).toBe(1);

    const message = await postMessageRoute(
      request(`/api/rooms/${roomB.code}/messages`, {
        method: "POST",
        headers: user.headers,
        body: { body: "room B still works" },
      }),
      { params: Promise.resolve({ code: roomB.code }) },
    );
    expect(message.status).toBe(200);
    const text = await readUntil(streamB.reader, "event: room.chat");
    expect(text).toContain("room.chat");

    await streamB.reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(roomB.code)).toBe(0);
  });

  it("disconnects a banned user's game stream as well", async () => {
    const admin = await signUpAdmin();
    const host = await signInGuest();
    const target = await signInGuest();
    const room = await createRoom(host.userId);
    await joinRoom(target.userId, room.code);

    const started = await startGameRoute(
      request(`/api/rooms/${room.code}/start`, {
        method: "POST",
        headers: host.headers,
        body: {
          gameType: "engine-fixture",
          config: { roundsPerPlayer: 1 },
        },
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(started.status).toBe(200);
    const startedPayload = (await started.json()) as {
      data: { gameId: string };
    };
    const gameId = startedPayload.data.gameId;

    const gameStream = await gameStreamRoute(
      request(`/api/games/${gameId}/stream`, { headers: target.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(gameStream.status).toBe(200);
    expect(gameStream.body).not.toBeNull();
    const reader = gameStream.body!.getReader();
    await readUntil(reader, "event: ready");
    expect(gameHub.roomConnectionCount(gameId)).toBe(1);

    const suspend = await setUserStatusRoute(
      request(`/api/admin/users/${target.userId}/status`, {
        method: "POST",
        headers: admin.headers,
        body: { status: "SUSPENDED" },
      }),
      { params: Promise.resolve({ id: target.userId }) },
    );
    expect(suspend.status).toBe(200);

    await readUntilDone(reader);
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });
});
