import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { gameHub, type GameEvent } from "@/platform/realtime/game-hub";
import { createPersistentGame } from "@/platform/persistent/create-game";
import {
  getPersistentPlayerView,
  getPersistentPublicHistory,
  getPersistentGameMode,
} from "@/platform/persistent/player-view";
import {
  getCurrentDay,
  pauseOpenDay,
  resumeOpenDay,
} from "@/platform/persistent/day-service";
import { submitPersistent } from "@/platform/persistent/submission-service";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { GET as gameViewRoute } from "@/app/api/games/[gameId]/route";
import { GET as historyRoute } from "@/app/api/games/[gameId]/history/route";
import {
  GET as submissionHistoryRoute,
  POST as submitRoute,
} from "@/app/api/games/[gameId]/submissions/route";
import { GET as adminGameViewRoute } from "@/app/api/admin/games/[gameId]/route";
import { POST as pauseRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const OPEN_AT = 1_700_000_000_000;
const DURATION = 60_000;

function cookieHeaders(response: Response): Headers {
  const cookies = response.headers.getSetCookie();
  return new Headers({
    cookie: cookies
      .map((cookie) => cookie.split(";")[0])
      .filter(Boolean)
      .join("; "),
  });
}

async function signUp(email: string, name: string) {
  const response = await auth.api.signUpEmail({
    body: { email, password: "CorrectHorseBattery9!", name },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session!.user.id };
}

async function signUpAdmin() {
  const admin = await signUp(
    `p3-sec-admin-${crypto.randomUUID()}@example.test`,
    "安全管理员",
  );
  await grantAdminWithTotp(admin.userId);
  return admin;
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  return { headers: cookieHeaders(response) };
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

async function createGameFor(
  adminId: string,
  participantIds: string[],
  overrides: Record<string, unknown> = {},
) {
  return createPersistentGame({
    adminId,
    gameType: "persistent-fixture",
    participants: participantIds.map((userId) => ({ userId })),
    cycle: {
      totalDays: 3,
      submissionDurationMs: DURATION,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date(OPEN_AT).toISOString(),
    },
    now: OPEN_AT,
    ...overrides,
  });
}

async function createLiveGameFor(
  adminId: string,
  participantIds: string[],
) {
  const now = Date.now();
  return createPersistentGame({
    adminId,
    gameType: "persistent-fixture",
    participants: participantIds.map((userId) => ({ userId })),
    cycle: {
      totalDays: 3,
      submissionDurationMs: 3_600_000,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date(now).toISOString(),
    },
    now,
  });
}

describe("P3-2-5 end-to-end security acceptance", () => {
  it("enforces the participant/admin/guest permission matrix", async () => {
    const admin = await signUpAdmin();
    const participant = await signUp(
      `p3-sec-participant-${crypto.randomUUID()}@example.test`,
      "安全参与者",
    );
    const extras = await Promise.all(
      Array.from({ length: 3 }, (_, index) =>
        signUp(
          `p3-sec-extra-${index}-${crypto.randomUUID()}@example.test`,
          `安全玩家${index + 1}`,
        ),
      ),
    );
    const game = await createLiveGameFor(admin.userId, [
      participant.userId,
      ...extras.map((user) => user.userId),
    ]);
    const guest = await signInGuest();

    const view = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: participant.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(view.status).toBe(200);

    const adminView = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: admin.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(adminView.status).toBe(404);

    const guestView = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: guest.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(guestView.status).toBe(403);

    const submitBody = {
      dayNumber: 1,
      requestId: "matrix-submit",
      expectedRevision: 0,
      payload: { value: 3 },
    };
    expect(
      (
        await submitRoute(
          request(`/api/games/${game.gameId}/submissions`, {
            method: "POST",
            headers: participant.headers,
            body: submitBody,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await submitRoute(
          request(`/api/games/${game.gameId}/submissions`, {
            method: "POST",
            headers: admin.headers,
            body: { ...submitBody, requestId: "matrix-admin" },
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await submitRoute(
          request(`/api/games/${game.gameId}/submissions`, {
            method: "POST",
            headers: guest.headers,
            body: { ...submitBody, requestId: "matrix-guest" },
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await submissionHistoryRoute(
          request(`/api/games/${game.gameId}/submissions?dayNumber=1`, {
            headers: participant.headers,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await historyRoute(
          request(`/api/games/${game.gameId}/history`, {
            headers: admin.headers,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await submissionHistoryRoute(
          request(`/api/games/${game.gameId}/submissions?dayNumber=1`, {
            headers: guest.headers,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(403);

    expect(
      (
        await adminGameViewRoute(
          request(`/api/admin/games/${game.gameId}`, {
            headers: admin.headers,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await adminGameViewRoute(
          request(`/api/admin/games/${game.gameId}`, {
            headers: guest.headers,
          }),
          { params: Promise.resolve({ gameId: game.gameId }) },
        )
      ).status,
    ).toBe(403);

    const resume = await pauseRoute(
      request(`/api/admin/games/${game.gameId}/days/1/pause`, {
        method: "POST",
        headers: participant.headers,
      }),
      { params: Promise.resolve({ gameId: game.gameId, dayNumber: "1" }) },
    );
    expect(resume.status).toBe(403);
  });

  it("keeps admin participant views separated from admin public view", async () => {
    const admin = await signUpAdmin();
    const others = await Promise.all(
      Array.from({ length: 3 }, (_, index) =>
        signUp(
          `p3-sec-admin-participant-${index}-${crypto.randomUUID()}@example.test`,
          `管理员同桌${index + 1}`,
        ),
      ),
    );
    const game = await createLiveGameFor(admin.userId, [
      admin.userId,
      ...others.map((user) => user.userId),
    ]);

    const playerView = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: admin.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(playerView.status).toBe(200);
    const playerPayload = (await playerView.json()) as {
      data: { game: { mode: string; ownSubmission: unknown } };
    };
    expect(playerPayload.data.game.mode).toBe("PERSISTENT");

    const adminView = await adminGameViewRoute(
      request(`/api/admin/games/${game.gameId}`, { headers: admin.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(adminView.status).toBe(200);
    const adminPayload = (await adminView.text());
    expect(adminPayload).not.toContain('"state"');
    expect(adminPayload).not.toContain('"submissionId"');
    expect(adminPayload).not.toContain('"revisionId"');
  });

  it("does not leak state, snapshots, other submissions, or IDs", async () => {
    const admin = await createTestUser({
      email: `p3-sec-leak-admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const players = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-sec-leak-player-${index}-${crypto.randomUUID()}@example.test`,
          name: `泄漏玩家${index + 1}`,
        }),
      ),
    );
    const game = await createGameFor(
      admin.id,
      players.map((player) => player.id),
    );
    await submitPersistent({
      gameId: game.gameId,
      userId: players[0]!.id,
      dayNumber: 1,
      requestId: "leak-self",
      expectedRevision: 0,
      payload: { value: 4 },
      now: OPEN_AT + 1_000,
    });
    const other = await submitPersistent({
      gameId: game.gameId,
      userId: players[1]!.id,
      dayNumber: 1,
      requestId: "leak-other",
      expectedRevision: 0,
      payload: { value: 9 },
      now: OPEN_AT + 1_000,
    });

    const own = await getPersistentPlayerView(game.gameId, players[0]!.id);
    const serialized = JSON.stringify(own);
    expect(serialized).not.toContain("Game.state");
    expect(serialized).not.toContain('"state"');
    expect(serialized).not.toContain('"snapshots"');
    expect(serialized).not.toContain('"submissions"');
    expect(serialized).not.toContain(other.submissionId);
    expect(serialized).not.toContain(other.revisionId);
    expect(serialized).not.toContain('"value":9');
    expect(serialized).not.toContain('"value": 9');
    expect(own.aggregate).toEqual({ submittedCount: 2, participantCount: 4 });

    const adminView = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { state: true },
    });
    expect(adminView.state).toBeTruthy();
    const history = await getPersistentPublicHistory({
      gameId: game.gameId,
      userId: players[0]!.id,
    });
    expect(history.days).toEqual([]);
    expect(JSON.stringify(history)).not.toContain("snapshots");
  });

  it("enforces exact time and current-Day boundaries", async () => {
    const admin = await createTestUser({
      email: `p3-sec-time-admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const players = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-sec-time-player-${index}-${crypto.randomUUID()}@example.test`,
        }),
      ),
    );
    const game = await createGameFor(
      admin.id,
      players.map((player) => player.id),
    );
    const actor = players[0]!;
    const submit = (requestId: string, now: number) =>
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId,
        expectedRevision: 0,
        payload: { value: 1 },
        now,
      });

    await expect(submit("at-open", OPEN_AT)).resolves.toBeDefined();
    await expect(submit("at-close", OPEN_AT + DURATION)).rejects.toMatchObject({
      code: "SUBMISSION_CLOSED",
    });

    await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 10_000,
    });
    await expect(
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId: "paused",
        expectedRevision: 1,
        payload: { value: 2 },
        now: OPEN_AT + 11_000,
      }),
    ).rejects.toMatchObject({ code: "DAY_PAUSED" });
    await resumeOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 20_000,
    });
    await expect(
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId: "after-resume",
        expectedRevision: 1,
        payload: { value: 2 },
        now: OPEN_AT + 69_999,
      }),
    ).resolves.toBeDefined();

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    await prisma.gameDay.update({
      where: { id: day.id },
      data: { status: "SETTLED" },
    });
    await expect(getCurrentDay(game.gameId)).rejects.toMatchObject({
      code: "CURRENT_DAY_MISSING",
    });
    const next = await prisma.gameDay.create({
      data: {
        gameId: game.gameId,
        dayNumber: 2,
        status: "OPEN",
        opensAt: new Date(OPEN_AT + 100_000),
        closesAt: new Date(OPEN_AT + 100_000 + DURATION),
      },
    });
    expect((await getCurrentDay(game.gameId)).id).toBe(next.id);

    await expect(
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId: "old-day",
        expectedRevision: 2,
        payload: { value: 3 },
        now: OPEN_AT + 100_001,
      }),
    ).rejects.toMatchObject({ code: "DAY_NOT_CURRENT" });

    await prisma.gameDay.update({
      where: { id: next.id },
      data: { voidedAt: new Date() },
    });
    await expect(getCurrentDay(game.gameId)).rejects.toMatchObject({
      code: "CURRENT_DAY_MISSING",
    });
  });

  it("does not publish SSE on failed submissions and keeps pause/audit atomic", async () => {
    const admin = await createTestUser({
      email: `p3-sec-sse-admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const players = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-sec-sse-player-${index}-${crypto.randomUUID()}@example.test`,
        }),
      ),
    );
    const game = await createGameFor(
      admin.id,
      players.map((player) => player.id),
    );
    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, "test", "test-session", (event) => {
      events.push(event);
    });

    await expect(
      submitPersistent({
        gameId: game.gameId,
        userId: players[0]!.id,
        dayNumber: 1,
        requestId: "stale",
        expectedRevision: 2,
        payload: { value: 3 },
        now: OPEN_AT + 1_000,
      }),
    ).rejects.toMatchObject({ code: "SUBMISSION_CONFLICT" });
    expect(events).toHaveLength(0);

    await submitPersistent({
      gameId: game.gameId,
      userId: players[0]!.id,
      dayNumber: 1,
      requestId: "sse-ok",
      expectedRevision: 0,
      payload: { value: 3 },
      now: OPEN_AT + 1_000,
    });
    expect(events.some((event) => event.type === "submission.progress")).toBe(true);
    unsubscribe();

    const pauseResults = await Promise.allSettled([
      pauseOpenDay({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        now: OPEN_AT + 10_000,
      }),
      pauseOpenDay({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        now: OPEN_AT + 10_000,
      }),
    ]);
    expect(pauseResults.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "DAY_PAUSED", targetType: "GameDay" },
      }),
    ).toBe(1);
  });

  it("keeps quick mode dispatch and non-player behavior compatible", async () => {
    const hostResponse = await auth.api.signInAnonymous({ asResponse: true });
    const hostHeaders = cookieHeaders(hostResponse);
    const hostSession = await auth.api.getSession({ headers: hostHeaders });
    const guest = await signInGuest();
    const roomResponse = await import("@/platform/rooms/service");
    const room = await roomResponse.createRoom(hostSession!.user.id, {
      name: "P3-2-5 快速兼容房",
      maxPlayers: 2,
    });
    const guestSession = await auth.api.getSession({ headers: guest.headers });
    await roomResponse.joinRoom(room.code, guestSession!.user.id);
    const started = await import("@/platform/engine/start-game");
    const game = await started.startRoomGame({
      roomCode: room.code,
      hostUserId: hostSession!.user.id,
      gameType: "engine-fixture",
    });

    const hostView = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: hostHeaders }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(hostView.status).toBe(200);
    const payload = (await hostView.json()) as {
      data: { game: { mode: string; day?: unknown } };
    };
    expect(payload.data.game.mode).toBe("QUICK");
    expect(payload.data.game).not.toHaveProperty("day");

    const outsider = await signInGuest();
    const outsiderView = await gameViewRoute(
      request(`/api/games/${game.gameId}`, { headers: outsider.headers }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(outsiderView.status).toBe(403);
    expect(await getPersistentGameMode(game.gameId)).toBe("QUICK");
  });
});
