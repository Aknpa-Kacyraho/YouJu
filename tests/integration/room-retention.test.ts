import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import { createRoom } from "@/platform/rooms/service";
import {
  closeStaleFinishedRooms,
  closeStaleLobbyRooms,
  deleteEmptyClosedRooms,
  listEmptyClosedRooms,
  listStaleFinishedRooms,
  listStaleLobbyRooms,
} from "@/platform/rooms/retention";
import { createTestUser, resetDatabase } from "../helpers/db";

const DAY_MS = 24 * 60 * 60_000;
const now = Date.now();
const old = new Date(now - 40 * DAY_MS);
const recent = new Date(now - DAY_MS);

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createHostedRoom(maxPlayers = 2) {
  const host = await createTestUser({
    email: `retention-${crypto.randomUUID()}@example.test`,
    name: "保留期房主",
  });
  const room = await createRoom(host.id, {
    name: "保留期测试",
    maxPlayers,
  });
  return { host, room };
}

describe("room retention", () => {
  it("closes FINISHED rooms without recent chat activity", async () => {
    const { room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "FINISHED", createdAt: old },
    });

    const candidates = await listStaleFinishedRooms(now);
    expect(candidates.map((item) => item.code)).toContain(room.code);

    expect(await closeStaleFinishedRooms(now)).toBe(1);
    const stored = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(stored.status).toBe("CLOSED");
    expect(stored.closedAt).not.toBeNull();

    // 重复执行不会再次处理。
    expect(await closeStaleFinishedRooms(now)).toBe(0);
  });

  it("keeps FINISHED rooms with recent chat activity", async () => {
    const { host, room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "FINISHED", createdAt: old },
    });
    await prisma.chatMessage.create({
      data: {
        roomId: room.id,
        userId: host.id,
        body: "最近还在聊",
        createdAt: recent,
      },
    });

    expect(
      (await listStaleFinishedRooms(now)).map((item) => item.code),
    ).not.toContain(room.code);
    expect(await closeStaleFinishedRooms(now)).toBe(0);
  });

  it("deletes empty CLOSED rooms after the retention window", async () => {
    const { room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "CLOSED", createdAt: old, closedAt: old },
    });

    const candidates = await listEmptyClosedRooms(now);
    expect(candidates.map((item) => item.code)).toContain(room.code);

    expect(await deleteEmptyClosedRooms(now)).toBe(1);
    expect(
      await prisma.room.findUnique({ where: { id: room.id } }),
    ).toBeNull();
  });

  it("keeps CLOSED rooms with chat history", async () => {
    const { host, room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { status: "CLOSED", createdAt: old, closedAt: old },
    });
    await prisma.chatMessage.create({
      data: {
        roomId: room.id,
        userId: host.id,
        body: "历史消息",
        createdAt: old,
      },
    });

    expect(
      (await listEmptyClosedRooms(now)).map((item) => item.code),
    ).not.toContain(room.code);
    expect(await deleteEmptyClosedRooms(now)).toBe(0);
  });

  it("closes an empty LOBBY after 24 hours", async () => {
    const { room } = await createHostedRoom();
    await prisma.roomMember.deleteMany({ where: { roomId: room.id } });
    await prisma.room.update({
      where: { id: room.id },
      data: { createdAt: new Date(now - 25 * 60 * 60_000) },
    });

    expect(
      (await listStaleLobbyRooms(now)).map((item) => item.code),
    ).toContain(room.code);
    expect(await closeStaleLobbyRooms(now)).toBe(1);

    const stored = await prisma.room.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(stored.status).toBe("CLOSED");
    expect(stored.closedAt).not.toBeNull();

    // 重复执行不会再次处理。
    expect(await closeStaleLobbyRooms(now)).toBe(0);
  });

  it("keeps a recent empty LOBBY", async () => {
    const { room } = await createHostedRoom();
    await prisma.roomMember.deleteMany({ where: { roomId: room.id } });
    await prisma.room.update({
      where: { id: room.id },
      data: { createdAt: new Date(now - 60 * 60_000) },
    });
    expect(await closeStaleLobbyRooms(now)).toBe(0);
  });

  it("keeps a LOBBY with members inside 24 hours", async () => {
    const { room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { createdAt: new Date(now - 2 * 60 * 60_000) },
    });
    expect(await closeStaleLobbyRooms(now)).toBe(0);
  });

  it("closes a LOBBY with members after 24 hours", async () => {
    const { room } = await createHostedRoom();
    await prisma.room.update({
      where: { id: room.id },
      data: { createdAt: new Date(now - 25 * 60 * 60_000) },
    });
    expect(await closeStaleLobbyRooms(now)).toBe(1);
  });
});
