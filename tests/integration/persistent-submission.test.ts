import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import {
  getOwnSubmissionHistory,
  submitPersistent,
} from "@/platform/persistent/submission-service";
import { pauseOpenDay } from "@/platform/persistent/day-service";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as createAdminGameRoute } from "@/app/api/admin/games/route";
import {
  GET as historyRoute,
  POST as submitRoute,
} from "@/app/api/games/[gameId]/submissions/route";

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
    body: {
      email,
      password: "CorrectHorseBattery9!",
      name,
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  return { headers, userId: session!.user.id };
}

async function signUpAdmin() {
  const admin = await signUp(
    `p3-sub-admin-${crypto.randomUUID()}@example.test`,
    "提交管理员",
  );
  await grantAdminWithTotp(admin.userId);
  return admin;
}

async function createGameWithPlayers() {
  const admin = await createTestUser({
    email: `p3-sub-host-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
    name: "提交房主",
  });
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `p3-sub-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `提交玩家${index + 1}`,
      }),
    ),
  );
  const game = await createPersistentGame({
    adminId: admin.id,
    gameType: "persistent-fixture",
    participants: users.map((user) => ({ userId: user.id })),
    cycle: {
      totalDays: 3,
      submissionDurationMs: DURATION,
      timezone: "Asia/Shanghai",
      firstDayOpensAt: new Date(OPEN_AT).toISOString(),
    },
    now: OPEN_AT,
  });
  return { admin, users, game };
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

