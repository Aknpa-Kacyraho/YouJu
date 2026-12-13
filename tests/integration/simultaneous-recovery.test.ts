import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { getGameDefinition } from "@/games/registry";
import { applyGameAction } from "@/platform/engine/game-action";
import { prisma } from "@/platform/db/client";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createSyncGame() {
  const [first, second, third] = await Promise.all([
    createTestUser({ email: `recovery-a-${crypto.randomUUID()}@example.test` }),
    createTestUser({ email: `recovery-b-${crypto.randomUUID()}@example.test` }),
    createTestUser({ email: `recovery-c-${crypto.randomUUID()}@example.test` }),
  ]);
  const definition = getGameDefinition("sync");
  const players = [
    { userId: first.id, seat: 0, displayName: first.name },
    { userId: second.id, seat: 1, displayName: second.name },
    { userId: third.id, seat: 2, displayName: third.name },
  ];
  const state = definition.create({
    mode: "quick",
    players,
    config: {},
    seed: "recovery-seed",
    now: Date.now(),
  });
  const runtime = definition.runtimeStatus(state);
  const game = await prisma.game.create({
    data: {
      gameType: "sync",
      mode: "QUICK",
      status: "ACTIVE",
      state: state as Prisma.InputJsonValue,
      schemaVersion: definition.stateVersion,
      revision: 0,
      seed: "recovery-seed",
      config: {},
      phase: runtime.phase,
      createdById: first.id,
      players: {
        create: players.map((player) => ({
          userId: player.userId,
          seat: player.seat,
          displayName: player.displayName,
          isAnonymous: false,
        })),
      },
    },
  });
  return { game, first, second, third };
}

describe("simultaneous settlement recovery", () => {
  it("clears the round when resolveRound rejects an unvalidated submission", async () => {
    const { game, first, second, third } = await createSyncGame();

    const pending = await applyGameAction(game.id, {
      actionId: "bad-round-a",
      type: "round",
      payload: { items: [] },
      actorId: first.id,
    });
    expect(pending).toMatchObject({ pending: true, revision: 0 });

    const pendingSecond = await applyGameAction(game.id, {
      actionId: "bad-round-b",
      type: "round",
      payload: { items: [] },
      actorId: second.id,
    });
    expect(pendingSecond).toMatchObject({ pending: true, revision: 0 });

    await expect(
      applyGameAction(game.id, {
        actionId: "bad-round-c",
        type: "round",
        payload: { items: [] },
        actorId: third.id,
      }),
    ).rejects.toMatchObject({ code: "INVALID_ACTION" });

    // 失败时本轮提交必须被清空，否则 (gameId, round, seat) 会永久占位。
    expect(
      await prisma.gameActionSubmission.count({ where: { gameId: game.id } }),
    ).toBe(0);
    expect(
      await prisma.game.findUniqueOrThrow({ where: { id: game.id } }),
    ).toMatchObject({ revision: 0, status: "ACTIVE" });

    // 清空后玩家可以用新的 actionId 重新提交，不会卡在唯一约束上。
    const retry = await applyGameAction(game.id, {
      actionId: "good-round-a",
      type: "round",
      payload: { items: [] },
      actorId: first.id,
    });
    expect(retry).toMatchObject({ pending: true, idempotent: false });
  });
});
