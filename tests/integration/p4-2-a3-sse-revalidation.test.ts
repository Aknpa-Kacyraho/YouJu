import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { roomHub } from "@/platform/realtime/room-hub";
import { GET as roomStreamRoute } from "@/app/api/rooms/[code]/stream/route";
import { GET as gameStreamRoute } from "@/app/api/games/[gameId]/stream/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import {
  closeRoom,
  createRoom,
  joinRoom,
  leaveRoom,
} from "@/platform/rooms/service";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { grantAdminWithTotp } from "../helpers/admin";
import { resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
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

async function signUp(email: string, name = "SSE 复核用户") {
  const response = await auth.api.signUpEmail({
    body: {
      email,
      password: "CorrectHorseBattery9!",
      name,
    },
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
  options: { method?: string; headers: Headers; body?: unknown },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  if (options.body !== undefined) {
    headers.set("content-type", "application/json");
  }
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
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

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

/**
 * 只延迟第二次 auth.api.getSession（建连后的复核），第一次 requireUser 正常返回。
 */
function gateSecondSessionCheck() {
  const original = auth.api.getSession.bind(auth.api);
  const gate = deferred();
  let calls = 0;

  vi.spyOn(auth.api, "getSession").mockImplementation(
    (async (...args: Parameters<typeof original>) => {
      calls += 1;
      if (calls === 2) await gate.promise;
      return original(...args);
    }) as typeof auth.api.getSession,
  );

  return { gate, calls: () => calls };
}

/**
 * 只延迟第二次 room.findUnique（建连后的成员复核），第一次 requireRoomMember 正常返回。
 */
function gateSecondRoomLookup() {
  const original = prisma.room.findUnique.bind(prisma.room);
  const gate = deferred();
  let calls = 0;

  vi.spyOn(prisma.room, "findUnique").mockImplementation(
    (async (...args: Parameters<typeof original>) => {
      calls += 1;
      if (calls === 2) await gate.promise;
      return original(...args);
    }) as unknown as typeof prisma.room.findUnique,
  );

  return { gate, calls: () => calls };
}

async function createQuickGame() {
  const host = await signInGuest();
  const player = await signInGuest();
  const room = await createRoom(host.userId, {
    name: "SSE 复核对局",
    maxPlayers: 2,
  });
  await joinRoom(room.code, player.userId);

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
  const payload = (await started.json()) as { data: { gameId: string } };
  return { host, player, room, gameId: payload.data.gameId };
}

async function createPersistentGameForTest() {
  const admin = await signUp(
    `p4-a3-admin-${crypto.randomUUID()}@example.test`,
    "A3 管理员",
  );
  await grantAdminWithTotp(admin.userId);
  const participants = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      signUp(
        `p4-a3-player-${index}-${crypto.randomUUID()}@example.test`,
        `A3 参与者${index + 1}`,
      ),
    ),
  );
  const game = await createPersistentGame({
    adminId: admin.userId,
    gameType: "persistent-fixture",
    participants: participants.map((participant) => ({
      userId: participant.userId,
    })),
    cycle: {
      totalDays: 3,
      submissionDurationMs: 3_600_000,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date().toISOString(),
    },
  });
  return { admin, participant: participants[0]!, gameId: game.gameId };
}

describe("P4-2 A3 SSE connect revalidation", () => {
  it("subscribes before revalidation and sends ready only after it passes", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "正常复核",
      maxPlayers: 2,
    });
    const gate = gateSecondSessionCheck();
    const reader = await openRoomStream(user.headers, room.code);

    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(gate.calls()).toBe(2);

    gate.gate.resolve();
    const text = await readUntil(reader, "event: ready");
    expect(text).toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("closes without ready when the session is revoked after subscribe", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "撤权竞态",
      maxPlayers: 2,
    });
    const gate = gateSecondSessionCheck();
    const reader = await openRoomStream(user.headers, room.code);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await prisma.session.deleteMany({ where: { userId: user.userId } });
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("closes without ready when the member leaves after subscribe", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "离房竞态",
      maxPlayers: 2,
    });
    const gate = gateSecondSessionCheck();
    const reader = await openRoomStream(user.headers, room.code);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await leaveRoom(room.code, user.userId);
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("closes without ready when the room closes after subscribe", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "关房竞态",
      maxPlayers: 2,
    });
    const gate = gateSecondSessionCheck();
    const reader = await openRoomStream(user.headers, room.code);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await closeRoom(room.code, user.userId);
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("sends ready + room.closed when terminal state is discovered at revalidation", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "复核终态",
      maxPlayers: 2,
    });
    const sessionGate = gateSecondSessionCheck();
    const roomGate = gateSecondRoomLookup();
    const reader = await openRoomStream(user.headers, room.code);

    await prisma.room.update({
      where: { code: room.code },
      data: { status: "CLOSED" },
    });
    roomGate.gate.resolve();
    sessionGate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).toContain("event: ready");
    expect(text).toContain("event: room.closed");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("closes without ready when membership disappears during revalidation", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "成员丢失",
      maxPlayers: 2,
    });
    const sessionGate = gateSecondSessionCheck();
    const roomGate = gateSecondRoomLookup();
    const reader = await openRoomStream(user.headers, room.code);

    await prisma.roomMember.deleteMany({
      where: { roomId: room.id, userId: user.userId },
    });
    roomGate.gate.resolve();
    sessionGate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("continues after a transient session query failure instead of treating it as revocation", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "DB 异常",
      maxPlayers: 2,
    });

    const original = auth.api.getSession.bind(auth.api);
    let calls = 0;
    vi.spyOn(auth.api, "getSession").mockImplementation(
      (async (...args: Parameters<typeof original>) => {
        calls += 1;
        if (calls >= 2) throw new Error("simulated database failure");
        return original(...args);
      }) as typeof auth.api.getSession,
    );

    const reader = await openRoomStream(user.headers, room.code);

    const text = await readUntil(reader, "event: ready");
    expect(text).toContain("event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("keeps the legacy terminal protocol for a room that is already closed", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId, {
      name: "已关房",
      maxPlayers: 2,
    });
    await closeRoom(room.code, user.userId);

    const reader = await openRoomStream(user.headers, room.code);
    const text = await readUntilDone(reader);
    expect(text).toContain("event: ready");
    expect(text).toContain("event: room.closed");
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("sends ready + game.updated(FINISHED) when a QUICK game finishes at revalidation", async () => {
    const { player, gameId } = await createQuickGame();
    const gate = gateSecondSessionCheck();
    const reader = await openGameStream(player.headers, gameId);

    await prisma.game.update({
      where: { id: gameId },
      data: { status: "FINISHED" },
    });
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).toContain("event: ready");
    expect(text).toContain("event: game.updated");
    expect(text).toContain('"status":"FINISHED"');
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });

  it("closes a QUICK game stream without ready when the player is removed during revalidation", async () => {
    const { player, gameId } = await createQuickGame();
    const gate = gateSecondSessionCheck();
    const reader = await openGameStream(player.headers, gameId);

    await prisma.gamePlayer.deleteMany({
      where: { gameId, userId: player.userId },
    });
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });

  it("covers the PERSISTENT game branch when the player is removed during revalidation", async () => {
    const { participant, gameId } = await createPersistentGameForTest();
    const gate = gateSecondSessionCheck();
    const reader = await openGameStream(participant.headers, gameId);

    await prisma.gamePlayer.deleteMany({
      where: { gameId, userId: participant.userId },
    });
    gate.gate.resolve();

    const text = await readUntilDone(reader);
    expect(text).not.toContain("event: ready");
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });
});