describe("P3-2-3 persistent submissions", () => {
  it("creates, revises, and idempotently replays a submission", async () => {
    const { users, game } = await createGameWithPlayers();
    const actor = users[0]!;
    const now = OPEN_AT + 1_000;

    const first = await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "request-1",
      expectedRevision: 0,
      payload: { value: 5 },
      now,
    });
    expect(first.revision).toBe(1);

    const second = await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "request-2",
      expectedRevision: 1,
      payload: { value: 6 },
      now: now + 1_000,
    });
    expect(second.revision).toBe(2);

    const replay = await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "request-2",
      expectedRevision: 1,
      payload: { value: 6 },
      now: now + 9_000,
    });
    expect(replay).toMatchObject({
      submissionId: second.submissionId,
      revisionId: second.revisionId,
      revision: 2,
    });

    const conflict = await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "request-2",
      expectedRevision: 1,
      payload: { value: 7 },
      now,
    }).catch((error: unknown) => error);
    expect(conflict).toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });

    const stale = await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "request-3",
      expectedRevision: 1,
      payload: { value: 7 },
      now,
    }).catch((error: unknown) => error);
    expect(stale).toMatchObject({ code: "SUBMISSION_CONFLICT" });

    const revisions = await prisma.submissionRevision.findMany({
      where: { submissionId: first.submissionId },
      orderBy: { revision: "asc" },
    });
    expect(revisions).toHaveLength(2);
    expect(revisions[0]?.invalidatedAt).not.toBeNull();
    expect(revisions[1]?.invalidatedAt).toBeNull();
  });

  it("allows only one concurrent revision and protects history", async () => {
    const { users, game } = await createGameWithPlayers();
    const actor = users[0]!;
    const other = users[1]!;
    await submitPersistent({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
      requestId: "seed-request",
      expectedRevision: 0,
      payload: { value: 3 },
      now: OPEN_AT + 1_000,
    });

    const results = await Promise.allSettled([
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId: "concurrent-a",
        expectedRevision: 1,
        payload: { value: 4 },
        now: OPEN_AT + 2_000,
      }),
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId: "concurrent-b",
        expectedRevision: 1,
        payload: { value: 5 },
        now: OPEN_AT + 2_000,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const active = await prisma.submissionRevision.count({
      where: {
        submission: {
          day: { gameId: game.gameId },
          gamePlayerId: (await prisma.gamePlayer.findFirstOrThrow({
            where: { gameId: game.gameId, userId: actor.id },
          })).id,
        },
        invalidatedAt: null,
      },
    });
    expect(active).toBe(1);

    const ownHistory = await getOwnSubmissionHistory({
      gameId: game.gameId,
      userId: actor.id,
      dayNumber: 1,
    });
    expect(ownHistory.dayNumber).toBe(1);
    expect(ownHistory.revisions.length).toBeGreaterThanOrEqual(2);
    expect(ownHistory.revisions.filter((revision) => revision.active)).toHaveLength(1);

    const otherHistory = await getOwnSubmissionHistory({
      gameId: game.gameId,
      userId: other.id,
      dayNumber: 1,
    });
    expect(otherHistory.submissionId).toBeNull();
    expect(otherHistory.revisions).toEqual([]);
  });

  it("enforces windows, pause/lock, and participant boundaries", async () => {
    const { users, game } = await createGameWithPlayers();
    const actor = users[0]!;
    const submit = (requestId: string, at: number) =>
      submitPersistent({
        gameId: game.gameId,
        userId: actor.id,
        dayNumber: 1,
        requestId,
        expectedRevision: 0,
        payload: { value: 1 },
        now: at,
      });

    await expect(submit("early", OPEN_AT - 1)).rejects.toMatchObject({
      code: "DAY_NOT_STARTED",
    });
    await expect(submit("late", OPEN_AT + DURATION)).rejects.toMatchObject({
      code: "SUBMISSION_CLOSED",
    });

    await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: (await prisma.game.findUniqueOrThrow({ where: { id: game.gameId } }))
        .createdById,
      now: OPEN_AT + 10_000,
    });
    await expect(submit("paused", OPEN_AT + 11_000)).rejects.toMatchObject({
      code: "DAY_PAUSED",
    });

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    await prisma.gameDay.update({
      where: { id: day.id },
      data: { status: "LOCKED" },
    });
    await expect(submit("locked", OPEN_AT + 12_000)).rejects.toMatchObject({
      code: "SUBMISSION_LOCKED",
    });

    const outsider = await createTestUser({
      email: `p3-sub-outsider-${crypto.randomUUID()}@example.test`,
    });
    await expect(
      submitPersistent({
        gameId: game.gameId,
        userId: outsider.id,
        dayNumber: 1,
        requestId: "outside",
        expectedRevision: 0,
        payload: { value: 1 },
        now: OPEN_AT + 1_000,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("exposes submission POST/GET routes while hiding other players", async () => {
    const admin = await signUpAdmin();
    const participant = await signUp(
      `p3-sub-route-${crypto.randomUUID()}@example.test`,
      "路由提交者",
    );
    const others = await Promise.all(
      Array.from({ length: 3 }, (_, index) =>
        createTestUser({
          email: `p3-sub-route-extra-${index}-${crypto.randomUUID()}@example.test`,
        }),
      ),
    );
    const outsider = await signUp(
      `p3-sub-route-outside-${crypto.randomUUID()}@example.test`,
      "路由路人",
    );
    const now = Date.now();

    const createResponse = await createAdminGameRoute(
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
    expect(createResponse.status).toBe(200);
    const created = (await createResponse.json()) as {
      data: { game: { gameId: string } };
    };
    const gameId = created.data.game.gameId;

    const submitResponse = await submitRoute(
      request(`/api/games/${gameId}/submissions`, {
        method: "POST",
        headers: participant.headers,
        body: {
          dayNumber: 1,
          requestId: "route-request-1",
          expectedRevision: 0,
          payload: { value: 8 },
        },
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(submitResponse.status).toBe(200);

    const historyResponse = await historyRoute(
      request(`/api/games/${gameId}/submissions?dayNumber=1`, {
        headers: participant.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(historyResponse.status).toBe(200);
    const history = (await historyResponse.json()) as {
      data: { history: { revisions: Array<{ payload: unknown }> } };
    };
    expect(history.data.history.revisions[0]?.payload).toEqual({ value: 8 });

    const outsiderHistory = await historyRoute(
      request(`/api/games/${gameId}/submissions?dayNumber=1`, {
        headers: outsider.headers,
      }),
      { params: Promise.resolve({ gameId }) },
    );
    expect(outsiderHistory.status).toBe(404);
  });
});
