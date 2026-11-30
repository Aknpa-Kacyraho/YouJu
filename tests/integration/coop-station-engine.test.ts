import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import {
  createRoom,
  getRoomView,
  joinRoom,
} from "@/platform/rooms/service";
import { startRoomGame } from "@/platform/engine/start-game";
import { applyGameAction } from "@/platform/engine/game-action";
import { getGameView } from "@/platform/engine/game-view";
import { rematchRoomGame } from "@/platform/engine/rematch";
import type { CoopStationView } from "@/games/coop-station/rules/types";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createCoopGame() {
  const users = await Promise.all(
    [0, 1].map((index) =>
      createTestUser({
        email: `coop-${index}-${crypto.randomUUID()}@example.test`,
        name: `共谋玩家${index + 1}`,
        isAnonymous: index !== 0,
      }),
    ),
  );
  const room = await createRoom(users[0]!.id, {
    name: "共谋测试房",
    maxPlayers: 2,
  });
  await joinRoom(room.code, users[1]!.id);
  const started = await startRoomGame({
    roomCode: room.code,
    hostUserId: users[0]!.id,
    gameType: "coop-station",
    config: {},
    now: 1_700_000_000_000,
  });
  return { users, room, ...started };
}

function viewOf(payload: Awaited<ReturnType<typeof getGameView>>): CoopStationView {
  return payload.view as CoopStationView;
}

describe("coop-station platform integration", () => {
  it("starts a real 2p room with private clues and no solution leak", async () => {
    const { users, room, gameId } = await createCoopGame();

    const first = await getGameView(gameId, users[0]!.id);
    const second = await getGameView(gameId, users[1]!.id);
    const firstView = viewOf(first);
    const secondView = viewOf(second);

    expect(first.gameName).toBe("共谋");
    expect(first.roomCode).toBe(room.code);
    expect(firstView.selfSeat).toBe(0);
    expect(secondView.selfSeat).toBe(1);
    expect(firstView.turnSeat).toBe(0);
    expect(firstView.privateClues.every((clue) => clue.ownerSeat === 0)).toBe(
      true,
    );
    expect(secondView.privateClues.every((clue) => clue.ownerSeat === 1)).toBe(
      true,
    );
    expect(firstView.publicClues).toHaveLength(0);
    expect(firstView).not.toHaveProperty("solution");

    const serialized = JSON.stringify(first);
    expect(serialized).not.toContain('"solution"');
    expect(serialized).not.toContain("zoneModule");
    expect(serialized).not.toContain("zoneCell");

    const wrongTurn = await applyGameAction(gameId, {
      actionId: "coop-wrong-turn",
      type: "pass",
      payload: {},
      actorId: users[1]!.id,
    }).catch((error: unknown) => error);
    expect(wrongTurn).toMatchObject({ code: "INVALID_ACTION" });
  });

  it("reveals one clue, finishes by pressure, then rematches with a new seed", async () => {
    const { users, room, gameId } = await createCoopGame();
    const first = await getGameView(gameId, users[0]!.id);
    const clue = viewOf(first).privateClues[0]!;

    await applyGameAction(gameId, {
      actionId: "coop-reveal",
      type: "reveal",
      payload: { clueId: clue.id },
      actorId: users[0]!.id,
    });
    const afterReveal = await getGameView(gameId, users[1]!.id);
    expect(viewOf(afterReveal).publicClues.map((item) => item.id)).toContain(
      clue.id,
    );

    let turn = 0;
    let view = await getGameView(gameId, users[0]!.id);
    while (!view.finished && turn < 40) {
      const seat = viewOf(view).turnSeat;
      expect(seat).not.toBeNull();
      const result = await applyGameAction(gameId, {
        actionId: `coop-pass-${turn}`,
        type: "pass",
        payload: {},
        actorId: users[seat!]!.id,
      });
      view = await getGameView(gameId, users[0]!.id);
      turn += 1;
      if (result.finished) break;
    }

    expect(turn).toBe(12);
    expect(view.finished).toBe(true);
    expect(view.status).toBe("FINISHED");
    expect(view.outcome).not.toBeNull();
    expect(viewOf(view).phase).toBe("finished");
    expect(viewOf(view).turnSeat).toBeNull();
    expect(viewOf(view).outcome?.won).toBe(false);
    expect(viewOf(view).outcome?.failureReason).toBe(
      "压力过高，空间站失效",
    );

    const finalRoom = await getRoomView(room.code, users[0]!.id);
    expect(finalRoom.status).toBe("FINISHED");
    expect(finalRoom.gameId).toBe(gameId);

    const beforeRematch = await prisma.game.findUniqueOrThrow({
      where: { id: gameId },
      select: { seed: true },
    });
    const rematch = await rematchRoomGame({
      roomCode: room.code,
      hostUserId: users[0]!.id,
      now: 1_700_000_100_000,
    });
    expect(rematch.gameId).not.toBe(gameId);

    const oldView = await getGameView(gameId, users[0]!.id);
    const newView = await getGameView(rematch.gameId, users[0]!.id);
    expect(oldView.finished).toBe(true);
    expect(oldView.roomCode).toBeNull();
    expect(newView.finished).toBe(false);
    expect(newView.roomCode).toBe(room.code);

    const afterRematch = await prisma.game.findUniqueOrThrow({
      where: { id: rematch.gameId },
      select: { seed: true },
    });
    expect(afterRematch.seed).not.toBe(beforeRematch.seed);
  });
});
