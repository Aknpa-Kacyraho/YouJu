import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  consumeInvite,
  createInvite,
  getInvite,
  listInvites,
  releaseInvite,
  reserveInvite,
  revokeInvite,
} from "@/platform/invites/service";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seedAdmin() {
  return createTestUser({
    email: `admin-${crypto.randomUUID()}@example.test`,
    name: "Admin",
    role: "ADMIN",
  });
}

describe("invite codes", () => {
  it("reserves, consumes, and keeps the used count", async () => {
    const admin = await seedAdmin();
    const invite = await createInvite(admin.id, { maxUses: 1 });

    const reservation = await reserveInvite(
      invite.code,
      "player@example.test",
    );

    const afterReserve = await prisma.inviteCode.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(afterReserve.usedCount).toBe(1);

    const player = await createTestUser({
      email: `player-${crypto.randomUUID()}@example.test`,
    });

    await consumeInvite(reservation.redemptionId, player.id);

    const redemption = await prisma.inviteRedemption.findUniqueOrThrow({
      where: { id: reservation.redemptionId },
    });
    expect(redemption.status).toBe("CONSUMED");
    expect(redemption.userId).toBe(player.id);
    expect(
      (await prisma.inviteCode.findUniqueOrThrow({ where: { id: invite.id } }))
        .usedCount,
    ).toBe(1);

    // 幂等重复确认不会增加计数。
    await consumeInvite(reservation.redemptionId, player.id);
  });

  it("does not exceed maxUses under concurrent reservations", async () => {
    const admin = await seedAdmin();
    const invite = await createInvite(admin.id, { maxUses: 1 });

    const results = await Promise.allSettled([
      reserveInvite(invite.code, "one@example.test"),
      reserveInvite(invite.code, "two@example.test"),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toBeInstanceOf(AppError);
      expect((rejected.reason as AppError).code).toBe("INVITE_EXHAUSTED");
    }

    const stored = await prisma.inviteCode.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(stored.usedCount).toBe(1);
    expect(
      await prisma.inviteRedemption.count({ where: { inviteId: invite.id } }),
    ).toBe(1);
  });

  it("releases a reservation when registration fails and allows a retry", async () => {
    const admin = await seedAdmin();
    const invite = await createInvite(admin.id, { maxUses: 1 });

    const first = await reserveInvite(invite.code, "retry@example.test");
    await releaseInvite(first.redemptionId);

    const afterRelease = await prisma.inviteCode.findUniqueOrThrow({
      where: { id: invite.id },
    });
    expect(afterRelease.usedCount).toBe(0);

    const second = await reserveInvite(invite.code, "retry@example.test");
    expect(second.redemptionId).not.toBe(first.redemptionId);

    // 重复释放不会重复扣减。
    await releaseInvite(first.redemptionId);
    expect(
      (await prisma.inviteCode.findUniqueOrThrow({ where: { id: invite.id } }))
        .usedCount,
    ).toBe(1);
  });

  it("rejects revoked, expired, and exhausted invites", async () => {
    const admin = await seedAdmin();

    const revoked = await createInvite(admin.id, { maxUses: 1 });
    await revokeInvite(admin.id, revoked.id);
    await expect(
      reserveInvite(revoked.code, "revoked@example.test"),
    ).rejects.toMatchObject({ code: "INVITE_REVOKED" });

    const expired = await prisma.inviteCode.create({
      data: {
        code: "EXPIREDCODE1",
        createdById: admin.id,
        maxUses: 1,
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await expect(
      reserveInvite(expired.code, "expired@example.test"),
    ).rejects.toMatchObject({ code: "INVITE_EXPIRED" });

    const exhausted = await createInvite(admin.id, { maxUses: 1 });
    await reserveInvite(exhausted.code, "first@example.test");
    await expect(
      reserveInvite(exhausted.code, "second@example.test"),
    ).rejects.toMatchObject({ code: "INVITE_EXHAUSTED" });
  });

  it("lists usage with masked emails and returns detail", async () => {
    const admin = await seedAdmin();
    const invite = await createInvite(admin.id, {
      maxUses: 2,
      note: "friends",
    });
    const reservation = await reserveInvite(invite.code, "someone@example.test");
    const player = await createTestUser({
      email: `someone-${crypto.randomUUID()}@example.test`,
    });
    await consumeInvite(reservation.redemptionId, player.id);

    const list = await listInvites();
    const listed = list.find((item) => item.id === invite.id);
    expect(listed?.remaining).toBe(1);
    expect(listed?.redemptions[0]?.email).toBe("s***@example.test");

    const detail = await getInvite(invite.id);
    expect(detail.redemptions[0]?.status).toBe("CONSUMED");
  });
});
