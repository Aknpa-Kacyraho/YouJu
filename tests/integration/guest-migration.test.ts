import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import {
  runGuestLinkMigration,
  type GuestMigrationStep,
} from "@/platform/auth/guest-migration";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("guest link migration", () => {
  it("migrates room, game, chat, and action ownership in one transaction", async () => {
    const anonymous = await createTestUser({
      email: `anon-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });
    const registered = await createTestUser({
      email: `linked-${crypto.randomUUID()}@example.test`,
    });

    const room = await prisma.room.create({
      data: {
        code: "GUEST001",
        name: "游客房",
        hostId: anonymous.id,
        maxPlayers: 2,
        members: { create: { userId: anonymous.id, seat: 0 } },
      },
    });
    await prisma.chatMessage.create({
      data: { roomId: room.id, userId: anonymous.id, body: "游客消息" },
    });
    const game = await prisma.game.create({
      data: {
        gameType: "engine-fixture",
        mode: "QUICK",
        status: "ACTIVE",
        state: { turn: 0 },
        schemaVersion: 1,
        revision: 1,
        seed: "guest-seed",
        createdById: anonymous.id,
        players: {
          create: { userId: anonymous.id, seat: 0, displayName: "游客" },
        },
      },
    });
    await prisma.gameAction.create({
      data: {
        gameId: game.id,
        actionId: "guest-action",
        seq: 1,
        actorId: anonymous.id,
        type: "add",
        payload: { amount: 1 },
        revisionAfter: 1,
      },
    });

    const link = await runGuestLinkMigration({
      anonymousUserId: anonymous.id,
      newUserId: registered.id,
    });

    expect(link.status).toBe("COMPLETED");
    expect(
      (await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).hostId,
    ).toBe(registered.id);
    expect(
      (await prisma.roomMember.findFirstOrThrow({ where: { roomId: room.id } }))
        .userId,
    ).toBe(registered.id);
    expect(
      (await prisma.chatMessage.findFirstOrThrow({ where: { roomId: room.id } }))
        .userId,
    ).toBe(registered.id);
    expect(
      (await prisma.game.findUniqueOrThrow({ where: { id: game.id } }))
        .createdById,
    ).toBe(registered.id);
    expect(
      (await prisma.gamePlayer.findFirstOrThrow({ where: { gameId: game.id } }))
        .userId,
    ).toBe(registered.id);
    expect(
      (await prisma.gameAction.findFirstOrThrow({ where: { gameId: game.id } }))
        .actorId,
    ).toBe(registered.id);
    expect(await prisma.guestLink.count()).toBe(1);
    expect(await prisma.user.count({ where: { id: anonymous.id } })).toBe(1);
  });

  it("rolls back ownership migration on a unique conflict", async () => {
    const anonymous = await createTestUser({
      email: `anon-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });
    const registered = await createTestUser({
      email: `linked-${crypto.randomUUID()}@example.test`,
    });

    const room = await prisma.room.create({
      data: {
        code: "GUEST002",
        name: "冲突房",
        hostId: anonymous.id,
        maxPlayers: 2,
        members: {
          create: [
            { userId: anonymous.id, seat: 0 },
            { userId: registered.id, seat: 1 },
          ],
        },
      },
    });

    await expect(
      runGuestLinkMigration({
        anonymousUserId: anonymous.id,
        newUserId: registered.id,
      }),
    ).rejects.toThrow();

    expect(await prisma.guestLink.count()).toBe(0);
    expect(
      (await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).hostId,
    ).toBe(anonymous.id);
    expect(
      await prisma.roomMember.count({ where: { userId: anonymous.id } }),
    ).toBe(1);
    expect(
      await prisma.roomMember.count({ where: { userId: registered.id } }),
    ).toBe(1);
  });

  it("rolls back platform migration when a step fails", async () => {
    const anonymous = await createTestUser({
      email: `anon-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });
    const registered = await createTestUser({
      email: `linked-${crypto.randomUUID()}@example.test`,
    });

    const failingStep: GuestMigrationStep = async (
      tx: Prisma.TransactionClient,
    ) => {
      await tx.systemCheck.create({
        data: {
          label: "guest-migration-failure",
          payload: { shouldRollBack: true },
        },
      });
      throw new Error("simulated migration failure");
    };

    await expect(
      runGuestLinkMigration(
        { anonymousUserId: anonymous.id, newUserId: registered.id },
        [failingStep],
      ),
    ).rejects.toThrow("simulated migration failure");

    expect(
      await prisma.systemCheck.count({
        where: { label: "guest-migration-failure" },
      }),
    ).toBe(0);
    expect(await prisma.guestLink.count()).toBe(0);
    expect(await prisma.user.count({ where: { id: anonymous.id } })).toBe(1);
  });

  it("is idempotent after a successful migration", async () => {
    const anonymous = await createTestUser({
      email: `anon-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });
    const registered = await createTestUser({
      email: `linked-${crypto.randomUUID()}@example.test`,
    });

    let calls = 0;
    const step: GuestMigrationStep = async (tx: Prisma.TransactionClient) => {
      calls += 1;
      await tx.systemCheck.create({
        data: {
          label: "guest-migration-success",
          payload: { migrated: true },
        },
      });
    };

    const first = await runGuestLinkMigration(
      { anonymousUserId: anonymous.id, newUserId: registered.id },
      [step],
    );
    const second = await runGuestLinkMigration(
      { anonymousUserId: anonymous.id, newUserId: registered.id },
      [step],
    );

    expect(first.id).toBe(second.id);
    expect(calls).toBe(1);
    expect(await prisma.guestLink.count()).toBe(1);
    expect(
      await prisma.systemCheck.count({
        where: { label: "guest-migration-success" },
      }),
    ).toBe(1);
  });
});
