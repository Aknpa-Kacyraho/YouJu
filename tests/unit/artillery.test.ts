import { describe, expect, it } from "vitest";
import {
  finishArtillery,
  fireArtillery,
} from "@/games/artillery/rules/actions";
import {
  createArtilleryState,
  maxArtilleryShots,
} from "@/games/artillery/rules/state";
import type {
  ArtilleryShot,
  ArtilleryState,
  ArtilleryTank,
} from "@/games/artillery/rules/types";
import { projectArtillery } from "@/games/artillery/projection";

function players(count: number) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `artillery-user-${seat}`,
    seat,
    displayName: `炮手 ${seat}`,
  }));
}

function base(count = 2, seed = "artillery-test"): ArtilleryState {
  return createArtilleryState(players(count), seed);
}

function flatState(
  tanks: ArtilleryTank[],
  overrides: Partial<ArtilleryState> = {},
): ArtilleryState {
  return {
    ...base(tanks.length),
    terrain: Array<number>(101).fill(40),
    tanks,
    currentSeat: tanks[0]!.seat,
    phase: "playing",
    winnerSeats: [],
    shotCount: 0,
    lastShot: null,
    ...overrides,
  };
}

describe("artillery setup", () => {
  it("creates tanks with 100 HP and a 101-point terrain", () => {
    const state = base(2);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(state.terrain).toHaveLength(101);
    expect(state.tanks).toHaveLength(2);
    expect(state.tanks.every((tank) => tank.hp === 100)).toBe(true);
    expect(state.shotCount).toBe(0);
    expect(state.phase).toBe("playing");
    expect(maxArtilleryShots(state)).toBe(12);
  });

  it("supports 3 and 4 players with more shots", () => {
    expect(base(3).tanks).toHaveLength(3);
    expect(base(4).tanks).toHaveLength(4);
    expect(maxArtilleryShots(base(4))).toBe(24);
  });

  it("rejects invalid player counts and duplicate seats", () => {
    expect(() => createArtilleryState(players(1), "seed")).toThrow();
    expect(() => createArtilleryState(players(5), "seed")).toThrow();
    expect(() =>
      createArtilleryState(
        [
          { userId: "a", seat: 0, displayName: "A" },
          { userId: "b", seat: 0, displayName: "B" },
        ],
        "seed",
      ),
    ).toThrow();
  });
});

describe("artillery shots", () => {
  it("rejects out-of-turn, bad angle/power and dead shooters", () => {
    const state = flatState([
      { seat: 0, x: 20, y: 40, hp: 100 },
      { seat: 1, x: 50, y: 40, hp: 100 },
    ]);

    const outOfTurn = fireArtillery(state, 1, 45, 25);
    expect(outOfTurn.ok).toBe(false);
    if (!outOfTurn.ok) expect(outOfTurn.error.code).toBe("NOT_YOUR_TURN");

    const badAngle = fireArtillery(state, 0, 181, 25);
    expect(badAngle.ok).toBe(false);
    if (!badAngle.ok) expect(badAngle.error.code).toBe("INVALID_ANGLE");

    const badPower = fireArtillery(state, 0, 45, 9);
    expect(badPower.ok).toBe(false);
    if (!badPower.ok) expect(badPower.error.code).toBe("INVALID_POWER");

    const finished = fireArtillery(
      { ...state, phase: "finished" },
      0,
      45,
      25,
    );
    expect(finished.ok).toBe(false);
    if (!finished.ok) expect(finished.error.code).toBe("FINISHED");

    const dead = fireArtillery(
      {
        ...state,
        tanks: [
          { seat: 0, x: 20, y: 40, hp: 0 },
          { seat: 1, x: 50, y: 40, hp: 100 },
        ],
      },
      0,
      45,
      25,
    );
    expect(dead.ok).toBe(false);
    if (!dead.ok) expect(dead.error.code).toBe("INVALID_PLAYER");
  });

  it("flies a ballistic path and damages a nearby tank", () => {
    const state = flatState([
      { seat: 0, x: 20, y: 40, hp: 100 },
      { seat: 1, x: 50, y: 40, hp: 100 },
    ]);

    const result = fireArtillery(state, 0, 45, 25);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.shotCount).toBe(1);
    expect(result.value.state.lastShot?.path.length).toBeGreaterThan(2);
    const target = result.value.state.tanks.find((tank) => tank.seat === 1)!;
    expect(target.hp).toBeLessThan(100);
    expect(
      result.value.state.lastShot?.damages.some(
        (damage) => damage.seat === 1 && damage.amount > 0,
      ),
    ).toBe(true);
  });

  it("allows self-damage from a low shot", () => {
    const state = flatState([
      { seat: 0, x: 20, y: 40, hp: 100 },
      { seat: 1, x: 80, y: 40, hp: 100 },
    ]);

    const result = fireArtillery(state, 0, 0, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const shooter = result.value.state.tanks.find((tank) => tank.seat === 0)!;
    expect(shooter.hp).toBeLessThan(100);
  });

  it("kills a target and finishes with one survivor", () => {
    const state = flatState([
      { seat: 0, x: 20, y: 40, hp: 100 },
      { seat: 1, x: 50, y: 40, hp: 5 },
    ]);

    const result = fireArtillery(state, 0, 45, 25);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.phase).toBe("finished");
    expect(result.value.state.winnerSeats).toEqual([0]);
    expect(result.value.outcome?.winnerSeats).toEqual([0]);
  });

  it("ends by HP when the shot limit is reached", () => {
    const state = flatState(
      [
        { seat: 0, x: 20, y: 40, hp: 100 },
        { seat: 1, x: 80, y: 40, hp: 100 },
      ],
      { shotCount: 11 },
    );

    const result = fireArtillery(state, 0, 0, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.phase).toBe("finished");
    expect(result.value.state.winnerSeats).toEqual([1]);
    expect(result.value.outcome?.reason).toContain("射击上限");
  });
});

