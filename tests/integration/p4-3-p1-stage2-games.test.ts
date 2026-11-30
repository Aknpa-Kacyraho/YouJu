import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { POST as actionPost } from "@/app/api/games/[gameId]/actions/route";
import { POST as submitPost } from "@/app/api/games/[gameId]/submissions/route";
import { POST as startGamePost } from "@/app/api/rooms/[code]/start/route";
import { createRoom, joinRoom } from "@/platform/rooms/service";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const REQUEST_ID = "req-games-batch-1";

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

async function signUp(email: string, name: string) {
  const response = await auth.api.signUpEmail({
    body: { email, password: "CorrectHorseBattery9!", name },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session?.user?.id as string };
}

function request(
  path: string,
  headers: Headers,
  body?: unknown,
): Request {
  const next = new Headers(headers);
  next.set("origin", "http://localhost:3000");
  next.set("x-request-id", REQUEST_ID);
  if (body !== undefined) next.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: next,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function params(gameId: string) {
  return { params: Promise.resolve({ gameId }) };
}

async function createQuickGame() {
  const host = await signInGuest();
  const member = await signInGuest();
  const outsider = await signInGuest();
  const room = await createRoom(host.userId, {
    name: "Games Batch",
    maxPlayers: 2,
  });
  await joinRoom(room.code, member.userId);
  const started = await startGamePost(
    request(`/api/rooms/${room.code}/start`, host.headers, {
      gameType: "engine-fixture",
      config: { roundsPerPlayer: 1 },
    }),
    { params: Promise.resolve({ code: room.code }) },
  );
  expect(started.status).toBe(200);
  const payload = (await started.json()) as { data: { gameId: string } };
  return { host, member, outsider, gameId: payload.data.gameId };
}

async function createPersistentGameForSubmit() {
  const admin = await createTestUser({
    email: `p4-games-admin-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
  });
  const participant = await signUp(
    `p4-games-player-${crypto.randomUUID()}@example.test`,
    "Games Player",
  );
  const others = await Promise.all(
    Array.from({ length: 3 }, (_, index) =>
      createTestUser({
        email: `p4-games-other-${index}-${crypto.randomUUID()}@example.test`,
      }),
    ),
  );
  const outsider = await signUp(
    `p4-games-outsider-${crypto.randomUUID()}@example.test`,
    "Games Outsider",
  );
  const game = await createPersistentGame({
    adminId: admin.id,
    gameType: "persistent-fixture",
    participants: [participant.userId, ...others.map((user) => user.id)].map(
      (userId) => ({ userId }),
    ),
    cycle: {
      totalDays: 3,
      submissionDurationMs: 3_600_000,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date().toISOString(),
    },
  });
  return { participant, outsider, gameId: game.gameId };
}

function loggedLines(spy: {
  mock: { calls: unknown[][] };
}): Array<Record<string, unknown>> {
  return spy.mock.calls
    .map((call) => String(call[0]))
    .map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        return null;
      }
    })
    .filter((line): line is Record<string, unknown> => Boolean(line));
}

describe("P4-3 P1 stage 2 games actions/submissions completion logs", () => {
  it("logs successful/illegal/non-player/finished QUICK actions as summaries", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { host, member, outsider, gameId } = await createQuickGame();

    const success = await actionPost(
      request(`/api/games/${gameId}/actions`, host.headers, {
        actionId: "games-success-1",
        type: "add",
        payload: { amount: 1, secret: "ACTION_SECRET" },
      }),
      params(gameId),
    );
    expect(success.status).toBe(200);

    const illegal = await actionPost(
      request(`/api/games/${gameId}/actions`, host.headers, {
        actionId: "games-illegal-1",
        type: "not-a-real-action",
        payload: { amount: 1 },
      }),
      params(gameId),
    );
    expect(illegal.status).toBe(422);

    const nonPlayer = await actionPost(
      request(`/api/games/${gameId}/actions`, outsider.headers, {
        actionId: "games-outsider-1",
        type: "add",
        payload: { amount: 1 },
      }),
      params(gameId),
    );
    expect(nonPlayer.status).toBe(403);

    const finish = await actionPost(
      request(`/api/games/${gameId}/actions`, member.headers, {
        actionId: "games-finish-1",
        type: "add",
        payload: { amount: 1 },
      }),
      params(gameId),
    );
    expect(finish.status).toBe(200);

    const afterFinish = await actionPost(
      request(`/api/games/${gameId}/actions`, host.headers, {
        actionId: "games-finished-1",
        type: "add",
        payload: { amount: 1 },
      }),
      params(gameId),
    );
    expect(afterFinish.status).toBe(409);

    const summaries = [...loggedLines(log), ...loggedLines(error)].filter(
      (line) =>
        line.event === "http_request" &&
        line.route === "/api/games/[gameId]/actions",
    );
    expect(summaries.some((line) => line.status === 200)).toBe(true);
    expect(summaries.some((line) => line.status === 422)).toBe(true);
    expect(summaries.some((line) => line.status === 403)).toBe(true);
    expect(summaries.some((line) => line.status === 409)).toBe(true);
    expect(summaries.every((line) => line.requestId === REQUEST_ID)).toBe(true);
    expect(
      summaries.every((line) => line.errorMessage === undefined && line.stack === undefined),
    ).toBe(true);
    const text = JSON.stringify(summaries);
    expect(text).not.toContain("ACTION_SECRET");
    expect(text).not.toContain("games-success-1");
    expect(text).not.toContain("add");
  });

  it("logs successful/invalid/non-participant/state-blocked submissions as summaries", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const { participant, outsider, gameId } = await createPersistentGameForSubmit();

    const success = await submitPost(
      request(`/api/games/${gameId}/submissions`, participant.headers, {
        dayNumber: 1,
        requestId: "games-submit-1",
        expectedRevision: 0,
        payload: { value: 7 },
      }),
      params(gameId),
    );
    expect(success.status).toBe(200);

    const nonParticipant = await submitPost(
      request(`/api/games/${gameId}/submissions`, outsider.headers, {
        dayNumber: 1,
        requestId: "games-submit-outsider",
        expectedRevision: 0,
        payload: { value: 1 },
      }),
      params(gameId),
    );
    expect(nonParticipant.status).toBe(404);

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId, dayNumber: 1 },
      select: { id: true },
    });
    await prisma.gameDay.update({
      where: { id: day.id },
      data: { status: "LOCKED" },
    });
    const blocked = await submitPost(
      request(`/api/games/${gameId}/submissions`, participant.headers, {
        dayNumber: 1,
        requestId: "games-submit-blocked",
        expectedRevision: 1,
        payload: { value: 2 },
      }),
      params(gameId),
    );
    expect(blocked.status).toBe(409);

    const summaries = [...loggedLines(log), ...loggedLines(error)].filter(
      (line) =>
        line.event === "http_request" &&
        line.route === "/api/games/[gameId]/submissions",
    );
    expect(summaries.some((line) => line.status === 200)).toBe(true);
    expect(summaries.some((line) => line.status === 404)).toBe(true);
    expect(summaries.some((line) => line.status === 409)).toBe(true);
    expect(summaries.every((line) => line.requestId === REQUEST_ID)).toBe(true);
    expect(
      summaries.every((line) => line.errorMessage === undefined && line.stack === undefined),
    ).toBe(true);
    const text = JSON.stringify(summaries);
    expect(text).not.toContain("value");
    expect(text).not.toContain("games-submit-1");
  });
});
