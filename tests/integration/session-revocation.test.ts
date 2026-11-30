import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import {
  revokeUserSessions,
} from "@/platform/auth/session-revocation";
import { revokeOtherAdminSessions } from "@/platform/auth/totp";
import { prisma } from "@/platform/db/client";
import { roomHub } from "@/platform/realtime/room-hub";
import { gameHub } from "@/platform/realtime/game-hub";
import { POST as logoutAllRoute } from "@/app/api/auth/logout-all/route";
import { POST as revokeUserSessionsRoute } from "@/app/api/admin/users/[id]/sessions/revoke/route";
import { POST as revokeAllSessionsRoute } from "@/app/api/admin/security/revoke-all-sessions/route";
import { GET as roomStreamRoute } from "@/app/api/rooms/[code]/stream/route";
import { GET as gameStreamRoute } from "@/app/api/games/[gameId]/stream/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import {
  createRoom as createRoomService,
  joinRoom as joinRoomService,
  type RoomView,
} from "@/platform/rooms/service";
import { resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";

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
  return {
    headers,
    userId: session?.user?.id as string,
    sessionId: session?.session?.id as string,
  };
}

async function signUpAdmin() {
  const email = `session-revocation-admin-${crypto.randomUUID()}@example.test`;
  const password = "CorrectHorseBattery9!";
  const response = await auth.api.signUpEmail({
    body: { email, password, name: "撤销测试管理员" },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session?.user?.id as string);
  return {
    headers,
    userId: session?.user?.id as string,
    sessionId: session?.session?.id as string,
  };
}

async function createAdminWithTwoSessions() {
  const email = `session-revocation-two-${crypto.randomUUID()}@example.test`;
  const password = "CorrectHorseBattery9!";
  const firstResponse = await auth.api.signUpEmail({
    body: { email, password, name: "双 Session 管理员" },
    asResponse: true,
  });
  const firstHeaders = cookieHeaders(firstResponse);

  const secondResponse = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const secondHeaders = cookieHeaders(secondResponse);

  const firstSession = await auth.api.getSession({ headers: firstHeaders });
  const secondSession = await auth.api.getSession({ headers: secondHeaders });
  const userId = firstSession?.user?.id as string;
  const keepToken = secondSession?.session?.token as string;

  await grantAdminWithTotp(userId);

  return {
    firstHeaders,
    secondHeaders,
    userId,
    firstSessionId: firstSession?.session?.id as string,
    secondSessionId: secondSession?.session?.id as string,
    keepToken,
  };
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
  },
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

async function createRoom(userId: string): Promise<RoomView> {
  return createRoomService(userId, {
    name: "Session 撤销测试",
    maxPlayers: 2,
  });
}

async function openRoomStream(headers: Headers, code: string) {
  const response = await roomStreamRoute(
    request(`/api/rooms/${code}/stream`, { headers }),
    { params: Promise.resolve({ code }) },
  );
  expect(response.status).toBe(200);
  expect(response.body).not.toBeNull();
  return { response, reader: response.body!.getReader() };
}

async function openGameStream(headers: Headers, gameId: string) {
  const response = await gameStreamRoute(
    request(`/api/games/${gameId}/stream`, { headers }),
    { params: Promise.resolve({ gameId }) },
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

describe("session revocation service entries", () => {
  it("logout-all closes the user's room and game SSE and keeps the response shape", async () => {
    const user = await signInGuest();
    const partner = await signInGuest();
    const room = await createRoom(user.userId);
    await joinRoomService(room.code, partner.userId);

    const started = await startGameRoute(
      request(`/api/rooms/${room.code}/start`, {
        method: "POST",
        headers: user.headers,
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

    const roomStream = await openRoomStream(user.headers, room.code);
    const gameStream = await openGameStream(user.headers, gameId);
    await readUntil(roomStream.reader, "event: ready");
    await readUntil(gameStream.reader, "event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(gameHub.roomConnectionCount(gameId)).toBe(1);

    const response = await logoutAllRoute(
      request("/api/auth/logout-all", {
        method: "POST",
        headers: user.headers,
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { revokedSessions: 1 },
    });

    await readUntilDone(roomStream.reader);
    await readUntilDone(gameStream.reader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);

    const roomReconnect = await roomStreamRoute(
      request(`/api/rooms/${room.code}/stream`, { headers: user.headers }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(roomReconnect.status).toBe(401);
    const gameReconnect = await gameStreamRoute(
      request(`/api/games/${gameId}/stream`, { headers: user.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(gameReconnect.status).toBe(401);
  });

  it("admin user-session revoke closes only the target's SSE and keeps other users connected", async () => {
    const admin = await signUpAdmin();
    const target = await signInGuest();
    const other = await signInGuest();
    const targetRoom = await createRoom(target.userId);
    const otherRoom = await createRoom(other.userId);
    const targetStream = await openRoomStream(target.headers, targetRoom.code);
    const otherStream = await openRoomStream(other.headers, otherRoom.code);
    await readUntil(targetStream.reader, "event: ready");
    await readUntil(otherStream.reader, "event: ready");

    const response = await revokeUserSessionsRoute(
      request(`/api/admin/users/${target.userId}/sessions/revoke`, {
        method: "POST",
        headers: admin.headers,
      }),
      { params: Promise.resolve({ id: target.userId }) },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { userId: target.userId, revokedSessions: 1 },
    });

    await readUntilDone(targetStream.reader);
    expect(roomHub.roomConnectionCount(targetRoom.code)).toBe(0);
    expect(roomHub.roomConnectionCount(otherRoom.code)).toBe(1);

    roomHub.publish(otherRoom.code, {
      type: "room.updated",
      data: { code: otherRoom.code, version: 2 },
    });
    const otherText = await readUntil(otherStream.reader, "event: room.updated");
    expect(otherText).toContain("event: room.updated");
    await otherStream.reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(otherRoom.code)).toBe(0);

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "USER_SESSIONS_REVOKED" },
    });
    expect(audit.actorId).toBe(admin.userId);
    expect(audit.targetId).toBe(target.userId);
    expect(audit.detail).toEqual({ revokedSessions: 1 });
  });

  it("revoke-all-sessions closes every SSE, deletes every session, and writes one audit", async () => {
    const admin = await signUpAdmin();
    const guestA = await signInGuest();
    const guestB = await signInGuest();
    const adminRoom = await createRoom(admin.userId);
    const roomA = await createRoom(guestA.userId);
    const roomB = await createRoom(guestB.userId);
    const adminStream = await openRoomStream(admin.headers, adminRoom.code);
    const streamA = await openRoomStream(guestA.headers, roomA.code);
    const streamB = await openRoomStream(guestB.headers, roomB.code);
    await readUntil(adminStream.reader, "event: ready");
    await readUntil(streamA.reader, "event: ready");
    await readUntil(streamB.reader, "event: ready");

    const sessionsBefore = await prisma.session.count();
    expect(sessionsBefore).toBeGreaterThanOrEqual(3);

    const response = await revokeAllSessionsRoute(
      request("/api/admin/security/revoke-all-sessions", {
        method: "POST",
        headers: admin.headers,
        body: { confirm: true },
      }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      data: { revokedSessions: sessionsBefore },
    });

    await readUntilDone(adminStream.reader);
    await readUntilDone(streamA.reader);
    await readUntilDone(streamB.reader);
    expect(roomHub.roomConnectionCount(adminRoom.code)).toBe(0);
    expect(roomHub.roomConnectionCount(roomA.code)).toBe(0);
    expect(roomHub.roomConnectionCount(roomB.code)).toBe(0);
    expect(await prisma.session.count()).toBe(0);

    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "ALL_SESSIONS_REVOKED" },
    });
    expect(audit.actorId).toBe(admin.userId);
    expect(audit.targetType).toBe("Session");
    expect(audit.detail).toEqual({ revokedSessions: sessionsBefore });
  });

  it("TOTP revoke-other-sessions keeps the new session's SSE and closes the old one", async () => {
    const admin = await createAdminWithTwoSessions();
    const room = await createRoom(admin.userId);
    const oldStream = await openRoomStream(admin.firstHeaders, room.code);
    const keptStream = await openRoomStream(admin.secondHeaders, room.code);
    await readUntil(oldStream.reader, "event: ready");
    await readUntil(keptStream.reader, "event: ready");
    expect(roomHub.roomConnectionCount(room.code)).toBe(2);

    await revokeOtherAdminSessions(admin.userId, admin.keepToken);

    await readUntilDone(oldStream.reader);
    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(await prisma.session.count({ where: { userId: admin.userId } })).toBe(1);

    const oldReconnect = await roomStreamRoute(
      request(`/api/rooms/${room.code}/stream`, { headers: admin.firstHeaders }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(oldReconnect.status).toBe(401);

    roomHub.publish(room.code, {
      type: "room.updated",
      data: { code: room.code, version: 2 },
    });
    const keptText = await readUntil(keptStream.reader, "event: room.updated");
    expect(keptText).toContain("event: room.updated");
    await keptStream.reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(roomHub.roomConnectionCount(room.code)).toBe(0);
  });

  it("does not disconnect when the revocation transaction fails", async () => {
    const user = await signInGuest();
    const room = await createRoom(user.userId);
    const { reader } = await openRoomStream(user.headers, room.code);
    await readUntil(reader, "event: ready");

    const transaction = vi
      .spyOn(prisma, "$transaction")
      .mockRejectedValueOnce(new Error("forced transaction failure"));
    await expect(
      revokeUserSessions({ userId: user.userId }),
    ).rejects.toThrow("forced transaction failure");
    transaction.mockRestore();

    expect(roomHub.roomConnectionCount(room.code)).toBe(1);
    expect(await prisma.session.count({ where: { userId: user.userId } })).toBe(1);

    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  it("disconnects both room and game listeners for the revoked session ids", async () => {
    const user = await signInGuest();
    const closed: string[] = [];
    roomHub.subscribe(
      "REVOKE-SERVICE-ROOM",
      user.userId,
      user.sessionId,
      () => undefined,
      () => closed.push("room"),
    );
    gameHub.subscribe(
      "REVOKE-SERVICE-GAME",
      user.userId,
      user.sessionId,
      () => undefined,
      () => closed.push("game"),
    );

    const result = await revokeUserSessions({ userId: user.userId });

    expect(result.revokedSessions).toBe(1);
    expect(result.sessionIds).toEqual([user.sessionId]);
    expect(closed.sort()).toEqual(["game", "room"]);
    expect(roomHub.roomConnectionCount("REVOKE-SERVICE-ROOM")).toBe(0);
    expect(gameHub.roomConnectionCount("REVOKE-SERVICE-GAME")).toBe(0);
  });
});
