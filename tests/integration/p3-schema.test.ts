import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createGameFixture() {
  const host = await createTestUser({
    email: `p3-host-${crypto.randomUUID()}@example.test`,
    name: "长期房主",
  });
  const game = await prisma.game.create({
    data: {
      gameType: "persistent-fixture",
      mode: "PERSISTENT",
      status: "ACTIVE",
      state: { dayNumber: 1 },
      schemaVersion: 1,
      revision: 0,
      seed: "p3-seed",
      createdById: host.id,
    },
  });
  const player = await prisma.gamePlayer.create({
    data: {
      gameId: game.id,
      userId: host.id,
      seat: 0,
      displayName: "长期玩家",
    },
  });
  return { host, game, player };
}

describe("P3 persistent schema constraints", () => {
  it("allows only one active current day per game, excluding settled/voided days", async () => {
    const { game } = await createGameFixture();
    const first = await prisma.gameDay.create({
      data: { gameId: game.id, dayNumber: 1, status: "OPEN" },
    });

    await expect(
      prisma.gameDay.create({
        data: { gameId: game.id, dayNumber: 2, status: "LOCKED" },
      }),
    ).rejects.toThrow();

    await prisma.gameDay.update({
      where: { id: first.id },
      data: { status: "SETTLED", settledRevision: 1 },
    });
    const second = await prisma.gameDay.create({
      data: { gameId: game.id, dayNumber: 2, status: "OPEN" },
    });

    await prisma.gameDay.update({
      where: { id: second.id },
      data: { voidedAt: new Date() },
    });
    await expect(
      prisma.gameDay.create({
        data: { gameId: game.id, dayNumber: 3, status: "OPEN" },
      }),
    ).resolves.toBeDefined();

    expect(await prisma.gameDay.count({ where: { gameId: game.id } })).toBe(3);
  });

  it("keeps one logical submission per player per day and one active revision", async () => {
    const { game, player } = await createGameFixture();
    const day = await prisma.gameDay.create({
      data: { gameId: game.id, dayNumber: 1, status: "OPEN" },
    });

    const submission = await prisma.submission.create({
      data: { gameId: game.id, dayId: day.id, gamePlayerId: player.id },
    });
    await expect(
      prisma.submission.create({
        data: { gameId: game.id, dayId: day.id, gamePlayerId: player.id },
      }),
    ).rejects.toThrow();

    const firstRevision = await prisma.submissionRevision.create({
      data: {
        submissionId: submission.id,
        revision: 1,
        requestId: "request-1",
        payload: { value: 4 },
      },
    });
    await expect(
      prisma.submissionRevision.create({
        data: {
          submissionId: submission.id,
          revision: 2,
          requestId: "request-2",
          payload: { value: 5 },
        },
      }),
    ).rejects.toThrow();

    await prisma.submissionRevision.update({
      where: { id: firstRevision.id },
      data: { invalidatedAt: new Date() },
    });
    await prisma.submissionRevision.create({
      data: {
        submissionId: submission.id,
        revision: 2,
        requestId: "request-2",
        payload: { value: 5 },
      },
    });
    await expect(
      prisma.submissionRevision.create({
        data: {
          submissionId: submission.id,
          revision: 3,
          requestId: "request-3",
          payload: { value: 6 },
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.submissionRevision.create({
        data: {
          submissionId: submission.id,
          revision: 3,
          requestId: "request-1",
          payload: { value: 6 },
        },
      }),
    ).rejects.toThrow();
  });

  it("rejects a submission whose day and player belong to different games", async () => {
    const first = await createGameFixture();
    const second = await createGameFixture();
    const day = await prisma.gameDay.create({
      data: { gameId: first.game.id, dayNumber: 1, status: "OPEN" },
    });

    await expect(
      prisma.submission.create({
        data: {
          gameId: first.game.id,
          dayId: day.id,
          gamePlayerId: second.player.id,
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.submission.create({
        data: {
          gameId: second.game.id,
          dayId: day.id,
          gamePlayerId: second.player.id,
        },
      }),
    ).rejects.toThrow();
  });

  it("enforces snapshot attempt uniqueness and cascades from game", async () => {
    const { host, game, player } = await createGameFixture();
    const day = await prisma.gameDay.create({
      data: { gameId: game.id, dayNumber: 1, status: "LOCKED" },
    });
    await prisma.submission.create({
      data: { gameId: game.id, dayId: day.id, gamePlayerId: player.id },
    });
    await prisma.submissionRevision.create({
      data: {
        submissionId: (
          await prisma.submission.findFirstOrThrow({
            where: { dayId: day.id },
          })
        ).id,
        revision: 1,
        requestId: "snapshot-request",
        payload: { value: 1 },
      },
    });
    await prisma.gameSnapshot.create({
      data: {
        gameId: game.id,
        dayNumber: 1,
        label: "before-day-1",
        settleAttemptId: "attempt-1",
        gameRevision: 0,
        schemaVersion: 1,
        state: { dayNumber: 1 },
        status: "ACTIVE",
        createdById: host.id,
      },
    });
    await expect(
      prisma.gameSnapshot.create({
        data: {
          gameId: game.id,
          dayNumber: 2,
          label: "before-day-2",
          settleAttemptId: "attempt-1",
          gameRevision: 0,
          schemaVersion: 1,
          state: { dayNumber: 1 },
          status: "ACTIVE",
          createdById: host.id,
        },
      }),
    ).rejects.toThrow();

    await prisma.game.delete({ where: { id: game.id } });
    expect(await prisma.gameDay.count()).toBe(0);
    expect(await prisma.submission.count()).toBe(0);
    expect(await prisma.submissionRevision.count()).toBe(0);
    expect(await prisma.gameSnapshot.count()).toBe(0);
  });
});
