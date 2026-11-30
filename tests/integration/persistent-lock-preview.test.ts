import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { submitPersistent } from "@/platform/persistent/submission-service";
import { pauseOpenDay } from "@/platform/persistent/day-service";
import { lockDay } from "@/platform/persistent/settlement/lock";
import { previewDay } from "@/platform/persistent/settlement/preview";
import { gameHub, type GameEvent } from "@/platform/realtime/game-hub";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as lockRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/lock/route";
import { POST as previewRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/preview/route";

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
      email: `p3-lock-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "锁定管理员",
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
  options: {
    method?: string;
    headers: Headers;
    origin?: string;
  },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", options.origin ?? "http://localhost:3000");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
  });
}

async function createGame(adminId?: string) {
  const admin = adminId
    ? await prisma.user.findUniqueOrThrow({ where: { id: adminId } })
    : await createTestUser({
        email: `p3-lock-host-${crypto.randomUUID()}@example.test`,
        role: "ADMIN",
      });
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `p3-lock-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `锁定玩家${index + 1}`,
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

async function submit(
  gameId: string,
  userId: string,
  requestId: string,
  value: number,
  expectedRevision = 0,
  now = OPEN_AT + 1_000,
) {
  return submitPersistent({
    gameId,
    userId,
    dayNumber: 1,
    requestId,
    expectedRevision,
    payload: { value },
    now,
  });
}

describe("P3-3-1 LOCK", () => {
  it("locks the current OPEN day, stores a fixed seed, and is idempotent", async () => {
    const { admin, game } = await createGame();
    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, admin.id, "test-session", (event) => {
      events.push(event);
    });
    const first = await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    });
    expect(first.status).toBe("LOCKED");
    expect(events).toEqual([
      {
        type: "day.updated",
        data: { gameId: game.gameId, dayNumber: 1, status: "LOCKED" },
      },
    ]);

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(day.status).toBe("LOCKED");
    expect(day.lockedById).toBe(admin.id);
    expect(day.lockedAt?.getTime()).toBe(OPEN_AT + 2_000);
    expect(day.settlementSeed).toMatch(/^[a-f0-9-]{36}$/u);
    const seed = day.settlementSeed;

    events.length = 0;
    const second = await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 3_000,
    });
    unsubscribe();

    expect(second.status).toBe("LOCKED");
    expect(events).toHaveLength(0);
    const unchanged = await prisma.gameDay.findUniqueOrThrow({
      where: { id: day.id },
    });
    expect(unchanged.settlementSeed).toBe(seed);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "DAY_LOCKED", targetId: day.id },
      }),
    ).toBe(1);
  });

  it("freezes the effective submission set after locking", async () => {
    const { admin, users, game } = await createGame();
    await submit(game.gameId, users[0]!.id, "before-lock", 7);
    await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    });

    const rejected = await submit(
      game.gameId,
      users[0]!.id,
      "after-lock",
      8,
      1,
      OPEN_AT + 3_000,
    ).catch((error: unknown) => error);
    expect(rejected).toMatchObject({ code: "SUBMISSION_LOCKED" });

    const active = await prisma.submissionRevision.count({
      where: {
        submission: { gameId: game.gameId },
        invalidatedAt: null,
      },
    });
    expect(active).toBe(1);
  });

  it("rejects non-admin, wrong day, paused, and finished games", async () => {
    const { admin, users, game } = await createGame();

    const notAdmin = await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: users[0]!.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(notAdmin).toMatchObject({ code: "FORBIDDEN" });

    const wrongDay = await lockDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(wrongDay).toMatchObject({ code: "DAY_NOT_CURRENT" });

    await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 1_000,
    });
    const paused = await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(paused).toMatchObject({ code: "DAY_PAUSED" });

    await prisma.game.update({
      where: { id: game.gameId },
      data: { status: "FINISHED" },
    });
    const finished = await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(finished).toMatchObject({ code: "GAME_FINISHED" });
  });

  it("keeps a single audit and stable seed under concurrent lock attempts", async () => {
    const { admin, game } = await createGame();
    const results = await Promise.allSettled([
      lockDay({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        now: OPEN_AT + 2_000,
      }),
      lockDay({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        now: OPEN_AT + 2_100,
      }),
    ]);

    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toMatchObject({ code: "DAY_STATE_CONFLICT" });
      }
    }

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(day.status).toBe("LOCKED");
    expect(day.settlementSeed).toBeTruthy();
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "DAY_LOCKED", targetId: day.id },
      }),
    ).toBe(1);
  });
});

