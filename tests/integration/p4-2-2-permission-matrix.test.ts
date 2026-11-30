import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as createRoomRoute } from "@/app/api/rooms/route";
import { GET as getRoomRoute } from "@/app/api/rooms/[code]/route";
import { POST as joinRoomRoute } from "@/app/api/rooms/[code]/join/route";
import { POST as leaveRoomRoute } from "@/app/api/rooms/[code]/leave/route";
import { POST as closeRoomRoute } from "@/app/api/rooms/[code]/close/route";
import { POST as startGameRoute } from "@/app/api/rooms/[code]/start/route";
import { GET as listGamesRoute } from "@/app/api/games/route";
import { POST as gameActionRoute } from "@/app/api/games/[gameId]/actions/route";
import { GET as adminGamesRoute } from "@/app/api/admin/games/route";
import { POST as setUserStatusRoute } from "@/app/api/admin/users/[id]/status/route";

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

async function signUp(email: string, name = "权限测试用户") {
  const response = await auth.api.signUpEmail({
    body: { email, password: "CorrectHorseBattery9!", name },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

async function signUpAdmin() {
  const admin = await signUp(
    `p4-2-2-admin-${crypto.randomUUID()}@example.test`,
    "权限管理员",
  );
  await grantAdminWithTotp(admin.userId);
  return admin;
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
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

async function createRoom(headers: Headers, maxPlayers = 2) {
  const response = await createRoomRoute(
    request("/api/rooms", {
      method: "POST",
      headers,
      body: { name: "P4-2-2 房间", maxPlayers },
    }),
  );
  const payload = (await response.json()) as {
    data: { room: { code: string; hostId: string } };
    error?: { code?: string };
  };
  return { response, room: payload.data.room };
}

async function joinRoom(headers: Headers, code: string) {
  return joinRoomRoute(
    request(`/api/rooms/${code}/join`, { method: "POST", headers }),
    { params: Promise.resolve({ code }) },
  );
}

async function startGame(headers: Headers, code: string) {
  const response = await startGameRoute(
    request(`/api/rooms/${code}/start`, {
      method: "POST",
      headers,
      body: {
        gameType: "engine-fixture",
        config: { roundsPerPlayer: 1 },
      },
    }),
    { params: Promise.resolve({ code }) },
  );
  const payload = (await response.json()) as {
    data?: { gameId: string };
    error?: { code?: string };
  };
  return { response, gameId: payload.data?.gameId as string };
}

describe("P4-2.2 permission matrix gaps", () => {
  it("returns 401 on representative protected routes without a session", async () => {
    const noSession = new Headers();

    const create = await createRoomRoute(
      request("/api/rooms", {
        method: "POST",
        headers: noSession,
        body: { name: "未登录", maxPlayers: 2 },
      }),
    );
    expect(create.status).toBe(401);

    const view = await getRoomRoute(
      request("/api/rooms/ABCDEFGH", { headers: noSession }),
      { params: Promise.resolve({ code: "ABCDEFGH" }) },
    );
    expect(view.status).toBe(401);

    const list = await listGamesRoute(
      request("/api/games", { headers: noSession }),
    );
    expect(list.status).toBe(401);

    const admin = await adminGamesRoute(
      request("/api/admin/games", { headers: noSession }),
    );
    expect(admin.status).toBe(401);
  });

  it("revokes an existing session and writes audit when an admin suspends a user", async () => {
    const admin = await signUpAdmin();
    const target = await signUp(
      `p4-2-2-target-${crypto.randomUUID()}@example.test`,
      "被暂停用户",
    );

    expect(
      await prisma.session.count({ where: { userId: target.userId } }),
    ).toBeGreaterThan(0);

    const response = await setUserStatusRoute(
      request(`/api/admin/users/${target.userId}/status`, {
        method: "POST",
        headers: admin.headers,
        body: { status: "SUSPENDED" },
      }),
      { params: Promise.resolve({ id: target.userId }) },
    );
    expect(response.status).toBe(200);

    expect(
      await prisma.session.count({ where: { userId: target.userId } }),
    ).toBe(0);

    const oldSession = await listGamesRoute(
      request("/api/games", { headers: target.headers }),
    );
    expect(oldSession.status).toBe(401);

    const audit = await prisma.adminAuditLog.findFirst({
      where: {
        actorId: admin.userId,
        action: "USER_STATUS_CHANGED",
        targetId: target.userId,
      },
    });
    expect(audit).not.toBeNull();
  });

  it("makes the old host lose close permission after host transfer", async () => {
    const host = await signInGuest();
    const member = await signInGuest();
    const { room } = await createRoom(host.headers);

    expect((await joinRoom(member.headers, room.code)).status).toBe(200);

    const leave = await leaveRoomRoute(
      request(`/api/rooms/${room.code}/leave`, {
        method: "POST",
        headers: host.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(leave.status).toBe(200);

    const stored = await prisma.room.findUniqueOrThrow({
      where: { code: room.code },
    });
    expect(stored.hostId).toBe(member.userId);

    const oldHostClose = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: host.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(oldHostClose.status).toBe(403);

    const newHostClose = await closeRoomRoute(
      request(`/api/rooms/${room.code}/close`, {
        method: "POST",
        headers: member.headers,
      }),
      { params: Promise.resolve({ code: room.code }) },
    );
    expect(newHostClose.status).toBe(200);
  });

  it("rejects quick-game actions from a non-player", async () => {
    const host = await signInGuest();
    const player = await signInGuest();
    const outsider = await signInGuest();
    const { room } = await createRoom(host.headers);

    expect((await joinRoom(player.headers, room.code)).status).toBe(200);
    const started = await startGame(host.headers, room.code);
    expect(started.response.status).toBe(200);

    const action = await gameActionRoute(
      request(`/api/games/${started.gameId}/actions`, {
        method: "POST",
        headers: outsider.headers,
        body: {
          actionId: "outsider-action",
          type: "add",
          payload: { amount: 1 },
        },
      }),
      { params: Promise.resolve({ gameId: started.gameId }) },
    );
    expect(action.status).toBe(403);
  });
});