describe("artillery tie scoring", () => {
  const dummyShot: ArtilleryShot = {
    seat: 0,
    angle: 45,
    power: 40,
    path: [{ x: 0, y: 0 }],
    explosion: { x: 0, y: 0 },
    damages: [],
  };

  it("keeps a partial top HP tie as co-winners", () => {
    const state = base(4);
    const result = finishArtillery(
      state,
      [
        { seat: 0, x: 10, y: 40, hp: 50 },
        { seat: 1, x: 36, y: 40, hp: 50 },
        { seat: 2, x: 64, y: 40, hp: 10 },
        { seat: 3, x: 90, y: 40, hp: 10 },
      ],
      24,
      dummyShot,
      "射击上限到达，最高 HP 并列",
    );

    expect(result.state.winnerSeats).toEqual([0, 1]);
    expect(result.outcome?.winnerSeats).toEqual([0, 1]);
  });

  it("keeps an all-alive equal HP board as a full draw", () => {
    const state = base(4);
    const result = finishArtillery(
      state,
      [
        { seat: 0, x: 10, y: 40, hp: 50 },
        { seat: 1, x: 36, y: 40, hp: 50 },
        { seat: 2, x: 64, y: 40, hp: 50 },
        { seat: 3, x: 90, y: 40, hp: 50 },
      ],
      24,
      dummyShot,
      "射击上限到达，全员 HP 相同，平局",
    );

    expect(result.state.winnerSeats).toEqual([]);
    expect(result.outcome?.winnerSeats).toEqual([]);
  });
});

describe("artillery projection", () => {
  it("returns public terrain, tanks and max shots", () => {
    const state = flatState([
      { seat: 0, x: 20, y: 40, hp: 100 },
      { seat: 1, x: 50, y: 40, hp: 80 },
    ]);
    const view = projectArtillery(state, {
      kind: "player",
      userId: "artillery-user-0",
      seat: 0,
    });

    expect(view.selfSeat).toBe(0);
    expect(view.terrain).toEqual(state.terrain);
    expect(view.tanks).toHaveLength(2);
    expect(view.maxShots).toBe(12);
    expect(view.lastShot).toBeNull();

    view.tanks[0]!.hp = 0;
    view.terrain[0] = 0;
    expect(state.tanks[0]?.hp).toBe(100);
    expect(state.terrain[0]).not.toBe(0);
  });

  it("rejects a viewer who is not a player", () => {
    expect(() =>
      projectArtillery(base(2), {
        kind: "player",
        userId: "outsider",
        seat: 9,
      }),
    ).toThrow();
  });
});

describe("artillery simulation", () => {
  it("finishes 100 deterministic games", () => {
    for (let game = 0; game < 100; game += 1) {
      const count = 2 + (game % 3);
      let state = base(count, `artillery-simulation-${game}`);
      for (let step = 0; step < maxArtilleryShots(state); step += 1) {
        if (state.phase === "finished") break;
        const result = fireArtillery(
          state,
          state.currentSeat,
          45,
          55,
        );
        if (!result.ok) throw new Error(result.error.code);
        state = result.value.state;
      }
      expect(state.phase).toBe("finished");
      expect(() => JSON.stringify(state)).not.toThrow();
    }
  });
});
