import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import {
  closeRoom,
  createRoom,
  getRoomView,
  joinRoom,
  leaveRoom,
  postMessage,
} from "@/platform/rooms/service";
import { startRoomGame } from "@/platform/engine/start-game";
import { applyGameAction } from "@/platform/engine/game-action";
import { getGameView } from "@/platform/engine/game-view";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createPlayers(count: number) {
  const host = await createTestUser({
    email: `engine-host-${crypto.randomUUID()}@example.test`,
    name: "房主",
  });
  const guests = await Promise.all(
    Array.from({ length: count - 1 }, (_, index) =>
      createTestUser({
        email: `engine-guest-${index}-${crypto.randomUUID()}@example.test`,
        name: `玩家${index + 1}`,
      }),
    ),
  );
  const room = await createRoom(host.id, { name: "P2-A 测试房", maxPlayers: count });
  for (const guest of guests) {
    await joinRoom(room.code, guest.id);
  }
  return { host, guests, room };
}

async function startFixture(count = 2, roundsPerPlayer = 2) {
  const players = await createPlayers(count);
  const started = await startRoomGame({
    roomCode: players.room.code,
    hostUserId: players.host.id,
    gameType: "engine-fixture",
    config: { roundsPerPlayer },
    now: 1_700_000_000_000,
  });
  return { ...players, ...started };
}

