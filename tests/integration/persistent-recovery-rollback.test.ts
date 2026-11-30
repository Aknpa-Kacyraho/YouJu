import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/platform/auth/auth";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { submitPersistent } from "@/platform/persistent/submission-service";
import {
  pauseOpenDay,
  pausePersistentDay,
  resumePersistentDay,
} from "@/platform/persistent/day-service";
import { lockDay } from "@/platform/persistent/settlement/lock";
import { previewDay } from "@/platform/persistent/settlement/preview";
import {
  beginSettle,
  settleDay,
} from "@/platform/persistent/settlement/settle";
import {
  computeSettlement,
  loadSettlementContext,
} from "@/platform/persistent/settlement/context";
import { applySettle } from "@/platform/persistent/settlement/apply";
import { recoverSettlingDays } from "@/platform/persistent/settlement/recovery";
import { rollbackDay } from "@/platform/persistent/settlement/rollback";
import {
  SYSTEM_ACTOR_ID,
  ensureSystemActor,
} from "@/platform/audit/system-actor";
import { gameHub, type GameEvent } from "@/platform/realtime/game-hub";
import { roomHub, type RoomEvent } from "@/platform/realtime/room-hub";
import { createTestUser, resetDatabase } from "../helpers/db";
import { grantAdminWithTotp } from "../helpers/admin";
import { POST as rollbackRoute } from "@/app/api/admin/games/[gameId]/days/[dayNumber]/rollback/route";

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
      email: `p3-recovery-admin-${crypto.randomUUID()}@example.test`,
      password: "CorrectHorseBattery9!",
      name: "恢复管理员",
    },
    asResponse: true,
  });
  const headers = cookieHeaders(response);
  const session = await auth.api.getSession({ headers });
  await grantAdminWithTotp(session!.user.id);
  return { headers, userId: session!.user.id };
}

