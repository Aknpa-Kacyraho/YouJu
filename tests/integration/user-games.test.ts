import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/platform/db/client";
import { listUserGames } from "@/platform/engine/user-games";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createGame(input: {
  createdById: string;
  players: Array<{ userId: string; seat: number; displayName: string }>;
  status: "ACTIVE" | "FINISHED";
  createdAt: Date;
  outcome?: unknown;
}) {
  return prisma.game.create({
    data: {
      gameType: "coop-station",
      mode: "QUICK",
      status: input.status,
      state: {},
      schemaVersion: 1,
      revision: 0,
      seed: "history-seed",
      config: {},
      phase: "playing",
      createdById: input.createdById,
      createdAt: input.createdAt,
      outcome: input.outcome ?? undefined,
      players: {
        create: input.players.map((player) => ({
          userId: player.userId,
          seat: player.seat,
          displayName: player.displayName,
          isAnonymous: false,
        })),
      },
    },
  });
}

describe("user game history", () => {
  it("lists only the user's games with public outcome fields", async () => {
    const alice = await createTestUser({
      email: "alice-history@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-history@example.test",
      name: "Bob",
    });

    const active = await createGame({
      createdById: alice.id,
      status: "ACTIVE",
      createdAt: new Date("2026-11-28T12:00:00.000Z"),
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });
    const win = await createGame({
      createdById: alice.id,
      status: "FINISHED",
      createdAt: new Date("2026-11-27T12:00:00.000Z"),
      outcome: { winnerSeats: [0], reason: "全部目标完成" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });
    const loss = await createGame({
      createdById: alice.id,
      status: "FINISHED",
      createdAt: new Date("2026-11-26T12:00:00.000Z"),
      outcome: { winnerSeats: [1], reason: "压力过高，空间站失效" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });
    const bobOnly = await createGame({
      createdById: bob.id,
      status: "FINISHED",
      createdAt: new Date("2026-11-25T12:00:00.000Z"),
      outcome: { winnerSeats: [0], reason: "Bob 自己的局" },
      players: [{ userId: bob.id, seat: 0, displayName: "Bob" }],
    });

    const first = await listUserGames(alice.id, { limit: 2 });
    expect(first.games.map((game) => game.id)).toEqual([active.id, win.id]);
    expect(first.nextCursor).not.toBeNull();
    expect(first.games[0]?.result).toBeNull();
    expect(first.games[0]?.playerCount).toBe(2);
    expect(first.games[1]?.result).toBe("WIN");
    expect(first.games[1]?.reason).toBe("全部目标完成");

    const second = await listUserGames(alice.id, {
      limit: 2,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.games.map((game) => game.id)).toEqual([loss.id]);
    expect(second.games[0]?.result).toBe("LOSS");
    expect(second.nextCursor).toBeNull();

    const serialized = JSON.stringify(first.games);
    expect(serialized).not.toContain("history-seed");
    expect(serialized).not.toContain('"state"');
    expect(first.games[0]?.gameName).toBe("共谋");

    const bobGames = await listUserGames(bob.id, { limit: 20 });
    expect(bobGames.games.map((game) => game.id)).toEqual([
      active.id,
      win.id,
      loss.id,
      bobOnly.id,
    ]);
  });

  it("shows draws and co-winner draws as DRAW", async () => {
    const alice = await createTestUser({
      email: "alice-draw-history@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-draw-history@example.test",
      name: "Bob",
    });

    const draw = await createGame({
      createdById: alice.id,
      status: "FINISHED",
      createdAt: new Date("2026-12-01T12:00:00.000Z"),
      outcome: { winnerSeats: [], result: "COMPLETED", reason: "平局" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });
    const coWin = await createGame({
      createdById: alice.id,
      status: "FINISHED",
      createdAt: new Date("2026-11-30T12:00:00.000Z"),
      outcome: { winnerSeats: [0, 1], reason: "并列第一" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const aliceGames = await listUserGames(alice.id);
    expect(aliceGames.games.map((game) => game.id)).toEqual([
      draw.id,
      coWin.id,
    ]);
    expect(aliceGames.games.map((game) => game.result)).toEqual([
      "DRAW",
      "DRAW",
    ]);

    const bobGames = await listUserGames(bob.id);
    expect(bobGames.games.map((game) => game.result)).toEqual([
      "DRAW",
      "DRAW",
    ]);
  });

  it("rejects an invalid cursor", async () => {
    const user = await createTestUser({
      email: "cursor-history@example.test",
      name: "Cursor",
    });
    await expect(
      listUserGames(user.id, { cursor: "bad-cursor" }),
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED", status: 400 });
  });
});
