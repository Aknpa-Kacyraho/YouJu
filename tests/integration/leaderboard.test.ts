import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/platform/db/client";
import { getLeaderboard } from "@/platform/engine/leaderboard";
import { ensurePracticeBotUser } from "@/platform/engine/bots";
import { createTestUser, resetDatabase } from "../helpers/db";

beforeEach(async () => {
  await resetDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function createFinishedGame(input: {
  createdById: string;
  gameType?: string;
  outcome: unknown;
  players: Array<{
    userId: string;
    seat: number;
    displayName: string;
    isAnonymous?: boolean;
  }>;
}) {
  return prisma.game.create({
    data: {
      gameType: input.gameType ?? "connect-four",
      mode: "QUICK",
      status: "FINISHED",
      state: {},
      schemaVersion: 1,
      revision: 1,
      seed: "leaderboard-test",
      config: {},
      phase: "finished",
      createdById: input.createdById,
      outcome: input.outcome as Prisma.InputJsonValue,
      finishedAt: new Date(),
      players: {
        create: input.players.map((player) => ({
          userId: player.userId,
          seat: player.seat,
          displayName: player.displayName,
          isAnonymous: player.isAnonymous ?? false,
        })),
      },
    },
  });
}

describe("global leaderboard", () => {
  it("counts a registered winner and loser", async () => {
    const alice = await createTestUser({
      email: "alice-leaderboard@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-leaderboard@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "四子连线" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.totalPlayers).toBe(2);
    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: alice.id,
      rank: 1,
      points: 3,
      wins: 1,
      draws: 0,
      losses: 0,
      games: 1,
      winRate: 100,
    });
    expect(board.entries[1]).toMatchObject({
      userId: bob.id,
      rank: 2,
      points: 0,
      wins: 0,
      losses: 1,
      games: 1,
      winRate: 0,
    });
    expect(board.self?.userId).toBe(alice.id);
  });

  it("excludes anonymous players but still counts the registered opponent", async () => {
    const alice = await createTestUser({
      email: "alice-guest-board@example.test",
      name: "Alice",
    });
    const guest = await createTestUser({
      email: "guest-board@example.test",
      name: "Guest",
      isAnonymous: true,
    });

    await createFinishedGame({
      createdById: alice.id,
      outcome: { winnerSeats: [1], result: "COMPLETED", reason: "四子连线" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        {
          userId: guest.id,
          seat: 1,
          displayName: "Guest",
          isAnonymous: true,
        },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.totalPlayers).toBe(1);
    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: alice.id,
      points: 0,
      wins: 0,
      losses: 1,
      games: 1,
    });
    expect(board.entries.some((entry) => entry.userId === guest.id)).toBe(false);
  });

  it("does not count an anonymous-only game", async () => {
    const guestA = await createTestUser({
      email: "guest-a-board@example.test",
      name: "Guest A",
      isAnonymous: true,
    });
    const guestB = await createTestUser({
      email: "guest-b-board@example.test",
      name: "Guest B",
      isAnonymous: true,
    });

    await createFinishedGame({
      createdById: guestA.id,
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "四子连线" },
      players: [
        {
          userId: guestA.id,
          seat: 0,
          displayName: "Guest A",
          isAnonymous: true,
        },
        {
          userId: guestB.id,
          seat: 1,
          displayName: "Guest B",
          isAnonymous: true,
        },
      ],
    });

    const board = await getLeaderboard(guestA.id);

    expect(board.totalPlayers).toBe(0);
    expect(board.countedGames).toBe(0);
    expect(board.entries).toEqual([]);
  });

  it("excludes practice games with the bot", async () => {
    const alice = await createTestUser({
      email: "alice-practice-board@example.test",
      name: "Alice",
    });
    const botId = await ensurePracticeBotUser();

    await createFinishedGame({
      createdById: alice.id,
      gameType: "auction",
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "练习局" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: botId, seat: 1, displayName: "练习对手（机器人）" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.totalPlayers).toBe(0);
    expect(board.countedGames).toBe(0);
  });

  it("excludes cancelled games", async () => {
    const alice = await createTestUser({
      email: "alice-cancel-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-cancel-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      outcome: {
        winnerSeats: [],
        result: "CANCELLED",
        reason: "有玩家退出",
      },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.totalPlayers).toBe(0);
    expect(board.countedGames).toBe(0);
  });

  it("awards one point to each side of a draw", async () => {
    const alice = await createTestUser({
      email: "alice-draw-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-draw-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      outcome: { winnerSeats: [], result: "COMPLETED", reason: "平局" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.entries).toHaveLength(2);
    for (const entry of board.entries) {
      expect(entry.points).toBe(1);
      expect(entry.draws).toBe(1);
      expect(entry.wins).toBe(0);
    }
  });

  it("treats multiple legacy winners as a draw, not two full wins", async () => {
    const alice = await createTestUser({
      email: "alice-cowinner-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-cowinner-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "auction",
      outcome: { winnerSeats: [0, 1], reason: "并列最高净资产" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.countedGames).toBe(1);
    expect(board.entries).toHaveLength(2);
    for (const entry of board.entries) {
      expect(entry.points).toBe(1);
      expect(entry.wins).toBe(0);
      expect(entry.draws).toBe(1);
    }
  });

  it("counts legacy ranked outcomes that do not have a result field", async () => {
    const alice = await createTestUser({
      email: "alice-legacy-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-legacy-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "auction",
      outcome: { winnerSeats: [1], reason: "5 轮结束，净资产最高者获胜" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(bob.id);

    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: bob.id,
      points: 3,
      wins: 1,
      games: 1,
    });
  });

  it("counts reversi as a ranked game", async () => {
    const alice = await createTestUser({
      email: "alice-reversi-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-reversi-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "reversi",
      outcome: {
        winnerSeats: [1],
        result: "COMPLETED",
        reason: "黑方 40 : 24 白方，白方获胜",
      },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(bob.id);

    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: bob.id,
      points: 3,
      wins: 1,
    });
  });

  it("counts ataxx as a ranked game", async () => {
    const alice = await createTestUser({
      email: "alice-ataxx-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-ataxx-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "ataxx",
      outcome: {
        winnerSeats: [0],
        result: "COMPLETED",
        reason: "终局：棋子最多者获胜",
      },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: alice.id,
      points: 3,
      wins: 1,
    });
  });

  it("counts artillery as a ranked game", async () => {
    const alice = await createTestUser({
      email: "alice-artillery-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-artillery-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "artillery",
      outcome: {
        winnerSeats: [0],
        result: "COMPLETED",
        reason: "最后一名存活玩家获胜",
      },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.countedGames).toBe(1);
    expect(board.entries[0]).toMatchObject({
      userId: alice.id,
      points: 3,
      wins: 1,
    });
  });

  it("ignores unranked games", async () => {
    const alice = await createTestUser({
      email: "alice-unranked-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-unranked-board@example.test",
      name: "Bob",
    });

    await createFinishedGame({
      createdById: alice.id,
      gameType: "reverse-tavern",
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "剧情结束" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });

    const board = await getLeaderboard(alice.id);

    expect(board.totalPlayers).toBe(0);
    expect(board.countedGames).toBe(0);
  });

  it("sorts by points, then wins, then win rate", async () => {
    const alice = await createTestUser({
      email: "alice-sort-board@example.test",
      name: "Alice",
    });
    const bob = await createTestUser({
      email: "bob-sort-board@example.test",
      name: "Bob",
    });
    const carol = await createTestUser({
      email: "carol-sort-board@example.test",
      name: "Carol",
    });

    await createFinishedGame({
      createdById: alice.id,
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "Alice 胜" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: bob.id, seat: 1, displayName: "Bob" },
      ],
    });
    await createFinishedGame({
      createdById: alice.id,
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "Alice 胜" },
      players: [
        { userId: alice.id, seat: 0, displayName: "Alice" },
        { userId: carol.id, seat: 1, displayName: "Carol" },
      ],
    });
    await createFinishedGame({
      createdById: bob.id,
      outcome: { winnerSeats: [0], result: "COMPLETED", reason: "Bob 胜" },
      players: [
        { userId: bob.id, seat: 0, displayName: "Bob" },
        { userId: carol.id, seat: 1, displayName: "Carol" },
      ],
    });

    const board = await getLeaderboard();

    expect(board.entries.map((entry) => entry.userId)).toEqual([
      alice.id,
      bob.id,
      carol.id,
    ]);
    expect(board.entries[0]?.points).toBe(6);
    expect(board.entries[1]?.points).toBe(3);
    expect(board.entries[2]?.points).toBe(0);
  });
});
