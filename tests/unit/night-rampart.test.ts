import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import { nightRampart } from "@/games/night-rampart/definition";
import { projectNightRampart } from "@/games/night-rampart/projection";
import {
  resolveNightRampartRound,
  simulateWave,
} from "@/games/night-rampart/rules/actions";
import {
  createNightRampartState,
  slotOwnerSeat,
} from "@/games/night-rampart/rules/state";
import type {
  NightRampartState,
  NightRampartTowerType,
} from "@/games/night-rampart/rules/types";

function players(count: number) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `night-user-${seat}`,
    seat,
    displayName: `守夜人 ${seat}`,
  }));
}

function base(count = 2, seed = "night-test"): NightRampartState {
  return createNightRampartState(players(count), seed);
}

function build(
  seat: number,
  slot: number,
  tower: NightRampartTowerType = "arrow",
): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "build",
      payload: { slot, tower },
    },
  };
}

function upgrade(
  seat: number,
  slot: number,
): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "upgrade",
      payload: { slot },
    },
  };
}

function wait(seat: number): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "wait",
      payload: {},
    },
  };
}

function play(
  state: NightRampartState,
  actions: Array<{ seat: number; action: GameAction }>,
): NightRampartState {
  const result = resolveNightRampartRound(state, actions, { now: 0 });
  if (!result.ok) throw new Error(result.error.code);
  return result.value.state;
}

describe("night rampart setup", () => {
  it("creates shared base, gold and slot ownership", () => {
    const state = base(2);
    expect(state.version).toBe(1);
    expect(state.wave).toBe(1);
    expect(state.baseHp).toBe(20);
    expect(state.gold).toBe(50);
    expect(state.towers).toEqual([]);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(slotOwnerSeat(state.seatOrder, 0)).toBe(0);
    expect(slotOwnerSeat(state.seatOrder, 1)).toBe(1);
    expect(slotOwnerSeat(state.seatOrder, 2)).toBe(0);
  });

  it("supports 3 and 4 players", () => {
    expect(base(3).seatOrder).toEqual([0, 1, 2]);
    expect(base(4).seatOrder).toEqual([0, 1, 2, 3]);
    expect(() => base(1)).toThrow();
    expect(() => base(5)).toThrow();
  });
});

describe("night rampart building", () => {
  it("builds towers, spends shared gold and clears wave one", () => {
    let state = base(2);
    state = play(state, [build(0, 0), build(1, 1)]);
    expect(state.towers).toHaveLength(2);
    expect(state.gold).toBe(30);
    expect(state.phase).toBe("playing");
    expect(state.wave).toBe(2);
    expect(state.lastReport?.kills).toBe(4);
    expect(state.lastReport?.leaked).toBe(0);
    expect(state.baseHp).toBe(20);
  });

  it("rejects another player's slot and duplicate seats", () => {
    const state = base(2);
    const wrongOwner = resolveNightRampartRound(
      state,
      [build(0, 1), wait(1)],
      { now: 0 },
    );
    expect(wrongOwner.ok).toBe(false);
    if (!wrongOwner.ok) {
      expect(wrongOwner.error.code).toBe("INVALID_SLOT_OWNER");
    }

    const duplicate = resolveNightRampartRound(
      state,
      [build(0, 0), build(0, 2)],
      { now: 0 },
    );
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.error.code).toBe("DUPLICATE_SEAT");
    }
  });

  it("skips a build when shared gold is already spent", () => {
    let state = base(2);
    state = { ...state, gold: 25 };
    state = play(state, [build(0, 0, "arrow"), build(1, 1, "arrow")]);
    const towerSlots = state.towers.map((tower) => tower.slot);
    expect(towerSlots).toEqual([0]);
    expect(state.lastReport?.skipped.some((entry) => entry.reason === "金币不足")).toBe(true);
  });

  it("upgrades a tower and spends the upgrade cost", () => {
    let state = base(2);
    state = { ...state, towers: [
      { slot: 0, ownerSeat: 0, type: "arrow", level: 1 },
    ], gold: 100 };
    state = play(state, [upgrade(0, 0), wait(1)]);
    expect(state.towers[0]?.level).toBe(2);
    expect(state.gold).toBe(85 + state.lastReport!.goldEarned);
  });
});