describe("P2-A room to game lifecycle", () => {
  it("starts a game in a transaction and snapshots players", async () => {
    const { host, guests, room, gameId, started } = await startFixture(2);

    expect(started).toBe(true);
    const storedRoom = await prisma.room.findUniqueOrThrow({ where: { id: room.id } });
    expect(storedRoom.status).toBe("IN_GAME");
    expect(storedRoom.gameId).toBe(gameId);
    expect(storedRoom.gameType).toBe("engine-fixture");

    const game = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      include: { players: { orderBy: { seat: "asc" } } },
    });
    expect(game.status).toBe("ACTIVE");
    expect(game.players.map((player) => player.userId)).toEqual([
      host.id,
      guests[0]!.id,
    ]);

    await prisma.user.update({
      where: { id: host.id },
      data: { name: "改名后" },
    });
    const view = await getGameView(gameId, host.id);
    expect(view.players.find((player) => player.seat === 0)?.displayName).toBe(
      "房主",
    );

    const second = await startRoomGame({
      roomCode: room.code,
      hostUserId: host.id,
      gameType: "engine-fixture",
    });
    expect(second.gameId).toBe(gameId);
    expect(second.started).toBe(false);
    expect(await prisma.game.count()).toBe(1);
  });

  it("rejects non-host starts, invalid player counts, and invalid config", async () => {
    const { host, guests, room } = await createPlayers(2);

    await expect(
      startRoomGame({
        roomCode: room.code,
        hostUserId: guests[0]!.id,
        gameType: "engine-fixture",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      startRoomGame({
        roomCode: room.code,
        hostUserId: host.id,
        gameType: "engine-fixture",
        config: { roundsPerPlayer: 0 },
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });

    await expect(
      startRoomGame({
        roomCode: room.code,
        hostUserId: host.id,
        gameType: "missing-game",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const solo = await createTestUser({
      email: `solo-${crypto.randomUUID()}@example.test`,
    });
    const soloRoom = await createRoom(solo.id, { name: "单人房", maxPlayers: 2 });
    await expect(
      startRoomGame({
        roomCode: soloRoom.code,
        hostUserId: solo.id,
        gameType: "engine-fixture",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("allows only one game under concurrent start requests", async () => {
    const { host, room } = await createPlayers(2);

    const results = await Promise.allSettled([
      startRoomGame({
        roomCode: room.code,
        hostUserId: host.id,
        gameType: "engine-fixture",
      }),
      startRoomGame({
        roomCode: room.code,
        hostUserId: host.id,
        gameType: "engine-fixture",
      }),
    ]);

    const fulfilled = results.filter(
      (result) => result.status === "fulfilled",
    ) as PromiseFulfilledResult<{ gameId: string; started: boolean }>[];
    expect(fulfilled).toHaveLength(2);
    expect(new Set(fulfilled.map((result) => result.value.gameId)).size).toBe(1);
    expect(await prisma.game.count()).toBe(1);
    expect(
      await prisma.room.findUniqueOrThrow({ where: { id: room.id } }),
    ).toMatchObject({ status: "IN_GAME" });
  });

  it("keeps chat in game and blocks join, leave, and close", async () => {
    const { host, guests, room } = await startFixture(2);

    await expect(joinRoom(room.code, host.id)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
    const outsider = await createTestUser({
      email: `outsider-${crypto.randomUUID()}@example.test`,
    });
    await expect(joinRoom(room.code, outsider.id)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
    await expect(leaveRoom(room.code, guests[0]!.id)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });
    await expect(closeRoom(room.code, host.id)).rejects.toMatchObject({
      code: "ROOM_IN_GAME",
    });

    const message = await postMessage(room.code, host.id, "对局中聊天");
    expect(message.body).toBe("对局中聊天");
    const view = await getRoomView(room.code, host.id);
    expect(view.status).toBe("IN_GAME");
    expect(view.gameId).not.toBeNull();
  });

  it("applies actions with server-derived identity, idempotency, and outcomes", async () => {
    const { host, guests, room, gameId } = await startFixture(2, 1);
    const guest = guests[0]!;

    await expect(
      applyGameAction(gameId, {
        actionId: "wrong-turn",
        type: "add",
        payload: { amount: 1 },
        actorId: guest.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_ACTION" });

    const first = await applyGameAction(gameId, {
      actionId: "action-1",
      type: "add",
      payload: { amount: 2 },
      actorId: host.id,
    });
    expect(first).toMatchObject({
      revision: 1,
      status: "ACTIVE",
      finished: false,
      idempotent: false,
    });

    const duplicate = await applyGameAction(gameId, {
      actionId: "action-1",
      type: "add",
      payload: { amount: 2 },
      actorId: host.id,
    });
    expect(duplicate).toMatchObject({
      revision: 1,
      idempotent: true,
    });

    await expect(
      applyGameAction(gameId, {
        actionId: "action-1",
        type: "add",
        payload: { amount: 3 },
        actorId: guest.id,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await expect(
      applyGameAction(gameId, {
        actionId: "action-2",
        type: "add",
        payload: { amount: 0 },
        actorId: guest.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_ACTION" });

    await expect(
      applyGameAction(gameId, {
        actionId: "action-3",
        type: "add",
        payload: { amount: 1 },
        actorId: host.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_ACTION" });

    const finalAction = await applyGameAction(gameId, {
      actionId: "action-2",
      type: "add",
      payload: { amount: 1 },
      actorId: guest.id,
    });
    expect(finalAction).toMatchObject({
      revision: 2,
      status: "FINISHED",
      finished: true,
    });

    // 幂等响应必须以当前 revision 为准，不能把客户端带回旧版本。
    const replayAfterProgress = await applyGameAction(gameId, {
      actionId: "action-1",
      type: "add",
      payload: { amount: 2 },
      actorId: host.id,
    });
    expect(replayAfterProgress).toMatchObject({
      revision: 2,
      status: "FINISHED",
      idempotent: true,
    });

    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.status).toBe("FINISHED");
    expect(game.outcome).toMatchObject({
      winnerSeats: [0],
      reason: "分数最高",
      endReason: "NORMAL",
      result: "COMPLETED",
    });
    expect(
      await prisma.gameAction.count({ where: { gameId } }),
    ).toBe(2);

    const finishedRoom = await getRoomView(room.code, host.id);
    expect(finishedRoom.status).toBe("FINISHED");

    await expect(
      applyGameAction(gameId, {
        actionId: "after-finish",
        type: "add",
        payload: { amount: 1 },
        actorId: host.id,
      }),
    ).rejects.toMatchObject({ code: "GAME_FINISHED" });

    await expect(joinRoom(room.code, guest.id)).rejects.toMatchObject({
      code: "ROOM_FINISHED",
    });
    const outsider = await createTestUser({
      email: `finished-outsider-${crypto.randomUUID()}@example.test`,
    });
    await expect(joinRoom(room.code, outsider.id)).rejects.toMatchObject({
      code: "ROOM_FINISHED",
    });
    const postGameMessage = await postMessage(
      room.code,
      host.id,
      "结束后消息",
    );
    expect(postGameMessage.body).toBe("结束后消息");
    const guestLeft = await leaveRoom(room.code, guest.id);
    expect(guestLeft.left).toBe(true);

    const closed = await closeRoom(room.code, host.id);
    expect(closed.status).toBe("CLOSED");
    await expect(
      startRoomGame({
        roomCode: room.code,
        hostUserId: host.id,
        gameType: "engine-fixture",
      }),
    ).rejects.toMatchObject({ code: "ROOM_CLOSED" });
  });

  it("does not leak hidden state or other players' secrets", async () => {
    const { host, guests, gameId } = await startFixture(2);

    const view = await getGameView(gameId, host.id);
    const guestView = await getGameView(gameId, guests[0]!.id);
    const hostViewData = view.view as { selfSeat: number; selfSecret: string };
    const guestViewData = guestView.view as { selfSeat: number; selfSecret: string };
    const serialized = JSON.stringify(view);

    expect(serialized).not.toContain(guestViewData.selfSecret);
    expect(JSON.stringify(guestView)).not.toContain(hostViewData.selfSecret);
    expect(serialized).not.toContain('"secrets"');
    expect(serialized).not.toContain(guests[0]!.id);
    expect(hostViewData).toMatchObject({
      selfSeat: 0,
      selfSecret: expect.stringContaining("secret-"),
    });
    expect(view).not.toHaveProperty("state");

    expect(guestViewData.selfSeat).toBe(1);

    const outsider = await createTestUser({
      email: `view-outsider-${crypto.randomUUID()}@example.test`,
    });
    await expect(getGameView(gameId, outsider.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("updates game revision on concurrent actions without duplicate records", async () => {
    const { host, gameId } = await startFixture(2, 3);

    const results = await Promise.allSettled([
      applyGameAction(gameId, {
        actionId: "concurrent-a",
        type: "add",
        payload: { amount: 1 },
        actorId: host.id,
      }),
      applyGameAction(gameId, {
        actionId: "concurrent-b",
        type: "add",
        payload: { amount: 1 },
        actorId: host.id,
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled).toHaveLength(1);
    expect(await prisma.gameAction.count({ where: { gameId } })).toBe(1);
    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.revision).toBe(1);
  });
});
