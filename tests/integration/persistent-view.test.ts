import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { gameHub } from "@/platform/realtime/game-hub";
import { createPersistentGame } from "@/platform/persistent/create-game";
import {
  getPersistentPlayerView,
  getPersistentPublicHistory,
} from "@/platform/persistent/player-view";
import { submitPersistent } from "@/platform/persistent/submission-service";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as createAdminGameRoute } from "@/app/api/admin/games/route";
import { GET as gameViewRoute } from "@/app/api/games/[gameId]/route";
import { GET as historyRoute } from "@/app/api/games/[gameId]/history/route";
import { GET as streamRoute } from "@/app/api/games/[gameId]/stream/route";
import { POST as pauseRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route";
import { POST as resumeRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/resume/route";
import { POST as submitRoute } from "@/app/api/games/[gameId]/submissions/route";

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
    `p3-view-admin-${crypto.randomUUID()}@example.test`,
    "视图管理员",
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

async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  needle: string,
  timeoutMs = 4000,
): Promise<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const timeout = new Promise<never>((_, reject) =>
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
  throw new Error(`stream ended before ${needle}: ${buffer.slice(0, 300)}`);
}

async function createRouteGame() {
  const admin = await signUpAdmin();
  const participant = await signUp(
    `p3-view-player-${crypto.randomUUID()}@example.test`,
    "视图玩家",
  );
  const others = await Promise.all(
    Array.from({ length: 3 }, (_, index) =>
      createTestUser({
        email: `p3-view-extra-${index}-${crypto.randomUUID()}@example.test`,
      }),
    ),
  );
  const now = Date.now();
  const response = await createAdminGameRoute(
    request("/api/admin/games", {
      method: "POST",
      headers: admin.headers,
      body: {
        gameType: "persistent-fixture",
        participants: [
          { userId: participant.userId },
          ...others.map((user) => ({ userId: user.id })),
        ],
        cycle: {
          totalDays: 3,
          submissionDurationMs: 3_600_000,
          timezone: "Asia/Shanghai",
          firstDayOpensAt: new Date(now).toISOString(),
        },
      },
    }),
  );
  expect(response.status).toBe(200);
  const payload = (await response.json()) as {
    data: { game: { gameId: string } };
  };
  return { admin, participant, others, gameId: payload.data.game.gameId };
}

describe("P3-2-4 persistent view and SSE", () => {
  it("returns only the viewer's projection and public aggregate", async () => {
    const admin = await createTestUser({
      email: `p3-view-host-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const players = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-view-host-player-${index}-${crypto.randomUUID()}@example.test`,
          name: `投影玩家${index + 1}`,
        }),
      ),
    );
    const game = await createPersistentGame({
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: players.map((user) => ({ userId: user.id })),
      cycle: {
        totalDays: 3,
        submissionDurationMs: 3_600_000,
        timezone: "Asia/Shanghai",
        firstDayOpensAt: new Date(Date.now()).toISOString(),
      },
    });
    await submitPersistent({
      gameId: game.gameId,
      userId: players[0]!.id,
      dayNumber: 1,
      requestId: "view-submit-1",
      expectedRevision: 0,
      payload: { value: 4 },
    });

    const first = await getPersistentPlayerView(game.gameId, players[0]!.id);
    const second = await getPersistentPlayerView(game.gameId, players[1]!.id);
    expect(first.aggregate).toEqual({ submittedCount: 1, participantCount: 4 });
    expect(second.aggregate).toEqual({ submittedCount: 1, participantCount: 4 });
    expect(first.ownSubmission?.revision).toBe(1);
    expect(second.ownSubmission).toBeNull();
    expect(first).not.toHaveProperty("state");
    expect(first).not.toHaveProperty("submissions");
    expect(first).not.toHaveProperty("snapshots");
    expect(first.view).not.toHaveProperty("hands");

    await expect(
      getPersistentPlayerView(game.gameId, players[0]!.id),
    ).resolves.toBeDefined();
    const outsider = await createTestUser({
      email: `p3-view-outsider-${crypto.randomUUID()}@example.test`,
    });
    await expect(
      getPersistentPlayerView(game.gameId, outsider.id),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns empty public history until a settlement report exists", async () => {
    const admin = await createTestUser({
      email: `p3-history-host-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const players = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-history-player-${index}-${crypto.randomUUID()}@example.test`,
        }),
      ),
    );
    const game = await createPersistentGame({
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: players.map((user) => ({ userId: user.id })),
    });
    const history = await getPersistentPublicHistory({
      gameId: game.gameId,
      userId: players[0]!.id,
    });
    expect(history.days).toEqual([]);
    await expect(
      getPersistentPublicHistory({
        gameId: game.gameId,
        userId: admin.id,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("returns persistent view/history to participants and 404/403 to others", async () => {
    const { participant, others, gameId } = await createRouteGame();
    const outsider = await signUp(
      `p3-view-route-outsider-${crypto.randomUUID()}@example.test`,
      "视图路人",
    );
    const guestResponse = await auth.api.signInAnonymous({ asResponse: true });

    const viewResponse = await gameViewRoute(
      request(`/api/games/${gameId}`, { headers: participant.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(viewResponse.status).toBe(200);
    const view = (await viewResponse.json()) as {
      data: {
        game: {
          mode: string;
          aggregate: { submittedCount: number; participantCount: number };
          ownSubmission: unknown;
          view: unknown;
        };
      };
    };
    expect(view.data.game.mode).toBe("PERSISTENT");
    expect(view.data.game.aggregate).toEqual({
      submittedCount: 0,
      participantCount: 4,
    });
    expect(view.data.game.ownSubmission).toBeNull();
    expect(view.data.game.view).not.toHaveProperty("hands");

    const historyResponse = await historyRoute(
      request(`/api/games/${gameId}/history`, {
        headers: participant.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(historyResponse.status).toBe(200);
    const history = (await historyResponse.json()) as {
      data: { history: { days: unknown[] } };
    };
    expect(history.data.history.days).toEqual([]);

    const outsiderView = await gameViewRoute(
      request(`/api/games/${gameId}`, { headers: outsider.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(outsiderView.status).toBe(404);
    const outsiderHistory = await historyRoute(
      request(`/api/games/${gameId}/history`, { headers: outsider.headers }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(outsiderHistory.status).toBe(404);

    const guestHeaders = cookieHeaders(guestResponse);
    const guestView = await gameViewRoute(
      request(`/api/games/${gameId}`, { headers: guestHeaders }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(guestView.status).toBe(403);
    expect(others).toHaveLength(3);
  });

  it("sends day.updated/submission.progress signals without secrets and cleans up", async () => {
    const { admin, participant, gameId } = await createRouteGame();
    const stream = await streamRoute(
      request(`/api/games/${gameId}/stream`, {
        headers: participant.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(stream.status).toBe(200);
    const reader = stream.body?.getReader();
    expect(reader).toBeDefined();
    const ready = await readUntil(reader!, "event: ready");
    expect(ready).toContain('"mode":"PERSISTENT"');

    const pause = await pauseRoute(
      request(`/api/admin/games/${gameId}/days/1/pause`, {
        method: "POST",
        headers: admin.headers,
      }),
      { params: Promise.resolve({ gameId, dayNumber: "1" }) },
    );
    expect(pause.status).toBe(200);
    const dayEvent = await readUntil(reader!, "event: day.updated");
    expect(dayEvent).toContain("PAUSED");

    const resume = await resumeRoute(
      request(`/api/admin/games/${gameId}/days/1/resume`, {
        method: "POST",
        headers: admin.headers,
      }),
      { params: Promise.resolve({ gameId, dayNumber: "1" }) },
    );
    expect(resume.status).toBe(200);
    await readUntil(reader!, "event: day.updated");

    const submit = await submitRoute(
      request(`/api/games/${gameId}/submissions`, {
        method: "POST",
        headers: participant.headers,
        body: {
          dayNumber: 1,
          requestId: "view-sse-submit",
          expectedRevision: 0,
          payload: { value: 6 },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(submit.status).toBe(200);
    const progress = await readUntil(reader!, "event: submission.progress");
    expect(progress).toContain('"submittedCount":1');
    expect(progress).not.toContain("submissionId");
    expect(progress).not.toContain("revisionId");
    expect(progress).not.toContain("payload");

    await reader!.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(gameHub.roomConnectionCount(gameId)).toBe(0);
  });

  it("keeps quick game ready/SSE behavior compatible", async () => {
    const guestResponse = await auth.api.signInAnonymous({ asResponse: true });
    const guestHeaders = cookieHeaders(guestResponse);
    const guestSession = await auth.api.getSession({ headers: guestHeaders });
    const guestId = guestSession!.user.id;
    const second = await createTestUser({
      email: `p3-quick-player-${crypto.randomUUID()}@example.test`,
    });

    const roomResponse = await import("@/platform/rooms/service");
    const room = await roomResponse.createRoom(guestId, {
      name: "视图兼容房",
      maxPlayers: 2,
    });
    await roomResponse.joinRoom(room.code, second.id);
    const started = await import("@/platform/engine/start-game");
    const game = await started.startRoomGame({
      roomCode: room.code,
      hostUserId: guestId,
      gameType: "engine-fixture",
    });
    const quickStream = await streamRoute(
      request(`/api/games/${game.gameId}/stream`, { headers: guestHeaders }),
      { params: Promise.resolve({ gameId: game.gameId }) },
    );
    expect(quickStream.status).toBe(200);
    const reader = quickStream.body?.getReader();
    const ready = await readUntil(reader!, "event: ready");
    expect(ready).toContain('"status":"ACTIVE"');
    expect(ready).toContain('"finished":false');
    expect(ready).not.toContain('"mode":"PERSISTENT"');
    expect(ready).not.toContain("dayStatus");
    await reader!.cancel();
  });
});