describe("P3-3-1 PREVIEW", () => {
  it("previews without mutating business state and persists a deterministic hash", async () => {
    const { admin, users, game } = await createGame();
    await submit(game.gameId, users[0]!.id, "preview-0", 7);
    await submit(game.gameId, users[1]!.id, "preview-1", 3);
    await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    });

    const before = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: {
        state: true,
        revision: true,
        schemaVersion: true,
        config: true,
      },
    });
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const revisionsBefore = await prisma.submissionRevision.count({
      where: { submission: { gameId: game.gameId } },
    });

    const first = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 3_000,
    });
    expect(first.previewHash).toMatch(/^[a-f0-9]{64}$/u);
    expect(first.revision).toBe(before.revision);
    expect(first.schemaVersion).toBe(before.schemaVersion);
    expect(first.rulesVersion).toBe(1);
    expect(first.report).toMatchObject({
      submittedCount: 2,
      participantCount: 4,
      total: 10,
    });
    expect(first.outcome).toMatchObject({ winnerSeats: [0] });
    expect(first).not.toHaveProperty("state");
    expect(first).not.toHaveProperty("settlementSeed");
    expect(first).not.toHaveProperty("players");
    expect(first).not.toHaveProperty("submissions");

    const after = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: {
        state: true,
        revision: true,
        schemaVersion: true,
        config: true,
      },
    });
    expect(after).toEqual(before);
    expect(
      await prisma.submissionRevision.count({
        where: { submission: { gameId: game.gameId } },
      }),
    ).toBe(revisionsBefore);
    expect(await prisma.gameSnapshot.count()).toBe(0);

    const dayAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    expect(dayAfter.status).toBe("LOCKED");
    expect(dayAfter.previewHash).toBe(first.previewHash);
    expect(dayAfter.previewedAt?.getTime()).toBe(OPEN_AT + 3_000);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "DAY_PREVIEWED", targetId: dayBefore.id },
      }),
    ).toBe(1);
    const audit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "DAY_PREVIEWED", targetId: dayBefore.id },
    });
    expect(audit.detail).toMatchObject({
      previewHash: first.previewHash,
      rulesVersion: 1,
      submittedCount: 2,
    });
    expect(JSON.stringify(audit.detail)).not.toContain("settlementSeed");

    const second = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 4_000,
    });
    expect(second.previewHash).toBe(first.previewHash);
  });

  it("uses the rulesVersion fixed at creation and rejects unsupported versions", async () => {
    const { admin, game } = await createGame();
    await lockDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    });

    const created = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { config: true },
    });
    expect(created.config).toMatchObject({ rulesVersion: 1 });

    await prisma.game.update({
      where: { id: game.gameId },
      data: {
        config: {
          ...(created.config as Record<string, unknown>),
          rulesVersion: 999,
        } as Prisma.InputJsonValue,
      },
    });
    const unsupported = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 3_000,
    }).catch((error: unknown) => error);
    expect(unsupported).toMatchObject({ code: "GAME_VERSION_UNSUPPORTED" });

    const configWithoutVersion = {
      ...(created.config as Record<string, unknown>),
    };
    delete configWithoutVersion["rulesVersion"];
    await prisma.game.update({
      where: { id: game.gameId },
      data: {
        config: configWithoutVersion as Prisma.InputJsonValue,
      },
    });
    const missing = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 3_000,
    }).catch((error: unknown) => error);
    expect(missing).toMatchObject({ code: "GAME_VERSION_UNSUPPORTED" });
  });

  it("rejects preview for OPEN, paused, SETTLING, non-admin and finished games", async () => {
    const { admin, users, game } = await createGame();

    const wrongDay = await previewDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      now: OPEN_AT + 1_000,
    }).catch((error: unknown) => error);
    expect(wrongDay).toMatchObject({ code: "DAY_NOT_CURRENT" });

    const missingGame = await previewDay({
      gameId: "missing-game",
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 1_000,
    }).catch((error: unknown) => error);
    expect(missingGame).toMatchObject({ code: "NOT_FOUND" });

    const open = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 1_000,
    }).catch((error: unknown) => error);
    expect(open).toMatchObject({ code: "DAY_NOT_LOCKED" });

    await pauseOpenDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 1_000,
    });
    const paused = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(paused).toMatchObject({ code: "DAY_PAUSED" });

    await prisma.gameDay.updateMany({
      where: { gameId: game.gameId, dayNumber: 1 },
      data: { status: "LOCKED", lockedAt: new Date(OPEN_AT), settlementSeed: "seed" },
    });
    const notAdmin = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: users[0]!.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(notAdmin).toMatchObject({ code: "FORBIDDEN" });

    await prisma.gameDay.updateMany({
      where: { gameId: game.gameId, dayNumber: 1 },
      data: { status: "SETTLING" },
    });
    const settling = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(settling).toMatchObject({ code: "DAY_NOT_LOCKED" });

    await prisma.gameDay.updateMany({
      where: { gameId: game.gameId, dayNumber: 1 },
      data: { status: "LOCKED" },
    });
    await prisma.game.update({
      where: { id: game.gameId },
      data: { status: "FINISHED" },
    });
    const finished = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 2_000,
    }).catch((error: unknown) => error);
    expect(finished).toMatchObject({ code: "GAME_FINISHED" });
  });

  it("exposes admin lock/preview routes without leaking settlement internals", async () => {
    const admin = await signUpAdmin();
    const { game } = await createGame(admin.userId);
    const guest = await signInGuest();
    const lockPath = `/api/admin/games/${game.gameId}/days/1/lock`;
    const previewPath = `/api/admin/games/${game.gameId}/days/1/preview`;
    const params = {
      params: Promise.resolve({ gameId: game.gameId, dayNumber: "1" }),
    };

    const locked = await lockRoute(
      request(lockPath, { method: "POST", headers: admin.headers }),
      params,
    );
    expect(locked.status).toBe(200);
    const lockedBody = (await locked.json()) as {
      data: { day: { status: string } };
    };
    expect(lockedBody.data.day.status).toBe("LOCKED");
    expect(JSON.stringify(lockedBody)).not.toContain("settlementSeed");

    const previewed = await previewRoute(
      request(previewPath, { method: "POST", headers: admin.headers }),
      params,
    );
    expect(previewed.status).toBe(200);
    const previewedBody = (await previewed.json()) as {
      data: { preview: { previewHash: string } };
    };
    expect(previewedBody.data.preview.previewHash).toMatch(/^[a-f0-9]{64}$/u);
    const serialized = JSON.stringify(previewedBody);
    expect(serialized).not.toContain("settlementSeed");
    expect(serialized).not.toContain("\"state\"");
    expect(serialized).not.toContain("\"submissions\"");
    expect(serialized).not.toContain("\"payload\"");

    const guestDenied = await lockRoute(
      request(lockPath, { method: "POST", headers: guest.headers }),
      params,
    );
    expect(guestDenied.status).toBe(403);
    const wrongOrigin = await previewRoute(
      request(previewPath, {
        method: "POST",
        headers: admin.headers,
        origin: "http://evil.example.test",
      }),
      params,
    );
    expect(wrongOrigin.status).toBe(403);
  });
});
