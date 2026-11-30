import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import {
  assertSubmissionWindow,
  getAdminGameView,
  getCurrentDay,
  pauseOpenDay,
  resumeOpenDay,
  type DayRecord,
} from "@/platform/persistent/day-service";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { GET as adminGameViewRoute } from "@/app/api/admin/games/[gameId]/route";
import { POST as pauseRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/pause/route";
import { POST as resumeRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/resume/route";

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

async function signUpAdmin() {
  const response = await auth.api.signUpEmail({
    body: {
      email: `p3-day-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "Day 管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session!.user.id);
  return { headers, userId: session!.user.id };
}

async function signInGuest() {
  const response = await auth.api.signInAnonymous({ asResponse: true });
  return { headers: cookieHeaders(response) };
}

function request(
  path: string,
  options: { method?: string; headers: Headers } = { headers: new Headers() },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", "http://localhost:3000");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

async function createAdminGame() {
  const admin = await createTestUser({
    email: `p3-day-host-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
  });
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `p3-day-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `Day玩家${index + 1}`,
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

describe("P3-2-2 GameDay service", () => {
  it("queries the current day and enforces open, before-start, and closed windows", async () => {
    const { game } = await createAdminGame();
    const day = await getCurrentDay(game.gameId);

    expect(day.dayNumber).toBe(1);
    expect(day.status).toBe("OPEN");
    expect(() => assertSubmissionWindow(day, OPEN_AT - 1)).toThrowError(
      expect.objectContaining({ code: "DAY_NOT_STARTED" }),
    );
    expect(() => assertSubmissionWindow(day, OPEN_AT)).not.toThrow();
    expect(() => assertSubmissionWindow(day, OPEN_AT + DURATION - 1)).not.toThrow();
    expect(() => assertSubmissionWindow(day, OPEN_AT + DURATION)).toThrowError(
      expect.objectContaining({ code: "SUBMISSION_CLOSED" }),
    );

    const paused = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: (await prisma.game.findUniqueOrThrow({ where: { id: game.gameId } }))
        .createdById,
      now: OPEN_AT + 10_000,
    });
    expect(paused.status).toBe("PAUSED");
    expect(paused.pausedFrom).toBe("OPEN");
    expect(paused.pausedRemainingMs).toBe(50_000);
    expect(() => assertSubmissionWindow({ ...day, status: "PAUSED" }, OPEN_AT + 10_000)).toThrowError(
      expect.objectContaining({ code: "DAY_PAUSED" }),
    );

    const locked: DayRecord = { ...day, status: "LOCKED" };
    expect(() => assertSubmissionWindow(locked, OPEN_AT + 10_000)).toThrowError(
      expect.objectContaining({ code: "SUBMISSION_LOCKED" }),
    );
  });

  it("freezes remaining time on pause and shifts closesAt on resume", async () => {
    const { game, admin } = await createAdminGame();
    const paused = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 10_000,
    });
    const resumeAt = OPEN_AT + 35_000;
    const resumed = await resumeOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: resumeAt,
    });

    expect(resumed.status).toBe("OPEN");
    expect(resumed.pausedFrom).toBeNull();
    expect(resumed.pausedRemainingMs).toBeNull();
    expect(resumed.closesAt?.getTime()).toBe(resumeAt + 50_000);
    expect(paused.closesAt?.getTime()).toBe(OPEN_AT + DURATION);

    const audits = await prisma.adminAuditLog.findMany({
      where: { targetId: (await getCurrentDay(game.gameId)).id },
      orderBy: { createdAt: "asc" },
    });
    expect(audits.map((audit) => audit.action)).toEqual(
      expect.arrayContaining(["DAY_PAUSED", "DAY_RESUMED"]),
    );
  });

  it("rejects pause outside the allowed OPEN window and for non-admin/other states", async () => {
    const { game, admin, users } = await createAdminGame();
    const before = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT - 1,
    }).catch((error: unknown) => error);
    expect(before).toMatchObject({ code: "DAY_NOT_STARTED" });

    const after = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + DURATION,
    }).catch((error: unknown) => error);
    expect(after).toMatchObject({ code: "SUBMISSION_CLOSED" });

    const wrongDay = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      now: OPEN_AT + 10_000,
    }).catch((error: unknown) => error);
    expect(wrongDay).toMatchObject({ code: "DAY_NOT_CURRENT" });

    const notAdmin = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: users[0]!.id,
      now: OPEN_AT + 10_000,
    }).catch((error: unknown) => error);
    expect(notAdmin).toMatchObject({ code: "FORBIDDEN" });

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    await prisma.gameDay.update({
      where: { id: day.id },
      data: { status: "LOCKED" },
    });
    const locked = await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 10_000,
    }).catch((error: unknown) => error);
    expect(locked).toMatchObject({ code: "DAY_NOT_OPEN" });
  });

  it("returns an admin public view without state, submissions, or snapshots", async () => {
    const { game } = await createAdminGame();
    const view = await getAdminGameView(game.gameId);

    expect(view.participantCount).toBe(4);
    expect(view.gameName).toBe("长期引擎验收桩");
    expect(view.aggregate).toEqual({
      submittedCount: 0,
      participantCount: 4,
    });
    expect(view.currentDay?.status).toBe("OPEN");
    expect(view).not.toHaveProperty("state");
    expect(view).not.toHaveProperty("players");
    expect(view).not.toHaveProperty("submissions");
    expect(view).not.toHaveProperty("snapshots");
  });

  it("exposes admin view/pause/resume routes with ADMIN-only access", async () => {
    const admin = await signUpAdmin();
    const users = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `p3-route-player-${index}-${crypto.randomUUID()}@example.test`,
          name: `路由玩家${index + 1}`,
        }),
      ),
    );

    const createRoute = await import("@/app/api/admin/games/route");
    const routeOpenAt = Date.now();
    const createdResponse = await createRoute.POST(
      new Request("http://localhost:3000/api/admin/games", {
        method: "POST",
        headers: {
          ...Object.fromEntries(admin.headers.entries()),
          origin: "http://localhost:3000",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          gameType: "persistent-fixture",
          participants: users.map((user) => ({ userId: user.id })),
          cycle: {
            totalDays: 3,
            submissionDurationMs: 3_600_000,
            timezone: "Asia/Shanghai",
            firstDayOpensAt: new Date(routeOpenAt).toISOString(),
          },
        }),
      }),
    );
    const created = (await createdResponse.json()) as {
      data: { game: { gameId: string } };
    };
    expect(createdResponse.status).toBe(200);

    const viewResponse = await adminGameViewRoute(
      request(`/api/admin/games/${created.data.game.gameId}`, {
        headers: admin.headers,
      }),
      { params: Promise.resolve({ gameId: created.data.game.gameId }) },
    );
    expect(viewResponse.status).toBe(200);
    const view = (await viewResponse.json()) as {
      data: { game: { currentDay: { status: string } } };
    };
    expect(view.data.game.currentDay.status).toBe("OPEN");

    const pauseResponse = await pauseRoute(
      request(
        `/api/admin/games/${created.data.game.gameId}/days/1/pause`,
        { method: "POST", headers: admin.headers },
      ),
      {
        params: Promise.resolve({
          gameId: created.data.game.gameId,
          dayNumber: "1",
        }),
      },
    );
    expect(pauseResponse.status).toBe(200);
    const resumeResponse = await resumeRoute(
      request(
        `/api/admin/games/${created.data.game.gameId}/days/1/resume`,
        { method: "POST", headers: admin.headers },
      ),
      {
        params: Promise.resolve({
          gameId: created.data.game.gameId,
          dayNumber: "1",
        }),
      },
    );
    expect(resumeResponse.status).toBe(200);

    const guest = await signInGuest();
    const denied = await pauseRoute(
      request(
        `/api/admin/games/${created.data.game.gameId}/days/1/pause`,
        { method: "POST", headers: guest.headers },
      ),
      {
        params: Promise.resolve({
          gameId: created.data.game.gameId,
          dayNumber: "1",
        }),
      },
    );
    expect(denied.status).toBe(403);
  });
});
