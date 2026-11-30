import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import {
  closeRoom,
  createRoom,
  getRoomView,
  joinRoom,
} from "@/platform/rooms/service";
import { startRoomGame } from "@/platform/engine/start-game";
import { applyGameAction } from "@/platform/engine/game-action";
import { getGameView } from "@/platform/engine/game-view";
import type { DemoQuickView } from "@/games/demo-quick/rules/state";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createDemoGame() {
  const users = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createTestUser({
        email: `demo-${index}-${crypto.randomUUID()}@example.test`,
        name: `玩家${index + 1}`,
        isAnonymous: index !== 0,
      }),
    ),
  );
  const room = await createRoom(users[0]!.id, {
    name: "暗牌竞速测试房",
    maxPlayers: 4,
  });
  for (const user of users.slice(1)) {
    await joinRoom(room.code, user.id);
  }
  const started = await startRoomGame({
    roomCode: room.code,
    hostUserId: users[0]!.id,
    gameType: "demo-quick",
    config: {},
    now: 1_700_000_000_000,
  });
  return { users, room, ...started };
}

function viewOf(payload: Awaited<ReturnType<typeof getGameView>>): DemoQuickView {
  return payload.view as DemoQuickView;
}

describe("demo-quick platform integration", () => {
  it("starts with private hands, rejects illegal turns, and protects revision", async () => {
    const { users, gameId } = await createDemoGame();

    const first = await getGameView(gameId, users[0]!.id);
    const second = await getGameView(gameId, users[1]!.id);
    const firstView = viewOf(first);
    const secondView = viewOf(second);

    expect(first.gameName).toBe("暗牌竞速");
    expect(firstView.yourSeat).toBe(0);
    expect(secondView.yourSeat).toBe(1);
    expect(firstView.yourHand).toHaveLength(3);
    expect(secondView.yourHand).toHaveLength(3);
    expect(firstView.turnSeat).toBe(0);
    expect(firstView).not.toHaveProperty("hands");
    expect(JSON.stringify(first)).not.toContain('"hands"');
    expect(JSON.stringify(first)).not.toContain('"pending"');

    const illegal = await applyGameAction(gameId, {
      actionId: "wrong-turn-demo",
      type: "play",
      payload: { card: secondView.yourHand[0]! },
      actorId: users[1]!.id,
    }).catch((error: unknown) => error);
    expect(illegal).toMatchObject({ code: "INVALID_ACTION" });

    const card = firstView.yourHand[0]!;
    const results = await Promise.allSettled([
      applyGameAction(gameId, {
        actionId: "concurrent-a",
        type: "play",
        payload: { card },
        actorId: users[0]!.id,
      }),
      applyGameAction(gameId, {
        actionId: "concurrent-b",
        type: "play",
        payload: { card: firstView.yourHand[1]! },
        actorId: users[0]!.id,
      }),
    ]);

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(
      1,
    );
    const game = await prisma.game.findUniqueOrThrow({ where: { id: gameId } });
    expect(game.revision).toBe(1);
    expect(await prisma.gameAction.count({ where: { gameId } })).toBe(1);
  });

  it("plays three rounds, finishes game and room, and keeps view readable", async () => {
    const { users, room, gameId } = await createDemoGame();
    let view = await getGameView(gameId, users[0]!.id);
    let turn = 0;

    while (!view.finished) {
      const actorSeat = viewOf(view).turnSeat;
      expect(actorSeat).not.toBeNull();
      const actor = users[actorSeat!]!;
      const actorView = await getGameView(gameId, actor.id);
      const card = viewOf(actorView).yourHand[0]!;
      const actionId = `full-demo-${turn}`;

      const result = await applyGameAction(gameId, {
        actionId,
        type: "play",
        payload: { card },
        actorId: actor.id,
      });
      expect(result.finished).toBe(turn === 11);

      if (turn === 0) {
        const duplicate = await applyGameAction(gameId, {
          actionId,
          type: "play",
          payload: { card },
          actorId: actor.id,
        });
        expect(duplicate.idempotent).toBe(true);
        expect(duplicate.revision).toBe(result.revision);
      }

      view = await getGameView(gameId, users[0]!.id);
      turn += 1;
      expect(turn).toBeLessThanOrEqual(12);
    }

    expect(turn).toBe(12);
    expect(view.finished).toBe(true);
    expect(view.status).toBe("FINISHED");
    expect(view.outcome).not.toBeNull();
    expect(viewOf(view).turnSeat).toBeNull();
    expect(viewOf(view).revealed).toHaveLength(3);

    const finalRoom = await getRoomView(room.code, users[0]!.id);
    expect(finalRoom.status).toBe("FINISHED");
    expect(finalRoom.gameId).toBe(gameId);

    const afterFinish = await applyGameAction(gameId, {
      actionId: "after-demo-finish",
      type: "play",
      payload: { card: 1 },
      actorId: users[0]!.id,
    }).catch((error: unknown) => error);
    expect(afterFinish).toMatchObject({ code: "GAME_FINISHED" });

    const closed = await closeRoom(room.code, users[0]!.id);
    expect(closed.status).toBe("CLOSED");
    const readable = await getGameView(gameId, users[0]!.id);
    expect(readable.finished).toBe(true);
  });
});
