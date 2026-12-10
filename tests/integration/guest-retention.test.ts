import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import {
  deleteStaleGuestUsers,
  listStaleGuestUsers,
} from "@/platform/auth/guest-retention";
import { createRoom, joinRoom } from "@/platform/rooms/service";
import { createTestUser, resetDatabase } from "../helpers/db";

const HOUR_MS = 60 * 60_000;
const now = Date.now();
const stale = new Date(now - 25 * HOUR_MS);

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function staleGuest() {
  const guest = await createTestUser({
    email: `stale-guest-${crypto.randomUUID()}@example.test`,
    name: "临时游客",
    isAnonymous: true,
  });
  await prisma.user.update({
    where: { id: guest.id },
    data: { createdAt: stale },
  });
  return guest;
}

describe("guest retention", () => {
  it("deletes an unreferenced guest after 24 hours", async () => {
    const guest = await staleGuest();

    expect(await listStaleGuestUsers(now)).toContain(guest.id);
    expect(await deleteStaleGuestUsers(now)).toBe(1);
    expect(
      await prisma.user.findUnique({ where: { id: guest.id } }),
    ).toBeNull();
  });

  it("keeps a guest with an active session", async () => {
    const guest = await staleGuest();
    await prisma.session.create({
      data: {
        id: crypto.randomUUID(),
        token: crypto.randomUUID(),
        expiresAt: new Date(now + HOUR_MS),
        userId: guest.id,
      },
    });

    expect(await listStaleGuestUsers(now)).not.toContain(guest.id);
    expect(await deleteStaleGuestUsers(now)).toBe(0);
  });

  it("keeps a guest referenced by a room", async () => {
    const host = await createTestUser({
      email: `guest-retention-host-${crypto.randomUUID()}@example.test`,
    });
    const guest = await staleGuest();
    const room = await createRoom(host.id, {
      name: "游客保留测试",
      maxPlayers: 2,
    });
    await joinRoom(room.code, guest.id);

    expect(await listStaleGuestUsers(now)).not.toContain(guest.id);
    expect(await deleteStaleGuestUsers(now)).toBe(0);
  });

  it("keeps a recent guest", async () => {
    const guest = await createTestUser({
      email: `recent-guest-${crypto.randomUUID()}@example.test`,
      name: "刚来的游客",
      isAnonymous: true,
    });

    expect(await listStaleGuestUsers(now)).not.toContain(guest.id);
  });
});
