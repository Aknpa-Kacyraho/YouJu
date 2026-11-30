import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { PlayerRef } from "@/games/contract";
import {
  definePersistentGame,
  type PersistentGameDefinition,
  type SettleInput,
} from "@/games/persistent-contract";
import { PersistentGameRegistry } from "@/games/persistent-registry";
import { persistentFixture } from "@/games/persistent-fixture/definition";

function players(count = 4): PlayerRef[] {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `玩家${seat + 1}`,
  }));
}

function settleInput(
  values: Record<number, number>,
  participantCount = 4,
): SettleInput<{ value: number }> {
  const allPlayers = players(participantCount);
  const submissions = Object.entries(values).map(([seatText, value]) => {
    const seat = Number(seatText);
    return {
      submissionId: `submission-${seat}`,
      revisionId: `revision-${seat}`,
      gamePlayerId: `player-${seat}`,
      userId: `user-${seat}`,
      seat,
      revision: 1,
      payload: { value },
    };
  });
  const missingSeats = allPlayers
    .map((player) => player.seat)
    .filter((seat) => !(seat in values));

  return {
    dayNumber: 1,
    players: allPlayers.map((player) => ({
      gamePlayerId: `player-${player.seat}`,
      userId: player.userId,
      seat: player.seat,
      displayName: player.displayName,
      isAnonymous: false,
    })),
    submissions,
    missingSeats,
  };
}

describe("persistent game contract", () => {
  it("validates persistent-only definitions and cycle defaults", () => {
    const base: PersistentGameDefinition<{ turn: number }, { turn: number }, { value: number }> = {
      meta: {
        id: "persistent-test",
        name: "持久测试",
        description: "contract",
        modes: ["persistent"],
        players: { min: 1, max: 4 },
        tags: ["test"],
      },
      stateVersion: 1,
      rulesVersion: 1,
      configSchema: z.object({}),
      submissionSchema: z.object({ value: z.number().int().min(1) }),
      cycleDefaults: {
        totalDays: 3,
        submissionDurationMs: 60_000,
        timezone: "Asia/Shanghai",
      },
      parseState: (input) => z.object({ turn: z.number() }).parse(input),
      create: () => ({ turn: 0 }),
      settle: (state) => ({
        ok: true,
        value: { state, report: { ok: true } },
      }),
      project: (state) => state,
      runtimeStatus: () => ({
        phase: "open",
        deadlineAt: null,
        finished: false,
      }),
    };

    expect(() => definePersistentGame(base)).not.toThrow();
    expect(() =>
      definePersistentGame({
        ...base,
        meta: { ...base.meta, modes: ["quick"] },
      } as unknown as PersistentGameDefinition<
        { turn: number },
        { turn: number },
        { value: number }
      >),
    ).toThrow("persistent mode");
    expect(() =>
      definePersistentGame({
        ...base,
        cycleDefaults: { ...base.cycleDefaults, totalDays: 0 },
      }),
    ).toThrow("totalDays");
    expect(() =>
      definePersistentGame({
        ...base,
        cycleDefaults: {
          ...base.cycleDefaults,
          submissionDurationMs: 0,
        },
      }),
    ).toThrow("submissionDurationMs");
    expect(() =>
      definePersistentGame({
        ...base,
        rulesVersion: 0,
      }),
    ).toThrow("rulesVersion");
  });

  it("is deterministic and treats missing seats as no action", () => {
    const input = settleInput({ 0: 7, 1: 3 });
    const first = persistentFixture.settle(
      persistentFixture.create({
        mode: "persistent",
        players: players(),
        config: {},
        seed: "seed",
        now: 1,
      }) as never,
      input,
      { now: 1, settlementSeed: "settle-seed", dayNumber: 1 },
    );
    const second = persistentFixture.settle(
      persistentFixture.create({
        mode: "persistent",
        players: players(),
        config: {},
        seed: "seed",
        now: 1,
      }) as never,
      input,
      { now: 1, settlementSeed: "settle-seed", dayNumber: 1 },
    );

    expect(first).toEqual(second);
    if (!first.ok) throw new Error(first.error.message);
    expect(first.value.report).toMatchObject({
      submittedCount: 2,
      participantCount: 4,
      total: 10,
    });
    expect(first.value.outcome?.winnerSeats).toEqual([0]);
    expect(input.missingSeats).toEqual([2, 3]);
  });

  it("projects only the viewer's private value", () => {
    const input = settleInput({ 0: 7, 1: 3, 2: 5, 3: 2 });
    const result = persistentFixture.settle(
      persistentFixture.create({
        mode: "persistent",
        players: players(),
        config: {},
        seed: "projection",
        now: 1,
      }) as never,
      input,
      { now: 1, settlementSeed: "projection-seed", dayNumber: 1 },
    );
    if (!result.ok) throw new Error(result.error.message);

    const firstView = persistentFixture.project(
      persistentFixture.parseState(result.value.state) as never,
      { kind: "player", userId: "user-0", seat: 0 },
    ) as { yourLastValue: number | null; scores: unknown };
    const secondView = persistentFixture.project(
      persistentFixture.parseState(result.value.state) as never,
      { kind: "player", userId: "user-1", seat: 1 },
    ) as { yourLastValue: number | null; scores: unknown };

    expect(firstView.yourLastValue).toBe(7);
    expect(secondView.yourLastValue).toBe(3);
    expect(firstView).not.toHaveProperty("lastValues");
    expect(secondView).not.toHaveProperty("lastValues");
  });

  it("registers persistent definitions separately from quick games", () => {
    const registry = new PersistentGameRegistry();
    registry.register(persistentFixture);
    expect(registry.has("persistent-fixture")).toBe(true);
    expect(registry.get("persistent-fixture").meta.id).toBe(
      "persistent-fixture",
    );
    expect(registry.list()).toHaveLength(1);
    expect(() => registry.register(persistentFixture)).toThrow(
      "already registered",
    );
    expect(() => registry.get("missing")).toThrow("Unknown persistent game");
  });
});
