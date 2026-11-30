import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  closeRoom,
  createRoom,
  deleteMessageAsAdmin,
  getMessages,
  joinRoom,
  postMessage,
} from "@/platform/rooms/service";
import { roomHub } from "@/platform/realtime/room-hub";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seedRoom() {
  const host = await createTestUser({
    email: `chat-host-${crypto.randomUUID()}@example.test`,
    name: "Host",
  });
  const room = await createRoom(host.id, { name: "聊天房", maxPlayers: 4 });
  return { host, room };
}

describe("room chat", () => {
  it("lets members send and read persisted plain text messages", async () => {
    const { host, room } = await seedRoom();
    const member = await createTestUser({
      email: `chat-member-${crypto.randomUUID()}@example.test`,
      name: "Member",
    });
    await joinRoom(room.code, member.id);

    const sent = await postMessage(room.code, member.id, "你好，<script>不是 HTML</script>");
    const page = await getMessages(room.code, host.id);

    expect(sent.body).toContain("<script>");
    expect(page.messages).toHaveLength(1);
    expect(page.messages[0]?.senderName).toBe("Member");
    expect(page.messages[0]?.body).toContain("<script>");
    expect(await prisma.chatMessage.count({ where: { roomId: room.id } })).toBe(1);
  });

  it("rejects non-members, closed rooms, and overlong messages", async () => {
    const { host, room } = await seedRoom();
    const outsider = await createTestUser({
      email: `chat-out-${crypto.randomUUID()}@example.test`,
    });

    await expect(
      getMessages(room.code, outsider.id),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      postMessage(room.code, outsider.id, "hello"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      postMessage(room.code, host.id, "x".repeat(501)),
    ).rejects.toMatchObject({ code: "CHAT_REJECTED" });

    await closeRoom(room.code, host.id);
    await expect(
      postMessage(room.code, host.id, "after close"),
    ).rejects.toMatchObject({ code: "ROOM_CLOSED" });

    // 关闭后成员仍可读取历史。
    const history = await getMessages(room.code, host.id);
    expect(history.messages).toHaveLength(0);
  });

  it("paginates without returning unbounded history and hides deleted bodies", async () => {
    const { host, room } = await seedRoom();
    const base = Date.now();
    for (let index = 0; index < 5; index += 1) {
      await prisma.chatMessage.create({
        data: {
          roomId: room.id,
          userId: host.id,
          body: `message-${index}`,
          createdAt: new Date(base + index * 1000),
        },
      });
    }

    const first = await getMessages(room.code, host.id, { limit: 2 });
    expect(first.messages).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();

    const second = await getMessages(room.code, host.id, {
      limit: 2,
      before: first.nextCursor ?? undefined,
    });
    expect(second.messages).toHaveLength(2);
    expect(second.messages.map((message) => message.id)).not.toEqual(
      first.messages.map((message) => message.id),
    );

    const admin = await createTestUser({
      email: `chat-admin-${crypto.randomUUID()}@example.test`,
      role: "ADMIN",
    });
    const target = first.messages[0];
    expect(target).toBeTruthy();
    if (target) {
      const events: string[] = [];
      const unsubscribe = roomHub.subscribe(room.code, host.id, "test-session", (event) => {
        events.push(event.type);
      });
      await deleteMessageAsAdmin(admin.id, target.id);
      unsubscribe();

      expect(events).toContain("room.chat.deleted");
      const audit = await prisma.adminAuditLog.findFirst({
        where: { action: "CHAT_MESSAGE_DELETED", targetId: target.id },
      });
      expect(audit).toBeTruthy();
      const after = await getMessages(room.code, host.id, { limit: 50 });
      const deleted = after.messages.find((message) => message.id === target.id);
      expect(deleted?.deleted).toBe(true);
      expect(deleted?.body).toBe("");
    }
  });
});
