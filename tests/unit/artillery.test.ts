import { describe, expect, it } from "vitest";
import {
  buildArtillery,
  damageFromExplosion,
  finishArtillery,
  fireArtillery,
} from "@/games/artillery/rules/actions";
import {
  isArtilleryInCrater,
} from "@/games/artillery/rules/ballistics";
import { ARTILLERY_AMMO_PROFILES } from "@/games/artillery/rules/ammo";
import {
  createArtilleryState,
  maxArtilleryShots,
  migrateArtilleryState,
} from "@/games/artillery/rules/state";
import type {
  ArtilleryShot,
  ArtilleryState,
  ArtilleryTank,
} from "@/games/artillery/rules/types";
import { projectArtillery } from "@/games/artillery/projection";
import { artillery } from "@/games/artillery/definition";
import { parseGameState } from "@/platform/engine/definitions";

function players(count: number) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `artillery-user-${seat}`,
    seat,
    displayName: `炮手 ${seat}`,
  }));
}

function tank(
  seat: number,
  x: number,
  y: number,
  hp: number,
  overrides: Partial<ArtilleryTank> = {},
): ArtilleryTank {
  return {
    seat,
    x,
    y,
    hp,
    fortify: 0,
    ammo: { heavy: 0, digger: 0 },
    canBuild: false,
    ...overrides,
  };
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
    terrain: Array<number>(151).fill(60),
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
  it("creates tanks with HP, fortify, ammo and a 151-point terrain", () => {
    const state = base(2);
    expect(state.version).toBe(3);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(state.terrain).toHaveLength(151);
    expect(state.tanks).toHaveLength(2);
    expect(state.tanks.every((entry) => entry.hp === 100)).toBe(true);
    expect(state.tanks.every((entry) => entry.fortify === 30)).toBe(true);
    expect(state.tanks.every((entry) => entry.ammo.heavy === 1)).toBe(true);
    expect(state.tanks.every((entry) => entry.ammo.digger === 1)).toBe(true);
    expect(state.tanks.every((entry) => entry.canBuild)).toBe(true);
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

  it("migrates v1 tanks and shots to the fortify/ammo schema", () => {
    const state = base(2);
    const legacy = {
      ...state,
      version: 1 as const,
      terrain: Array.from({ length: state.terrain.length }, () => 40),
      tanks: state.tanks.map((entry, index) => ({
        seat: entry.seat,
        x: index === 0 ? 16 : 84,
        y: 40,
        hp: entry.hp,
      })),
      lastShot: {
        seat: 0,
        angle: 45,
        power: 40,
        path: [{ x: 0, y: 0 }],
        explosion: { x: 0, y: 0 },
        damages: [{ seat: 1, amount: 10 }],
      },
    };

    const migrated = migrateArtilleryState(legacy);
    expect(migrated.version).toBe(3);
    expect(migrated.tanks.every((entry) => entry.fortify === 0)).toBe(true);
    expect(migrated.tanks.every((entry) => entry.ammo.heavy === 0)).toBe(true);
    expect(migrated.tanks.every((entry) => entry.canBuild)).toBe(true);
    expect(migrated.lastShot?.ammo).toBe("standard");
    expect(migrated.lastShot?.damages[0]?.fortify).toBe(0);

    const viaPlatform = parseGameState(artillery, legacy) as ArtilleryState;
    expect(viaPlatform.version).toBe(3);
  });
});

describe("artillery damage model", () => {
  const terrain = Array<number>(151).fill(60);

  it("separates direct hits from splash", () => {
    const profile = ARTILLERY_AMMO_PROFILES.standard;
    const tanks = [tank(0, 50, 60, 100)];
    const direct = damageFromExplosion(
      tanks,
      { x: 50, y: 57 },
      profile,
      terrain,
    );
    const splash = damageFromExplosion(
      tanks,
      { x: 54.5, y: 57 },
      profile,
      terrain,
    );
    expect(direct[0]?.amount).toBe(45);
    expect(splash[0]?.amount).toBe(6);
  });

  it("reduces ground blast inside a crater", () => {
    const crater = Array<number>(151).fill(60);
    crater[50] = 70;
    const profile = ARTILLERY_AMMO_PROFILES.standard;
    expect(isArtilleryInCrater(crater, 50)).toBe(true);
    expect(isArtilleryInCrater(terrain, 50)).toBe(false);

    const open = damageFromExplosion(
      [tank(0, 50, 60, 100)],
      { x: 50, y: 57 },
      profile,
      terrain,
    );
    const covered = damageFromExplosion(
      [tank(0, 50, 70, 100)],
      { x: 50, y: 67 },
      profile,
      crater,
    );
    expect(open[0]?.amount).toBe(45);
    expect(covered[0]?.amount).toBe(38);
  });

  it("lets the digger round punish crater cover", () => {
    const crater = Array<number>(151).fill(60);
    crater[50] = 70;
    const digger = damageFromExplosion(
      [tank(0, 50, 70, 100)],
      { x: 50, y: 67 },
      ARTILLERY_AMMO_PROFILES.digger,
      crater,
    );
    expect(digger[0]?.amount).toBe(38);
  });

  it("keeps a high arc above the map and lands", () => {
    const state = flatState([
      tank(0, 30, 60, 100),
      tank(1, 120, 60, 100),
    ]);
    const result = fireArtillery(state, 0, 90, 100);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const path = result.value.state.lastShot?.path ?? [];
    expect(path.some((point) => point.y < 0)).toBe(true);
    expect(result.value.state.lastShot?.explosion.y).toBeGreaterThanOrEqual(
      0,
    );
  });
});

describe("artillery shots", () => {
  it("rejects out-of-turn, bad angle/power, bad ammo and dead shooters", () => {
    const state = flatState([
      tank(0, 20, 60, 100),
      tank(1, 50, 60, 100),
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

    const noAmmo = fireArtillery(state, 0, 45, 25, "heavy");
    expect(noAmmo.ok).toBe(false);
    if (!noAmmo.ok) expect(noAmmo.error.code).toBe("NO_AMMO");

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
        tanks: [tank(0, 20, 60, 0), tank(1, 50, 60, 100)],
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
      tank(0, 20, 60, 100),
      tank(1, 50, 60, 100),
    ]);

    const result = fireArtillery(state, 0, 45, 25);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.shotCount).toBe(1);
    expect(result.value.state.lastShot?.path.length).toBeGreaterThan(2);
    expect(result.value.state.lastShot?.ammo).toBe("standard");
    const target = result.value.state.tanks.find((entry) => entry.seat === 1)!;
    expect(target.hp).toBeLessThan(100);
    expect(
      result.value.state.lastShot?.damages.some(
        (damage) => damage.seat === 1 && damage.amount > 0,
      ),
    ).toBe(true);
  });

  it("lets fortify absorb damage before HP", () => {
    const state = flatState([
      tank(0, 20, 60, 100),
      tank(1, 50, 60, 100, { fortify: 30 }),
    ]);

    const result = fireArtillery(state, 0, 45, 25);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const target = result.value.state.tanks.find((entry) => entry.seat === 1)!;
    const damage = result.value.state.lastShot!.damages.find(
      (entry) => entry.seat === 1,
    )!;
    expect(damage.fortify).toBeGreaterThan(0);
    expect(target.fortify).toBe(30 - damage.fortify);
    expect(target.hp).toBe(100 - damage.amount);
    expect(target.hp).toBeGreaterThanOrEqual(60);
  });

  it("heavy ammo breaks fortify and is consumed", () => {
    const state = flatState([
      tank(0, 20, 60, 100, { ammo: { heavy: 1, digger: 0 } }),
      tank(1, 50, 60, 100, { fortify: 30 }),
    ]);

    const result = fireArtillery(state, 0, 45, 25, "heavy");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const shooter = result.value.state.tanks.find((entry) => entry.seat === 0)!;
    const target = result.value.state.tanks.find((entry) => entry.seat === 1)!;
    expect(shooter.ammo.heavy).toBe(0);
    expect(target.fortify).toBe(0);
    expect(target.hp).toBeLessThan(100);

    const again = fireArtillery(
      { ...result.value.state, currentSeat: 0 },
      0,
      45,
      25,
      "heavy",
    );
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error.code).toBe("NO_AMMO");
  });

  it("digger ammo pierces fortify and digs a deeper crater", () => {
    const state = flatState([
      tank(0, 20, 60, 100, { ammo: { heavy: 0, digger: 1 } }),
      tank(1, 50, 60, 100, { fortify: 30 }),
    ]);

    const result = fireArtillery(state, 0, 45, 25, "digger");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const target = result.value.state.tanks.find((entry) => entry.seat === 1)!;
    const damage = result.value.state.lastShot!.damages.find(
      (entry) => entry.seat === 1,
    )!;
    expect(damage.fortify).toBe(0);
    expect(target.fortify).toBe(30);
    expect(target.hp).toBeLessThan(100);
    const craterX = Math.round(result.value.state.lastShot!.explosion.x);
    expect(result.value.state.terrain[craterX]!).toBeGreaterThan(60);
  });

  it("digs terrain around the explosion and settles tanks", () => {
    const state = flatState([
      tank(0, 20, 60, 100),
      tank(1, 50, 60, 100),
    ]);

    const result = fireArtillery(state, 0, 0, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const craterX = Math.round(result.value.state.lastShot!.explosion.x);
    expect(result.value.state.terrain[craterX]!).toBeGreaterThan(60);
    const target = result.value.state.tanks.find((entry) => entry.seat === 1)!;
    expect(target.y).toBe(result.value.state.terrain[50]!);
  });

  it("allows self-damage from a low shot", () => {
    const state = flatState([
      tank(0, 20, 60, 100),
      tank(1, 80, 60, 100),
    ]);

    const result = fireArtillery(state, 0, 0, 10);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const shooter = result.value.state.tanks.find((entry) => entry.seat === 0)!;
    expect(shooter.hp).toBeLessThan(100);
  });

  it("kills a target and finishes with one survivor", () => {
    const state = flatState([
      tank(0, 20, 60, 100),
      tank(1, 50, 60, 5),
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
      [tank(0, 20, 60, 100), tank(1, 80, 60, 100)],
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

describe("artillery fortify building", () => {
  it("repairs fortify once and passes the turn without using a shot", () => {
    const state = flatState([
      tank(0, 20, 60, 100, { fortify: 10, canBuild: true }),
      tank(1, 80, 60, 100, { canBuild: true }),
    ]);

    const result = buildArtillery(state, 0);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.state.tanks[0]!.fortify).toBe(30);
    expect(result.value.state.tanks[0]!.canBuild).toBe(false);
    expect(result.value.state.shotCount).toBe(0);
    expect(result.value.state.currentSeat).toBe(1);
  });

  it("rejects a second build, a full fortify and out-of-turn builds", () => {
    const state = flatState([
      tank(0, 20, 60, 100, { fortify: 10, canBuild: true }),
      tank(1, 80, 60, 100, { canBuild: true }),
    ]);

    const outOfTurn = buildArtillery(state, 1);
    expect(outOfTurn.ok).toBe(false);
    if (!outOfTurn.ok) expect(outOfTurn.error.code).toBe("NOT_YOUR_TURN");

    const first = buildArtillery(state, 0);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const again = buildArtillery(first.value.state, 1);
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    const second = buildArtillery(again.value.state, 0);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error.code).toBe("NO_BUILD");

    const full = buildArtillery(
      {
        ...state,
        currentSeat: 0,
        tanks: [
          tank(0, 20, 60, 100, { fortify: 30, canBuild: true }),
          tank(1, 80, 60, 100),
        ],
      },
      0,
    );
    expect(full.ok).toBe(false);
    if (!full.ok) expect(full.error.code).toBe("FORTIFY_FULL");
  });
});

describe("artillery tie scoring", () => {
  const dummyShot: ArtilleryShot = {
    seat: 0,
    angle: 45,
    power: 40,
    ammo: "standard",
    path: [{ x: 0, y: 0 }],
    explosion: { x: 0, y: 0 },
    damages: [],
  };

  it("keeps a partial top HP tie as co-winners", () => {
    const state = base(4);
    const result = finishArtillery(
      state,
      [
        tank(0, 10, 60, 50),
        tank(1, 36, 60, 50),
        tank(2, 64, 40, 10),
        tank(3, 90, 40, 10),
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
        tank(0, 10, 60, 50),
        tank(1, 36, 60, 50),
        tank(2, 64, 60, 50),
        tank(3, 90, 60, 50),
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
  it("returns public terrain, tanks, fortify, ammo and max shots", () => {
    const state = flatState([
      tank(0, 20, 60, 100, { fortify: 20, canBuild: true }),
      tank(1, 50, 60, 80),
    ]);
    const view = projectArtillery(state, {
      kind: "player",
      userId: "artillery-user-0",
      seat: 0,
    });

    expect(view.selfSeat).toBe(0);
    expect(view.terrain).toEqual(state.terrain);
    expect(view.tanks).toHaveLength(2);
    expect(view.tanks[0]!.fortify).toBe(20);
    expect(view.tanks[0]!.canBuild).toBe(true);
    expect(view.maxShots).toBe(12);
    expect(view.lastShot).toBeNull();

    view.tanks[0]!.hp = 0;
    view.tanks[0]!.ammo.heavy = 9;
    view.terrain[0] = 0;
    expect(state.tanks[0]?.hp).toBe(100);
    expect(state.tanks[0]?.ammo.heavy).toBe(0);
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
  it("finishes 100 deterministic games with mixed ammo and builds", () => {
    for (let game = 0; game < 100; game += 1) {
      const count = 2 + (game % 3);
      let state = base(count, `artillery-simulation-${game}`);
      let guard = 0;

      while (state.phase !== "finished" && guard < 200) {
        guard += 1;
        const seat = state.currentSeat;
        const tank = state.tanks.find((entry) => entry.seat === seat)!;

        if (tank.canBuild && tank.fortify < 30 && (game + guard) % 5 === 0) {
          const built = buildArtillery(state, seat);
          if (!built.ok) throw new Error(built.error.code);
          state = built.value.state;
          continue;
        }

        const ammo =
          tank.ammo.heavy > 0
            ? "heavy"
            : tank.ammo.digger > 0
              ? "digger"
              : "standard";
        const angle = 30 + ((game * 7 + guard * 13) % 121);
        const power = 10 + ((game * 11 + guard * 17) % 91);
        const result = fireArtillery(state, seat, angle, power, ammo);
        if (!result.ok) throw new Error(result.error.code);
        state = result.value.state;
      }

      expect(state.phase).toBe("finished");
      expect(guard).toBeLessThan(200);
      expect(() => JSON.stringify(state)).not.toThrow();
    }
  });
});
