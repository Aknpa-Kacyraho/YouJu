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
