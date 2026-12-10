import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import {
  closeRoom,
  createRoom,
  getMessages,
  getRoomView,
  joinRoom,
  kickMember,
  leaveRoom,
  postMessage,
} from "@/platform/rooms/service";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createHostedRoom(maxPlayers = 4) {
  const host = await createTestUser({
    email: `host-${crypto.randomUUID()}@example.test`,
    name: "Host",
  });
  const room = await createRoom(host.id, {
    name: "测试房间",
    maxPlayers,
  });
  return { host, room };
}

describe("room lifecycle", () => {
  it("creates a room with a random code and a host member", async () => {
    const { host, room } = await createHostedRoom(4);

    expect(room.code).toMatch(/^[0-9A-Z]{8}$/);
    expect(room.status).toBe("LOBBY");
    expect(room.hostId).toBe(host.id);
    expect(room.isHost).toBe(true);
    expect(room.memberCount).toBe(1);
    expect(room.members[0]?.seat).toBe(0);
    expect(room.members[0]?.isHost).toBe(true);
  });

  it("joins and treats duplicate joins as idempotent", async () => {
    const { room } = await createHostedRoom(4);
    const guest = await createTestUser({
      email: `guest-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });

    const first = await joinRoom(room.code, guest.id);
    const second = await joinRoom(room.code, guest.id);

    expect(first.joined).toBe(true);
    expect(second.joined).toBe(false);
    expect(second.room.memberCount).toBe(2);
    expect(second.room.isMember).toBe(true);
  });

  it("rejects unknown and closed rooms", async () => {
    const { host, room } = await createHostedRoom(4);
    const other = await createTestUser({
      email: `other-${crypto.randomUUID()}@example.test`,
    });

    await expect(joinRoom("ZZZZZZZZ", other.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await closeRoom(room.code, host.id);
    await expect(joinRoom(room.code, other.id)).rejects.toMatchObject({
      code: "ROOM_CLOSED",
    });
  });

  it("rejects joins when the room is full, including concurrent joins", async () => {
    const { room } = await createHostedRoom(2);
    const users = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        createTestUser({
          email: `join-${index}-${crypto.randomUUID()}@example.test`,
        }),
      ),
    );

    const results = await Promise.allSettled(
      users.map((user) => joinRoom(room.code, user.id)),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") {
        expect(result.reason).toBeInstanceOf(AppError);
        expect((result.reason as AppError).code).toBe("ROOM_FULL");
      }
    }

    const stored = await getRoomView(room.code, users[0]!.id);
    expect(stored.memberCount).toBe(2);
    expect(await prisma.roomMember.count({ where: { roomId: room.id } })).toBe(2);
  });

  it("transfers host to the earliest remaining member", async () => {
    const { host, room } = await createHostedRoom(4);
    const first = await createTestUser({
      email: `first-${crypto.randomUUID()}@example.test`,
      name: "First",
    });
    const second = await createTestUser({
      email: `second-${crypto.randomUUID()}@example.test`,
      name: "Second",
    });
    await joinRoom(room.code, first.id);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await joinRoom(room.code, second.id);

    const result = await leaveRoom(room.code, host.id);

    expect(result.left).toBe(true);
    expect(result.newHostId).toBe(first.id);
    const stored = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(stored.hostId).toBe(first.id);
    expect(stored.status).toBe("LOBBY");
  });

  it("closes the room when the last member leaves", async () => {
    const { host, room } = await createHostedRoom(4);

    const result = await leaveRoom(room.code, host.id);

    expect(result.left).toBe(true);
    expect(result.closed).toBe(true);
    const stored = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(stored.status).toBe("CLOSED");
    expect(stored.closedAt).not.toBeNull();
  });

  it("only the host can close; closed rooms stay closed", async () => {
    const { host, room } = await createHostedRoom(4);
    const member = await createTestUser({
      email: `member-${crypto.randomUUID()}@example.test`,
    });
    await joinRoom(room.code, member.id);

    await expect(closeRoom(room.code, member.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const closed = await closeRoom(room.code, host.id);
    expect(closed.status).toBe("CLOSED");
    const again = await closeRoom(room.code, host.id);
    expect(again.status).toBe("CLOSED");
  });

  it("treats repeated leave as idempotent", async () => {
    const { room } = await createHostedRoom(4);
    const member = await createTestUser({
      email: `leave-${crypto.randomUUID()}@example.test`,
    });
    await joinRoom(room.code, member.id);

    const first = await leaveRoom(room.code, member.id);
    const second = await leaveRoom(room.code, member.id);

    expect(first.left).toBe(true);
    expect(second.left).toBe(false);
    expect(await prisma.roomMember.count({ where: { roomId: room.id } })).toBe(1);
  });

  it("keeps post-game chat in FINISHED rooms and closes them after the last leave", async () => {
    const { host, room } = await createHostedRoom(4);
    const member = await createTestUser({
      email: `post-game-${crypto.randomUUID()}@example.test`,
      name: "赛后玩家",
    });
    await joinRoom(room.code, member.id);
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "FINISHED" },
    });

    const message = await postMessage(room.code, host.id, "赛后聊两句");
    expect(message.body).toBe("赛后聊两句");

    const page = await getMessages(room.code, member.id);
    expect(page.messages.map((item) => item.body)).toContain("赛后聊两句");

    const hostLeaves = await leaveRoom(room.code, host.id);
    expect(hostLeaves.left).toBe(true);
    expect(hostLeaves.closed).toBe(false);
    expect(hostLeaves.status).toBe("FINISHED");
    expect(hostLeaves.newHostId).toBe(member.id);

    const lastLeaves = await leaveRoom(room.code, member.id);
    expect(lastLeaves.closed).toBe(true);
    expect(lastLeaves.status).toBe("CLOSED");
    const stored = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(stored.status).toBe("CLOSED");
  });

  it("still rejects chat after the room is CLOSED", async () => {
    const { host, room } = await createHostedRoom(4);
    await closeRoom(room.code, host.id);

    await expect(
      postMessage(room.code, host.id, "还能说话吗"),
    ).rejects.toMatchObject({ code: "ROOM_CLOSED" });
  });

  it("lets only the host kick members outside an active game", async () => {
    const { host, room } = await createHostedRoom(4);
    const member = await createTestUser({
      email: `kick-${crypto.randomUUID()}@example.test`,
      name: "被移出者",
    });
    await joinRoom(room.code, member.id);

    await expect(
      kickMember(room.code, member.id, host.id),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      kickMember(room.code, host.id, host.id),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    const kicked = await kickMember(room.code, host.id, member.id);
    expect(kicked.removed).toBe(true);
    expect(kicked.room?.memberCount).toBe(1);
    expect(
      await prisma.roomMember.count({ where: { roomId: room.id } }),
    ).toBe(1);

    await expect(
      postMessage(room.code, member.id, "被踢后发言"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const again = await kickMember(room.code, host.id, member.id);
    expect(again.removed).toBe(false);
  });

  it("refuses to kick members while the game is running", async () => {
    const { host, room } = await createHostedRoom(4);
    const member = await createTestUser({
      email: `kick-in-game-${crypto.randomUUID()}@example.test`,
    });
    await joinRoom(room.code, member.id);
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "IN_GAME" },
    });

    await expect(
      kickMember(room.code, host.id, member.id),
    ).rejects.toMatchObject({ code: "ROOM_IN_GAME" });
  });

  it("hides members from non-members and allows guest membership", async () => {
    const { room } = await createHostedRoom(4);
    const guest = await createTestUser({
      email: `guest-${crypto.randomUUID()}@example.test`,
      isAnonymous: true,
    });
    const outsider = await createTestUser({
      email: `outsider-${crypto.randomUUID()}@example.test`,
    });

    const before = await getRoomView(room.code, outsider.id);
    expect(before.isMember).toBe(false);
    expect(before.members).toHaveLength(0);
    expect(before.hostId).toBeNull();

    await joinRoom(room.code, guest.id);
    const after = await getRoomView(room.code, guest.id);
    expect(after.isMember).toBe(true);
    expect(after.members).toHaveLength(2);
  });
});
