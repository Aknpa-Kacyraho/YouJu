import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import { createPersistentGame } from "@/platform/persistent/create-game";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function participants(count = 4) {
  return Promise.all(
    Array.from({ length: count }, (_, index) =>
      createTestUser({
        email: `idem-player-${index}-${crypto.randomUUID()}@example.test`,
        name: `幂等玩家${index + 1}`,
      }),
    ),
  );
}

async function adminUser() {
  return createTestUser({
    email: `idem-admin-${crypto.randomUUID()}@example.test`,
    name: "幂等管理员",
    role: "ADMIN",
  });
}

describe("persistent game creation idempotency", () => {
  it("replays the same requestId without creating or auditing twice", async () => {
    const admin = await adminUser();
    const users = await participants();
    const requestId = crypto.randomUUID();
    const input = {
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
      requestId,
      now: 1_700_000_000_000,
    };

    const first = await createPersistentGame(input);
    const second = await createPersistentGame(input);

    expect(second).toEqual(first);
    expect(await prisma.game.count()).toBe(1);
    expect(
      await prisma.adminAuditLog.count({
        where: { action: "PERSISTENT_GAME_CREATED" },
      }),
    ).toBe(1);
    const game = await prisma.game.findUniqueOrThrow({
      where: { id: first.gameId },
    });
    expect(game.config).toMatchObject({
      request: { id: requestId, hash: expect.stringMatching(/^[a-f0-9]{64}$/) },
    });
  });

  it("rejects reuse with different participants, config, or admin", async () => {
    const admin = await adminUser();
    const otherAdmin = await adminUser();
    const users = await participants();
    const extra = await createTestUser({
      email: `idem-extra-${crypto.randomUUID()}@example.test`,
      name: "额外玩家",
    });
    const requestId = crypto.randomUUID();
    const base = {
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
      requestId,
    };

    await createPersistentGame(base);

    await expect(
      createPersistentGame({
        ...base,
        participants: [
          ...users.slice(0, 3).map((user) => ({ userId: user.id })),
          { userId: extra.id },
        ],
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });

    await expect(
      createPersistentGame({
        ...base,
        config: { finishAfterDay: 2 },
      }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });

    await expect(
      createPersistentGame({ ...base, adminId: otherAdmin.id }),
    ).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT", status: 409 });
    expect(await prisma.game.count()).toBe(1);
  });

  it("handles concurrent retries with the same requestId", async () => {
    const admin = await adminUser();
    const users = await participants();
    const requestId = crypto.randomUUID();
    const input = {
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
      requestId,
    };

    const [left, right] = await Promise.all([
      createPersistentGame(input),
      createPersistentGame(input),
    ]);
    expect(right.gameId).toBe(left.gameId);
    expect(await prisma.game.count()).toBe(1);
  });

  it("keeps separate games when requestId is omitted", async () => {
    const admin = await adminUser();
    const users = await participants();
    const base = {
      adminId: admin.id,
      gameType: "persistent-fixture",
      participants: users.map((user) => ({ userId: user.id })),
    };
    const first = await createPersistentGame(base);
    const second = await createPersistentGame(base);
    expect(second.gameId).not.toBe(first.gameId);
    expect(await prisma.game.count()).toBe(2);
  });
});