async function createGame(input?: {
  config?: unknown;
  totalDays?: number;
}) {
  const admin = await createTestUser({
    email: `p3-recovery-host-${crypto.randomUUID()}@example.test`,
    role: "ADMIN",
  });
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `p3-recovery-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `恢复玩家${index + 1}`,
      }),
    ),
  );
  const game = await createPersistentGame({
    adminId: admin.id,
    gameType: "persistent-fixture",
    participants: users.map((user) => ({ userId: user.id })),
    config: input?.config,
    cycle: {
      totalDays: input?.totalDays ?? 3,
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

async function prepareSettlingDay() {
  const created = await createGame({ config: { finishAfterDay: 3 } });
  await submit({
    gameId: created.game.gameId,
    userId: created.users[0]!.id,
    dayNumber: 1,
    requestId: `recovery-${crypto.randomUUID()}`,
    value: 5,
    now: OPEN_AT + 1_000,
  });
  await lockDay({
    gameId: created.game.gameId,
    dayNumber: 1,
    adminId: created.admin.id,
    now: OPEN_AT + 2_000,
  });
  const previewed = await previewDay({
    gameId: created.game.gameId,
    dayNumber: 1,
    adminId: created.admin.id,
    now: OPEN_AT + 3_000,
  });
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

async function settleDayOne(input?: { finishAfterDay?: number; totalDays?: number }) {
  const created = await createGame({
    config: { finishAfterDay: input?.finishAfterDay ?? 3 },
    totalDays: input?.totalDays ?? 3,
  });
  await submit({
    gameId: created.game.gameId,
    userId: created.users[0]!.id,
    dayNumber: 1,
    requestId: `settle-${crypto.randomUUID()}`,
    value: 5,
    now: OPEN_AT + 1_000,
  });
  await lockDay({
    gameId: created.game.gameId,
    dayNumber: 1,
    adminId: created.admin.id,
    now: OPEN_AT + 2_000,
  });
  const previewed = await previewDay({
    gameId: created.game.gameId,
    dayNumber: 1,
    adminId: created.admin.id,
    now: OPEN_AT + 3_000,
  });
  const attemptId = randomUUID();
  const settlement = await settleDay({
    gameId: created.game.gameId,
    dayNumber: 1,
    adminId: created.admin.id,
    settleAttemptId: attemptId,
    previewHash: previewed.previewHash,
    now: OPEN_AT + 5_000,
  });
  return { ...created, previewed, attemptId, settlement };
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

describe("P3-3-3 RECOVERY", () => {
  it("recovers SETTLING to LOCKED without applying, and preserves seed/preview", async () => {
    const { admin, game, previewed, attemptId } = await prepareSettlingDay();
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(dayBefore.status).toBe("SETTLING");

    const recovered = await recoverSettlingDays(OPEN_AT + 6_000);
    expect(recovered).toBe(1);

    const dayAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    expect(dayAfter.status).toBe("LOCKED");
    expect(dayAfter.settleAttemptId).toBeNull();
    expect(dayAfter.settleStartedAt).toBeNull();
    expect(dayAfter.settlementSeed).toBe(dayBefore.settlementSeed);
    expect(dayAfter.previewHash).toBe(previewed.previewHash);
    expect(dayAfter.settleError).toBe("interrupted");
    expect(dayAfter.interruptedAt?.getTime()).toBe(OPEN_AT + 6_000);
    expect(await prisma.gameSnapshot.count()).toBe(0);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_INTERRUPTED", targetId: dayBefore.id },
      }),
    ).toBe(1);
    const interruptedAudit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "SETTLE_INTERRUPTED", targetId: dayBefore.id },
    });
    expect(interruptedAudit.actorId).toBe(SYSTEM_ACTOR_ID);
    expect(interruptedAudit.detail).toMatchObject({ actorType: "SYSTEM" });
    const systemActor = await prisma.user.findUniqueOrThrow({
      where: { id: SYSTEM_ACTOR_ID },
      select: { name: true, role: true, status: true },
    });
    expect(systemActor).toEqual({
      name: "SYSTEM",
      role: "PLAYER",
      status: "SUSPENDED",
    });

    expect(await recoverSettlingDays(OPEN_AT + 7_000)).toBe(0);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "SETTLE_INTERRUPTED", targetId: dayBefore.id },
      }),
    ).toBe(1);

    const retry = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: randomUUID(),
      previewHash: previewed.previewHash,
      now: OPEN_AT + 8_000,
    });
    expect(retry.idempotent).toBe(false);
    expect(retry.attemptId).not.toBe(attemptId);
  });

  it("does not touch an already SETTLED day", async () => {
    const { game } = await settleDayOne({ finishAfterDay: 1 });
    expect(await recoverSettlingDays(OPEN_AT + 20_000)).toBe(0);
    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    expect(day.status).toBe("SETTLED");
    expect(await prisma.gameSnapshot.count()).toBe(1);
  });

  it("creates the SYSTEM actor idempotently and refuses attribute drift", async () => {
    const [first, second] = await Promise.all([
      ensureSystemActor(),
      ensureSystemActor(),
    ]);
    expect(first).toBe(SYSTEM_ACTOR_ID);
    expect(second).toBe(SYSTEM_ACTOR_ID);
    expect(
      await prisma.user.count({ where: { id: SYSTEM_ACTOR_ID } }),
    ).toBe(1);

    await prisma.user.update({
      where: { id: SYSTEM_ACTOR_ID },
      data: { name: "Mallory" },
    });
    await expect(ensureSystemActor()).rejects.toThrow(
      "unexpected attributes",
    );
  });

  it("competes safely with applySettle", async () => {
    const { admin, game, previewed, attemptId, context, computed } =
      await prepareSettlingDay();
    const results = await Promise.allSettled([
      recoverSettlingDays(OPEN_AT + 6_000),
      applySettle({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        attemptId,
        previewHash: previewed.previewHash,
        context,
        computed,
        now: OPEN_AT + 6_000,
      }),
    ]);
    expect(results).toHaveLength(2);

    const day = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const snapshots = await prisma.gameSnapshot.count({
      where: { gameId: game.gameId },
    });
    if (day.status === "SETTLED") {
      expect(snapshots).toBe(1);
      expect(day.settleAttemptId).toBe(attemptId);
    } else {
      expect(day.status).toBe("LOCKED");
      expect(snapshots).toBe(0);
      expect(day.settleAttemptId).toBeNull();
    }
  });
});

describe("P3-3-3 ROLLBACK", () => {
  it("restores state, increments revision, voids next day, and re-settles reusing it", async () => {
    const { admin, game, attemptId, settlement } = await settleDayOne({
      finishAfterDay: 3,
    });
    const dayOne = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const nextBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 2 },
    });
    const snapshot = await prisma.gameSnapshot.findUniqueOrThrow({
      where: {
        gameId_settleAttemptId: {
          gameId: game.gameId,
          settleAttemptId: attemptId,
        },
      },
    });
    expect(settlement.nextDay?.dayNumber).toBe(2);

    const rollbackAt = OPEN_AT + 10_000;
    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, admin.id, "test-session", (event) => {
      events.push(event);
    });
    const rollback = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      reason: "测试回滚",
      now: rollbackAt,
    });
    unsubscribe();
    expect(rollback).toMatchObject({
      status: "LOCKED",
      revision: 2,
      voidedDayNumber: 2,
    });
    expect(events).toEqual([
      {
        type: "day.updated",
        data: { gameId: game.gameId, dayNumber: 1, status: "LOCKED" },
      },
      {
        type: "game.updated",
        data: { gameId: game.gameId, revision: 2, status: "ACTIVE" },
      },
    ]);

    const gameAfterRollback = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: {
        state: true,
        revision: true,
        status: true,
        outcome: true,
        finishedAt: true,
      },
    });
    expect(gameAfterRollback.revision).toBe(2);
    expect(gameAfterRollback.status).toBe("ACTIVE");
    expect(gameAfterRollback.outcome).toBeNull();
    expect(gameAfterRollback.finishedAt).toBeNull();
    expect(gameAfterRollback.state).toEqual(snapshot.state);

    const dayOneAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayOne.id },
    });
    expect(dayOneAfter.status).toBe("LOCKED");
    expect(dayOneAfter.settleAttemptId).toBeNull();
    expect(dayOneAfter.report).toBeNull();
    expect(dayOneAfter.rolledBackAt?.getTime()).toBe(rollbackAt);
    expect(dayOneAfter.settlementSeed).toBe(dayOne.settlementSeed);
    expect(dayOneAfter.previewHash).toBe(dayOne.previewHash);

    const nextAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: nextBefore.id },
    });
    expect(nextAfter.voidedAt?.getTime()).toBe(rollbackAt);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "ROLLBACK_APPLIED", targetId: dayOne.id },
      }),
    ).toBe(1);
    const rollbackAudit = await prisma.adminAuditLog.findFirstOrThrow({
      where: { action: "ROLLBACK_APPLIED", targetId: dayOne.id },
    });
    expect(rollbackAudit.actorId).toBe(admin.id);

    const oldAttemptReuse = await beginSettle({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: attemptId,
      previewHash: dayOne.previewHash!,
      now: OPEN_AT + 10_500,
    }).catch((error: unknown) => error);
    expect(oldAttemptReuse).toMatchObject({
      code: "SETTLE_ATTEMPT_CONFLICT",
    });

    const newPreview = await previewDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      now: OPEN_AT + 11_000,
    });
    expect(newPreview.previewHash).not.toBe(dayOne.previewHash);
    const newAttempt = randomUUID();
    const resettled = await settleDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      settleAttemptId: newAttempt,
      previewHash: newPreview.previewHash,
      now: OPEN_AT + 12_000,
    });
    expect(resettled.revision).toBe(3);
    expect(resettled.nextDay?.dayNumber).toBe(2);
    expect(resettled.nextDay?.opensAt.getTime()).toBe(OPEN_AT + 12_000);

    const dayTwoCount = await prisma.gameDay.count({
      where: { gameId: game.gameId, dayNumber: 2 },
    });
    expect(dayTwoCount).toBe(1);
    const reused = await prisma.gameDay.findUniqueOrThrow({
      where: { id: nextBefore.id },
    });
    expect(reused.voidedAt).toBeNull();
    expect(reused.status).toBe("OPEN");
    expect(reused.opensAt?.getTime()).toBe(OPEN_AT + 12_000);
    expect(await prisma.gameSnapshot.count()).toBe(2);
    const snapshots = await prisma.gameSnapshot.findMany({
      where: { gameId: game.gameId },
      orderBy: { createdAt: "asc" },
    });
    expect(snapshots.map((item) => item.label)).toEqual([
      "before-day-1",
      "before-day-1",
    ]);
    expect(snapshots.map((item) => item.settleAttemptId)).toEqual([
      attemptId,
      newAttempt,
    ]);
  });

  it("rejects rollback when the next day has a valid submission", async () => {
    const { admin, users, game } = await settleDayOne({ finishAfterDay: 3 });
    await submit({
      gameId: game.gameId,
      userId: users[1]!.id,
      dayNumber: 2,
      requestId: "rollback-next",
      value: 7,
      now: OPEN_AT + 6_000,
    });
    const dayOneBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const nextBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 2 },
    });

    const rejected = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      reason: "不应允许",
      now: OPEN_AT + 7_000,
    }).catch((error: unknown) => error);
    expect(rejected).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });

    const dayOneAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayOneBefore.id },
    });
    const nextAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: nextBefore.id },
    });
    expect(dayOneAfter.status).toBe("SETTLED");
    expect(nextAfter.voidedAt).toBeNull();
  });

  it("keeps rollback and a concurrent next-day submission consistent", async () => {
    const { admin, users, game } = await settleDayOne({ finishAfterDay: 3 });
    const nextBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 2 },
    });

    const [rollbackResult, submitResult] = await Promise.allSettled([
      rollbackDay({
        gameId: game.gameId,
        dayNumber: 1,
        adminId: admin.id,
        reason: "并发回滚",
        now: OPEN_AT + 6_000,
      }),
      submit({
        gameId: game.gameId,
        userId: users[1]!.id,
        dayNumber: 2,
        requestId: "concurrent-rollback-submit",
        value: 8,
        now: OPEN_AT + 6_000,
      }),
    ]);
    expect([rollbackResult.status, submitResult.status]).toContain("fulfilled");

    const dayOneAfter = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const nextAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: nextBefore.id },
    });
    const validSubmissions = await prisma.submission.count({
      where: {
        dayId: nextBefore.id,
        revisions: { some: { invalidatedAt: null } },
      },
    });

    if (dayOneAfter.status === "LOCKED") {
      expect(nextAfter.voidedAt).not.toBeNull();
      expect(validSubmissions).toBe(0);
    } else {
      expect(dayOneAfter.status).toBe("SETTLED");
      expect(nextAfter.voidedAt).toBeNull();
      expect([0, 1]).toContain(validSubmissions);
    }
  });

  it("rejects rollback when the associated room is CLOSED, with no partial writes or SSE", async () => {
    const { admin, game } = await settleDayOne({ finishAfterDay: 1 });
    const room = await prisma.room.create({
      data: {
        code: `CLOSED${crypto.randomUUID().slice(0, 7).toUpperCase()}`,
        name: "已关闭房间",
        hostId: admin.id,
        status: "CLOSED",
        maxPlayers: 4,
        gameType: "persistent-fixture",
        gameId: game.gameId,
      },
    });
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const gameBefore = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { status: true, revision: true },
    });
    const gameEvents: GameEvent[] = [];
    const roomEvents: RoomEvent[] = [];
    const unsubscribeGame = gameHub.subscribe(
      game.gameId,
      admin.id,
      "test-session-game",
      (event) => gameEvents.push(event),
    );
    const unsubscribeRoom = roomHub.subscribe(
      room.code,
      admin.id,
      "test-session-room",
      (event) => roomEvents.push(event),
    );

    const rejected = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      reason: "房间已关闭",
      now: OPEN_AT + 20_000,
    }).catch((error: unknown) => error);
    unsubscribeGame();
    unsubscribeRoom();

    expect(rejected).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });
    const dayAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    const gameAfter = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { status: true, revision: true },
    });
    const roomAfter = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      select: { status: true, version: true },
    });
    expect(dayAfter.status).toBe("SETTLED");
    expect(gameAfter).toEqual(gameBefore);
    expect(roomAfter).toEqual({ status: "CLOSED", version: 0 });
    expect(gameEvents).toHaveLength(0);
    expect(roomEvents).toHaveLength(0);
  });

  it("rejects rollback without an authenticated admin actor and writes nothing", async () => {
    const { game } = await settleDayOne({ finishAfterDay: 3 });
    const dayBefore = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: game.gameId, dayNumber: 1 },
    });
    const gameBefore = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { revision: true, status: true },
    });
    const events: GameEvent[] = [];
    const unsubscribe = gameHub.subscribe(game.gameId, "observer", "test-session-observer", (event) => {
      events.push(event);
    });

    const rejected = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: "missing-admin",
      reason: "无操作人",
      now: OPEN_AT + 10_000,
    }).catch((error: unknown) => error);
    unsubscribe();

    expect(rejected).toMatchObject({ code: "FORBIDDEN" });
    const dayAfter = await prisma.gameDay.findUniqueOrThrow({
      where: { id: dayBefore.id },
    });
    const gameAfter = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { revision: true, status: true },
    });
    expect(dayAfter.status).toBe("SETTLED");
    expect(gameAfter).toEqual(gameBefore);
    expect(events).toHaveLength(0);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "ROLLBACK_APPLIED", targetId: dayBefore.id },
      }),
    ).toBe(0);
  });

  it("rejects non-latest, PAUSED, and revision-mismatched rollback", async () => {
    const { admin, users, game } = await settleDayOne({ finishAfterDay: 2 });
    await submit({
      gameId: game.gameId,
      userId: users[1]!.id,
      dayNumber: 2,
      requestId: "second-settle",
      value: 8,
      now: OPEN_AT + 6_000,
    });
    await lockDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      now: OPEN_AT + 7_000,
    });
    const secondPreview = await previewDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      now: OPEN_AT + 8_000,
    });
    await settleDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      settleAttemptId: randomUUID(),
      previewHash: secondPreview.previewHash,
      now: OPEN_AT + 9_000,
    });

    const notLatest = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      reason: "不是最近",
      now: OPEN_AT + 10_000,
    }).catch((error: unknown) => error);
    expect(notLatest).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });

    await prisma.gameDay.updateMany({
      where: { gameId: game.gameId, dayNumber: 2 },
      data: { status: "PAUSED" },
    });
    const paused = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      reason: "暂停中",
      now: OPEN_AT + 11_000,
    }).catch((error: unknown) => error);
    expect(paused).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });

    await prisma.gameDay.updateMany({
      where: { gameId: game.gameId, dayNumber: 2 },
      data: { status: "SETTLED" },
    });
    await prisma.game.update({
      where: { id: game.gameId },
      data: { revision: { increment: 1 } },
    });
    const revisionMismatch = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 2,
      adminId: admin.id,
      reason: "revision 已变",
      now: OPEN_AT + 12_000,
    }).catch((error: unknown) => error);
    expect(revisionMismatch).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });
  });

  it("rolls back a finished game and restores ACTIVE state", async () => {
    const { admin, game } = await settleDayOne({ finishAfterDay: 1 });
    const gameFinished = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { status: true, revision: true, outcome: true },
    });
    expect(gameFinished.status).toBe("FINISHED");
    expect(gameFinished.outcome).not.toBeNull();

    const rollback = await rollbackDay({
      gameId: game.gameId,
      dayNumber: 1,
      adminId: admin.id,
      reason: "撤销最终结算",
      now: OPEN_AT + 20_000,
    });
    expect(rollback.voidedDayNumber).toBeNull();
    expect(rollback.revision).toBe(gameFinished.revision + 1);

    const gameAfter = await prisma.game.findUniqueOrThrow({
      where: { id: game.gameId },
      select: { status: true, outcome: true, finishedAt: true },
    });
    expect(gameAfter.status).toBe("ACTIVE");
    expect(gameAfter.outcome).toBeNull();
    expect(gameAfter.finishedAt).toBeNull();
    expect(
      await prisma.gameDay.count({
        where: { gameId: game.gameId, dayNumber: 2 },
      }),
    ).toBe(0);
  });
});

describe("P3-3-3 LOCKED pause/resume", () => {
  it("pauses and resumes a LOCKED day without changing closesAt, and blocks settlement operations", async () => {
    const created = await createGame({ config: { finishAfterDay: 3 } });
    await submit({
      gameId: created.game.gameId,
      userId: created.users[0]!.id,
      dayNumber: 1,
      requestId: "locked-pause",
      value: 4,
      now: OPEN_AT + 1_000,
    });
    await lockDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 2_000,
    });
    const locked = await prisma.gameDay.findFirstOrThrow({
      where: { gameId: created.game.gameId, dayNumber: 1 },
    });

    const paused = await pausePersistentDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 3_000,
    });
    expect(paused).toMatchObject({
      status: "PAUSED",
      pausedFrom: "LOCKED",
      pausedRemainingMs: null,
    });
    expect(paused.closesAt?.getTime()).toBe(locked.closesAt?.getTime());

    const previewDenied = await previewDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 4_000,
    }).catch((error: unknown) => error);
    expect(previewDenied).toMatchObject({ code: "DAY_PAUSED" });

    const beginDenied = await beginSettle({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      settleAttemptId: randomUUID(),
      previewHash: "0".repeat(64),
      now: OPEN_AT + 4_000,
    }).catch((error: unknown) => error);
    expect(beginDenied).toMatchObject({ code: "DAY_PAUSED" });

    const rollbackDenied = await rollbackDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      reason: "暂停中",
      now: OPEN_AT + 4_000,
    }).catch((error: unknown) => error);
    expect(rollbackDenied).toMatchObject({ code: "ROLLBACK_NOT_ALLOWED" });

    const resume = await resumePersistentDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 5_000,
    });
    expect(resume).toMatchObject({
      status: "LOCKED",
      pausedFrom: null,
    });
    expect(resume.closesAt?.getTime()).toBe(locked.closesAt?.getTime());

    const openOnly = await pauseOpenDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 5_000,
    }).catch((error: unknown) => error);
    expect(openOnly).toMatchObject({ code: "DAY_NOT_OPEN" });
  });
});

describe("P3-3-3 rollback route", () => {
  it("exposes rollback with admin/origin checks and no secrets", async () => {
    const admin = await signUpAdmin();
    const created = await createGame({ config: { finishAfterDay: 1 } });
    const room = await prisma.room.create({
      data: {
        code: `ROLLBACK${crypto.randomUUID().slice(0, 6).toUpperCase()}`,
        name: "回滚房间",
        hostId: admin.userId,
        status: "IN_GAME",
        maxPlayers: 4,
        gameType: "persistent-fixture",
        gameId: created.game.gameId,
      },
    });
    await submit({
      gameId: created.game.gameId,
      userId: created.users[0]!.id,
      dayNumber: 1,
      requestId: "route-rollback",
      value: 6,
      now: OPEN_AT + 1_000,
    });
    await lockDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 2_000,
    });
    const previewed = await previewDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      now: OPEN_AT + 3_000,
    });
    await settleDay({
      gameId: created.game.gameId,
      dayNumber: 1,
      adminId: created.admin.id,
      settleAttemptId: randomUUID(),
      previewHash: previewed.previewHash,
      now: OPEN_AT + 5_000,
    });
    const roomAfterSettle = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      select: { status: true, version: true },
    });
    expect(roomAfterSettle).toEqual({ status: "FINISHED", version: 1 });

    const path = `/api/admin/games/${created.game.gameId}/days/1/rollback`;
    const params = {
      params: Promise.resolve({
        gameId: created.game.gameId,
        dayNumber: "1",
      }),
    };
    const roomEvents: RoomEvent[] = [];
    const unsubscribeRoom = roomHub.subscribe(
      room.code,
      admin.userId,
      "test-session-room-route",
      (event) => {
        roomEvents.push(event);
      },
    );
    const response = await rollbackRoute(
      request(path, {
        method: "POST",
        headers: admin.headers,
        body: { reason: "路由回滚" },
      }),
      params,
    );
    unsubscribeRoom();
    expect(response.status).toBe(200);
    const payload = (await response.json()) as {
      data: {
        rollback: {
          status: string;
          revision: number;
          voidedDayNumber: number | null;
        };
      };
    };
    expect(payload.data.rollback).toMatchObject({
      status: "LOCKED",
      revision: 2,
      voidedDayNumber: null,
    });
    const roomAfterRollback = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
      select: { status: true, version: true },
    });
    expect(roomAfterRollback).toEqual({ status: "IN_GAME", version: 2 });
    expect(roomEvents).toEqual([
      {
        type: "room.updated",
        data: { code: room.code, version: 2, status: "IN_GAME" },
      },
    ]);
    const rollbackAudit = await prisma.adminAuditLog.findFirstOrThrow({
      where: {
        action: "ROLLBACK_APPLIED",
        targetId: (
          await prisma.gameDay.findFirstOrThrow({
            where: { gameId: created.game.gameId, dayNumber: 1 },
          })
        ).id,
      },
    });
    expect(rollbackAudit.actorId).toBe(admin.userId);

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("\"state\"");
    expect(serialized).not.toContain("\"snapshot\"");
    expect(serialized).not.toContain("\"settlementSeed\"");
    expect(serialized).not.toContain("\"room\"");

    const missingReason = await rollbackRoute(
      request(path, {
        method: "POST",
        headers: admin.headers,
        body: {},
      }),
      params,
    );
    expect(missingReason.status).toBe(400);
    const wrongOrigin = await rollbackRoute(
      request(path, {
        method: "POST",
        headers: admin.headers,
        body: { reason: "错误来源" },
        origin: "http://evil.example.test",
      }),
      params,
    );
    expect(wrongOrigin.status).toBe(403);

    const guest = cookieHeaders(
      await auth.api.signInAnonymous({ asResponse: true }),
    );
    const guestDenied = await rollbackRoute(
      request(path, {
        method: "POST",
        headers: guest,
        body: { reason: "游客" },
      }),
      params,
    );
    expect(guestDenied.status).toBe(403);
  });
});
