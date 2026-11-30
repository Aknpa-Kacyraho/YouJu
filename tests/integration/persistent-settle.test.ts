import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { submitPersistent } from "@/platform/persistent/submission-service";
import { lockDay } from "@/platform/persistent/settlement/lock";
import { previewDay } from "@/platform/persistent/settlement/preview";
import {
  beginSettle,
  loadExistingSettlement,
  settleDay,
} from "@/platform/persistent/settlement/settle";
import {
  computeSettlement,
  loadSettlementContext,
} from "@/platform/persistent/settlement/context";
import { applySettle } from "@/platform/persistent/settlement/apply";
import { failSettle } from "@/platform/persistent/settlement/fail";
import { getPersistentPublicHistory } from "@/platform/persistent/player-view";
import { gameHub, type GameEvent } from "@/platform/realtime/game-hub";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as settleRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/settle/route";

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
      email: `p3-settle-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "结算管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session!.user.id);
  return { headers, userId: session!.user.id };
}

async function createGame(config?: unknown) {
  const admin = await createTestUser({
    email: `p3-settle-host-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
  });
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `p3-settle-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `结算玩家${index + 1}`,
      }),
    ),
  );
  const game = await createPersistentGame({
    adminId: admin.id,
    gameType: "persistent-fixture",
    participants: users.map((user) => ({ userId: user.id })),
    config,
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

async function submit(input: {
  gameId: string;
  userId: string;
  dayNumber: number;
  requestId: string;
  value: number;
  expectedRevision?: number;
  now: number;
}) {
  return submitPersistent({
    gameId: input.gameId,
    userId: input.userId,
    dayNumber: input.dayNumber,
    requestId: input.requestId,
    expectedRevision: input.expectedRevision ?? 0,
    payload: { value: input.value },
    now: input.now,
  });
}

async function lock(adminId: string, gameId: string, dayNumber: number, now: number) {
  return lockDay({ adminId, gameId, dayNumber, now });
}

async function preview(
  adminId: string,
  gameId: string,
  dayNumber: number,
  now: number,
) {
  return previewDay({ adminId, gameId, dayNumber, now });
}

function request(
  path: string,
  options: {
    method?: string;
    headers: Headers;
    body?: unknown;
    origin?: string;
  },
): Request {
  const headers = new Headers(options.headers);
  headers.set("origin", options.origin ?? "http://localhost:3000");
  if (options.body !== undefined) headers.set("content-type", "application/json");
  return new Request(`http://localhost:3000${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