describe("night rampart simulation", () => {
  it("leaks enemies when there are no towers", () => {
    const result = simulateWave([], 1);
    expect(result.kills).toBe(0);
    expect(result.leaked).toBe(4);
    expect(result.baseDamage).toBe(4);
  });

  it("does not let frost alone stop a full wave", () => {
    const result = simulateWave(
      [{ slot: 0, ownerSeat: 0, type: "frost", level: 1 }],
      1,
    );
    expect(result.leaked).toBeGreaterThan(0);
  });

  it("cannon splash clears a cluster in fewer ticks than single-target", () => {
    const enemies = [4.9, 5, 5.1].map((progress, index) => ({
      id: 900 + index,
      hp: 12,
      maxHp: 12,
      progress,
      speed: 0,
      boss: false,
      reward: 0,
    }));
    const cannon = simulateWave(
      [{ slot: 3, ownerSeat: 0, type: "cannon", level: 1 }],
      1,
      enemies,
    );
    const arrow = simulateWave(
      [{ slot: 3, ownerSeat: 0, type: "arrow", level: 1 }],
      1,
      enemies,
    );
    expect(cannon.kills).toBe(3);
    expect(arrow.kills).toBe(3);
    expect(cannon.ticks).toBeLessThan(arrow.ticks);
  });

  it("frost lengthens a tanky enemy's run", () => {
    const enemies = [
      {
        id: 901,
        hp: 1000,
        maxHp: 1000,
        progress: 0,
        speed: 1,
        boss: false,
        reward: 0,
      },
    ];
    const none = simulateWave([], 1, enemies);
    const frost = simulateWave(
      [{ slot: 1, ownerSeat: 0, type: "frost", level: 1 }],
      1,
      enemies,
    );
    expect(none.ticks).toBe(20);
    expect(frost.ticks).toBeGreaterThan(none.ticks);
  });

  it("wins eight waves with a simple build-and-upgrade plan", () => {
    let state = base(4, "night-sim");
    for (let wave = 1; wave <= 8 && state.phase === "playing"; wave += 1) {
      const actions: Array<{ seat: number; action: GameAction }> = [];
      for (const seat of state.seatOrder) {
        const owned = state.towers.filter((tower) => tower.ownerSeat === seat);
        const openSlot = Array.from({ length: 12 }, (_, slot) => slot).find(
          (slot) =>
            slotOwnerSeat(state.seatOrder, slot) === seat &&
            !state.towers.some((tower) => tower.slot === slot),
        );
        const upgradable = owned.find((tower) => tower.level < 3);
        if (openSlot !== undefined && state.gold >= 20) {
          actions.push(build(seat, openSlot, "arrow"));
        } else if (upgradable && state.gold >= 15) {
          actions.push(upgrade(seat, upgradable.slot));
        } else {
          actions.push(wait(seat));
        }
      }
      state = play(state, actions);
    }
    expect(state.phase).toBe("finished");
    expect(state.winnerSeats).toEqual([0, 1, 2, 3]);
    expect(state.reason).toContain("守住了");
  });

  it("fails when the base is destroyed", () => {
    let state = base(2);
    state = { ...state, baseHp: 1 };
    state = play(state, [wait(0), wait(1)]);
    expect(state.phase).toBe("finished");
    expect(state.baseHp).toBe(0);
    expect(state.winnerSeats).toEqual([]);
    expect(state.reason).toContain("基地");
  });
});

describe("night rampart projection", () => {
  it("returns public state and rejects outsiders", () => {
    const state = base(2);
    const view = projectNightRampart(state, {
      kind: "player",
      userId: "night-user-0",
      seat: 0,
    });
    expect(view.selfSeat).toBe(0);
    expect(view.totalWaves).toBe(8);
    expect(view.slots).toHaveLength(12);
    expect(view.towers).toEqual([]);
    expect(view.baseHp).toBe(20);

    view.gold = 999;
    expect(state.gold).toBe(50);

    expect(() =>
      projectNightRampart(state, {
        kind: "player",
        userId: "outsider",
        seat: 9,
      }),
    ).toThrow();
  });

  it("matches the definition contract", () => {
    expect(nightRampart.meta.id).toBe("night-rampart");
    expect(nightRampart.stateVersion).toBe(1);
  });
});