describe("P3-3-2 SETTLE", () => {
  it("applies settlement atomically, creates the next day, snapshot, audit and SSE", async () => {
    const { admin, users, game } = await createGame({ finishAfterDay: 2 });
    await submit({
      gameId: game.gameId,
      userId: users[0]!.id,
      dayNumber: 1,
      requestId: "day1-0",
      value: 7,
      now: OPEN_AT + 1_000,
    });
    await submit({
      gameId: game.gameId,
      userId: users[1]!.id,
      dayNumber: 1,
      requestId: "day1-1",
      value: 3,
      now: OPEN_AT + 1_000,
    });

    await lock(admin.id, game.gameId, 1, OPEN_AT + 2_000);
    const previewed = await preview(admin.id, game.gameId, 1, OPEN_AT + 3_000);
    const before = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { state: true, revision: true, schemaVersion: true },
    });
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });

    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, admin.id, "test-session", (event) => {
      events.push(event);
    });
    const attemptId = randomUUID();
    const applyAt = OPEN_AT + 5_000;
    const settlement = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: attemptId,
      previewHash: previewed.previewHash,
      now: applyAt,
    });
    unsubscribe();

    expect(settlement).toMatchObject({
      gameId: game.gameId,
      dayNumber: 1,
      attemptId,
      previewHash: previewed.previewHash,
      revision: 1,
      status: "ACTIVE",
      finished: false,
      idempotent: false,
      outcome: null,
    });
    expect(settlement.report).toMatchObject({
      submittedCount: 2,
      participantCount: 4,
      total: 10,
    });
    expect(settlement.nextDay?.dayNumber).toBe(2);
    expect(settlement.nextDay?.opensAt.getTime()).toBe(applyAt);
    expect(settlement.nextDay?.closesAt.getTime()).toBe(applyAt + DURATION);

    const dayAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    expect(dayAfter.status).toBe("SETTLED");
    expect(dayAfter.settleAttemptId).toBe(attemptId);
    expect(dayAfter.settledRevision).toBe(1);
    expect(dayAfter.settledAt?.getTime()).toBe(applyAt);
    expect(dayAfter.settleError).toBeNull();
    expect(dayAfter.report).toMatchObject({ submittedCount: 2, total: 10 });

    const history = await getPersistentPublicHistory({
      gameId: game.gameId,
      userId: users[0]!.id,
    });
    expect(history.days[0]).toMatchObject({
      dayNumber: 1,
      report: { submittedCount: 2, total: 10 },
    });

    const nextDay = await prisma.gameDay.findUniqueOrThrow({
      where: { gameId_dayNumber: { gameId: game.gameId, dayNumber: 2 } },
    });
    expect(nextDay.status).toBe("OPEN");
    expect(nextDay.opensAt?.getTime()).toBe(applyAt);
    expect(nextDay.closesAt?.getTime()).toBe(applyAt + DURATION);

    const gameAfter = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: {
        state: true,
        revision: true,
        schemaVersion: true,
        status: true,
        deadlineAt: true,
        finishedAt: true,
      },
    });
    expect(gameAfter.revision).toBe(1);
    expect(gameAfter.schemaVersion).toBe(before.schemaVersion);
    expect(gameAfter.state).not.toEqual(before.state);
    expect(gameAfter.status).toBe("ACTIVE");
    expect(gameAfter.deadlineAt?.getTime()).toBe(applyAt + DURATION);
    expect(gameAfter.finishedAt).toBeNull();

    const snapshot = await prisma.gameSnapshot.findUniqueOrThrow({
      where: {
        gameId_settleAttemptId: {
          gameId: game.gameId,
          settleAttemptId: attemptId,
        },
      },
    });
    expect(snapshot.label).toBe("before-day-1");
    expect(snapshot.gameRevision).toBe(before.revision);
    expect(snapshot.schemaVersion).toBe(before.schemaVersion);
    expect(snapshot.state).toEqual(before.state);

    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_BEGIN", targetId: dayBefore.id },
      }),
    ).toBe(1);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_APPLIED", targetId: dayBefore.id },
      }),
    ).toBe(1);

    expect(events).toEqual([
      {
        type: "day.updated",
        data: { gameId: game.gameId, dayNumber: 1, status: "SETTLED" },
      },
      {
        type: "day.updated",
        data: { gameId: game.gameId, dayNumber: 2, status: "OPEN" },
      },
      {
        type: "game.updated",
        data: { gameId: game.gameId, revision: 1, status: "ACTIVE" },
      },
    ]);
  });

  it("finishes the game on the final day and replays the same attempt idempotently", async () => {
    const { admin, users, game } = await createGame({ finishAfterDay: 2 });
    await submit({
      gameId: game.gameId,
      userId: users[0]!.id,
      dayNumber: 1,
      requestId: "final-day1-0",
      value: 2,
      now: OPEN_AT + 1_000,
    });
    await lock(admin.id, game.gameId, 1, OPEN_AT + 2_000);
    const firstPreview = await preview(admin.id, game.gameId, 1, OPEN_AT + 3_000);
    const firstAttempt = randomUUID();
    const firstApplyAt = OPEN_AT + 5_000;
    const first = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: firstAttempt,
      previewHash: firstPreview.previewHash,
      now: firstApplyAt,
    });
    expect(first.finished).toBe(false);

    await submit({
      gameId: game.gameId,
      userId: users[1]!.id,
      dayNumber: 2,
      requestId: "final-day2-1",
      value: 9,
      now: firstApplyAt + 1_000,
    });
    await lock(admin.id, game.gameId, 2, firstApplyAt + 2_000);
    const secondPreview = await preview(
      admin.id,
      game.gameId,
      2,
      firstApplyAt + 3_000,
    );
    const secondAttempt = randomUUID();
    const secondApplyAt = firstApplyAt + 5_000;
    const second = await settleDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      settleAttemptId: secondAttempt,
      previewHash: secondPreview.previewHash,
      now: secondApplyAt,
    });

    expect(second).toMatchObject({
      status: "FINISHED",
      finished: true,
      nextDay: null,
      revision: 2,
      idempotent: false,
    });
    expect(second.outcome).toMatchObject({ winnerSeats: [1] });
    const finishedGame = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { status: true, finishedAt: true, outcome: true },
    });
    expect(finishedGame.status).toBe("FINISHED");
    expect(finishedGame.finishedAt?.getTime()).toBe(secondApplyAt);
    expect(finishedGame.outcome).toMatchObject({ winnerSeats: [1] });
    expect(
      await prisma.gameDay.count({
        where: { gameId: game.gameId, dayNumber: 3 },
      }),
    ).toBe(0);
    expect(await prisma.gameSnapshot.count()).toBe(2);

    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, admin.id, "test-session", (event) => {
      events.push(event);
    });
    const replay = await settleDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      settleAttemptId: secondAttempt,
      previewHash: secondPreview.previewHash,
      now: secondApplyAt + 10_000,
    });
    unsubscribe();
    expect(replay.idempotent).toBe(true);
    expect(replay.revision).toBe(2);
    expect(replay.nextDay).toBeNull();
    expect(events).toHaveLength(0);
    const existing = await loadExistingSettlement({
      gameId: game.gameId,
      dayNumber: 2,
      attemptId: secondAttempt,
    });
    expect(existing).toMatchObject({
      idempotent: true,
      revision: 2,
      status: "FINISHED",
      nextDay: null,
    });
    expect(await prisma.gameSnapshot.count()).toBe(2);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_APPLIED" },
      }),
    ).toBe(2);

    const differentAttempt = await settleDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      settleAttemptId: randomUUID(),
      previewHash: secondPreview.previewHash,
      now: secondApplyAt + 20_000,
    }).catch((error: unknown) => error);
    expect(differentAttempt).toMatchObject({
      code: "SETTLE_ATTEMPT_CONFLICT",
    });
  });

  it("allows only one concurrent begin and keeps attempt state consistent", async () => {
    const { admin, users, game } = await createGame({ finishAfterDay: 2 });
    await submit({
      gameId: game.gameId,
      userId: users[0]!.id,
      dayNumber: 1,
      requestId: "begin-0",
      value: 5,
      now: OPEN_AT + 1_000,
    });
    await lock(admin.id, game.gameId, 1, OPEN_AT + 2_000);
    const previewed = await preview(admin.id, game.gameId, 1, OPEN_AT + 3_000);
    const attemptA = randomUUID();
    const attemptB = randomUUID();

    const results = await Promise.allSettled([
      beginSettle({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        settleAttemptId: attemptA,
        previewHash: previewed.previewHash,
        now: OPEN_AT + 4_000,
      }),
      beginSettle({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        settleAttemptId: attemptB,
        previewHash: previewed.previewHash,
        now: OPEN_AT + 4_100,
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected).toMatchObject({
      status: "rejected",
      reason: { code: "SETTLE_ATTEMPT_CONFLICT" },
    });

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(day.status).toBe("SETTLING");
    expect([attemptA, attemptB]).toContain(day.settleAttemptId);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_BEGIN", targetId: day.id },
      }),
    ).toBe(1);

    const winner = day.settleAttemptId!;
    const sameAttempt = await beginSettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: winner,
      previewHash: previewed.previewHash,
      now: OPEN_AT + 5_000,
    }).catch((error: unknown) => error);
    expect(sameAttempt).toMatchObject({ code: "SETTLE_IN_PROGRESS" });

    const failed = await failSettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      attemptId: winner,
      stage: "compute",
      errorCode: "TEST_FAILURE",
    });
    expect(failed).toBe(true);
    const recovered = await prisma.gameDay.findUniqueOrThrow({
      where: { id: day.id },
    });
    expect(recovered.status).toBe("LOCKED");
    expect(recovered.settleAttemptId).toBeNull();
    expect(recovered.settlementSeed).toBe(day.settlementSeed);
    expect(recovered.previewHash).toBe(previewed.previewHash);
    expect(recovered.settleError).toBe("TEST_FAILURE");
  });

  it("rejects stale previews and applies no partial settlement on revision conflict", async () => {
    const { admin, users, game } = await createGame({ finishAfterDay: 2 });
    await submit({
      gameId: game.gameId,
      userId: users[0]!.id,
      dayNumber: 1,
      requestId: "stale-0",
      value: 6,
      now: OPEN_AT + 1_000,
    });
    await lock(admin.id, game.gameId, 1, OPEN_AT + 2_000);
    const previewed = await preview(admin.id, game.gameId, 1, OPEN_AT + 3_000);

    const stale = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: randomUUID(),
      previewHash: "0".repeat(64),
      now: OPEN_AT + 4_000,
    }).catch((error: unknown) => error);
    expect(stale).toMatchObject({ code: "STALE_PREVIEW" });
    const unchangedDay = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(unchangedDay.status).toBe("LOCKED");
    expect(unchangedDay.settleAttemptId).toBeNull();

    const attemptId = randomUUID();
    const begun = await beginSettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: attemptId,
      previewHash: previewed.previewHash,
      now: OPEN_AT + 4_000,
    });
    expect(begun.kind).toBe("begun");

    const context = await loadSettlementContext({
      gameId: game.gameId,
      dayNumber: 1,
      expectedStatus: "SETTLING",
      expectedAttemptId: attemptId,
    });
    const computed = computeSettlement(context);
    await prisma.game.update({
      where: { id: game.gameId },
      data: { revision: { increment: 1 } },
    });

    const conflict = await applySettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      attemptId,
      previewHash: previewed.previewHash,
      context,
      computed,
      now: OPEN_AT + 5_000,
    }).catch((error: unknown) => error);
    expect(conflict).toMatchObject({ code: "GAME_REVISION_CONFLICT" });
    expect(await prisma.gameSnapshot.count()).toBe(0);
    const stillSettling = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(stillSettling.status).toBe("SETTLING");
    expect(stillSettling.settledAt).toBeNull();

    const cleaned = await failSettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      attemptId,
      stage: "apply",
      errorCode: "GAME_REVISION_CONFLICT",
    });
    expect(cleaned).toBe(true);
    const recovered = await prisma.gameDay.findUniqueOrThrow({
      where: { id: stillSettling.id },
    });
    expect(recovered.status).toBe("LOCKED");
    expect(recovered.settleAttemptId).toBeNull();
    expect(recovered.settlementSeed).toBe(stillSettling.settlementSeed);
  });

  it("rejects schemaVersion and rulesVersion mismatches at apply without writing a snapshot", async () => {
    async function prepareBegun() {
      const created = await createGame({ finishAfterDay: 2 });
      await submit({
        gameId: created.game.gameId,
        userId: created.users[0]!.id,
        dayNumber: 1,
        requestId: `version-${crypto.randomUUID()}`,
        value: 3,
        now: OPEN_AT + 1_000,
      });
      await lock(created.admin.id, created.game.gameId, 1, OPEN_AT + 2_000);
      const previewed = await preview(
        created.admin.id,
        created.game.gameId,
        1,
        OPEN_AT + 3_000,
      );
      const attemptId = randomUUID();
      await beginSettle({
        gameId: created.game.gameId,
        dayNumber: 1,
        adminId: created.admin.id,
        settleAttemptId: attemptId,
        previewHash: previewed.previewHash,
        now: OPEN_AT + 4_000,
      });
      const context = await loadSettlementContext({
        gameId: created.game.gameId,
        dayNumber: 1,
        expectedStatus: "SETTLING",
        expectedAttemptId: attemptId,
      });
      const computed = computeSettlement(context);
      return { ...created, previewed, attemptId, context, computed };
    }

    const schemaCase = await prepareBegun();
    await prisma.game.update({
      where: { id: schemaCase.game.gameId },
      data: { schemaVersion: { increment: 1 } },
    });
    const schemaConflict = await applySettle({
      gameId: schemaCase.game.gameId,
      dayNumber: 1,
      adminId: schemaCase.admin.id,
      attemptId: schemaCase.attemptId,
      previewHash: schemaCase.previewed.previewHash,
      context: schemaCase.context,
      computed: schemaCase.computed,
      now: OPEN_AT + 5_000,
    }).catch((error: unknown) => error);
    expect(schemaConflict).toMatchObject({ code: "GAME_REVISION_CONFLICT" });
    expect(await prisma.gameSnapshot.count()).toBe(0);
    await failSettle({
      gameId: schemaCase.game.gameId,
      dayNumber: 1,
      adminId: schemaCase.admin.id,
      attemptId: schemaCase.attemptId,
      stage: "apply",
      errorCode: "GAME_REVISION_CONFLICT",
    });

    const rulesCase = await prepareBegun();
    const gameConfig = await prisma.game.findUniqueOrThrow({
      where: { id: rulesCase.game.gameId },
      select: { config: true },
    });
    await prisma.game.update({
      where: { id: rulesCase.game.gameId },
      data: {
        config: {
          ...(gameConfig.config as Record<string, unknown>),
          rulesVersion: 999,
        } as Prisma.InputJsonValue,
      },
    });
    const rulesConflict = await applySettle({
      gameId: rulesCase.game.gameId,
      dayNumber: 1,
      adminId: rulesCase.admin.id,
      attemptId: rulesCase.attemptId,
      previewHash: rulesCase.previewed.previewHash,
      context: rulesCase.context,
      computed: rulesCase.computed,
      now: OPEN_AT + 5_000,
    }).catch((error: unknown) => error);
    expect(rulesConflict).toMatchObject({ code: "GAME_VERSION_UNSUPPORTED" });
    expect(await prisma.gameSnapshot.count()).toBe(0);
  });

  it("recovers to LOCKED with seed preserved when compute fails, and sends no SSE", async () => {
    const { admin, users, game } = await createGame();
    await submit({
      gameId: game.gameId,
      userId: users[0]!.id,
      dayNumber: 1,
      requestId: "fail-0",
      value: 4,
      now: OPEN_AT + 1_000,
    });
    await lock(admin.id, game.gameId, 1, OPEN_AT + 2_000);
    const previewed = await preview(admin.id, game.gameId, 1, OPEN_AT + 3_000);

    const gameBefore = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { state: true },
    });
    await prisma.game.update({
      where: { id: game.gameId },
      data: {
        state: {
          ...(gameBefore.state as Record<string, unknown>),
          failSettle: true,
        } as Prisma.InputJsonValue,
      },
    });
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });

    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, admin.id, "test-session", (event) => {
      events.push(event);
    });
    const attemptId = randomUUID();
    const failed = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: attemptId,
      previewHash: previewed.previewHash,
      now: OPEN_AT + 4_000,
    }).catch((error: unknown) => error);
    unsubscribe();

    expect(failed).toMatchObject({ code: "SETTLE_FAILED" });
    expect(events).toHaveLength(0);
    const recovered = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    expect(recovered.status).toBe("LOCKED");
    expect(recovered.settleAttemptId).toBeNull();
    expect(recovered.settlementSeed).toBe(dayBefore.settlementSeed);
    expect(recovered.settleError).toBe("SETTLE_FAILED");
    expect(await prisma.gameSnapshot.count()).toBe(0);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_FAILED", targetId: dayBefore.id },
      }),
    ).toBe(1);
  });

  it("exposes the settle route, hides internals, and replays the same attempt", async () => {
    const admin = await signUpAdmin();
    const { game } = await createGame();
    const room = await prisma.room.create({
      data: {
        code: `SETTLE${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        name: "结算房间",
        hostId: admin.userId,
        status: "IN_GAME",
        maxPlayers: 4,
        gameType: "persistent-fixture",
        gameId: game.gameId,
      },
    });
    await lock(admin.userId, game.gameId, 1, OPEN_AT + 2_000);
    const previewed = await preview(admin.userId, game.gameId, 1, OPEN_AT + 3_000);
    const attemptId = randomUUID();
    const path = `/api/admin/games/${game.gameId}/days/1/settle`;
    const params = {
      params: Promise.resolve({ gameId: game.gameId, dayNumber: "1" }),
    };
    const body = {
      settleAttemptId: attemptId,
      previewHash: previewed.previewHash,
    };

    const response = await settleRoute(
      request(path, { method: "POST", headers: admin.headers, body }),
      params,
    );
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      data: {
        settlement: {
          status: string;
          idempotent: boolean;
          previewHash: string;
        };
      };
    };
    expect(payload.data.settlement.status).toBe("FINISHED");
    expect(payload.data.settlement.idempotent).toBe(false);
    expect(payload.data.settlement.previewHash).toBe(previewed.previewHash);
    const roomAfter = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      select: { status: true, version: true },
    });
    expect(roomAfter).toEqual({ status: "FINISHED", version: 1 });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("settlementSeed");
    expect(serialized).not.toContain("\"state\"");
    expect(serialized).not.toContain("\"payload\"");
    expect(serialized).not.toContain("\"snapshot\"");

    const replay = await settleRoute(
      request(path, { method: "POST", headers: admin.headers, body }),
      params,
    );
    expect(replay.status).toBe(200);
    const replayPayload = (await replay.json()) as {
      data: { settlement: { idempotent: boolean } };
    };
    expect(replayPayload.data.settlement.idempotent).toBe(true);
    expect(await prisma.gameSnapshot.count()).toBe(1);

    const different = await settleRoute(
      request(path, {
        method: "POST",
        headers: admin.headers,
        body: { ...body, settleAttemptId: randomUUID() },
      }),
      params,
    );
    expect(different.status).toBe(409);
    expect(
      (await different.json()) as { error: { code: string } },
    ).toMatchObject({ error: { code: "SETTLE_ATTEMPT_CONFLICT" } });

    const guest = cookieHeaders(
      await auth.api.signInAnonymous({ asResponse: true }),
    );
    const guestDenied = await settleRoute(
      request(path, { method: "POST", headers: guest, body }),
      params,
    );
    expect(guestDenied.status).toBe(403);
    const wrongOrigin = await settleRoute(
      request(path, {
        method: "POST",
        headers: admin.headers,
        body,
        origin: "http://evil.example.test",
      }),
      params,
    );
    expect(wrongOrigin.status).toBe(403);
  });
});
