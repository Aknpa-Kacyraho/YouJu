import type {
  ActionContext,
  GameAction,
  GameResult,
  StateChange,
} from "../../contract";
import {
  ARTILLERY_MAX_FORTIFY,
  ARTILLERY_TERRAIN_POINTS,
  type ArtilleryAmmoType,
  type ArtilleryDamage,
  type ArtilleryPoint,
  type ArtilleryShot,
  type ArtilleryState,
  type ArtilleryTank,
} from "./types";
import { maxArtilleryShots } from "./state";

const GRAVITY = 0.18;
const SPEED_FACTOR = 0.09;
const TANK_RADIUS = 2.5;
const PROJECTILE_MAX_STEPS = 239;

interface AmmoProfile {
  blast: number;
  maxDamage: number;
  craterRadius: number;
  craterDepth: number;
  /** 钻地弹无视工事，直接伤 HP。 */
  pierceFortify: boolean;
}

const AMMO_PROFILES: Record<ArtilleryAmmoType, AmmoProfile> = {
  standard: {
    blast: 9,
    maxDamage: 40,
    craterRadius: 4,
    craterDepth: 5,
    pierceFortify: false,
  },
  heavy: {
    blast: 13,
    maxDamage: 55,
    craterRadius: 6,
    craterDepth: 8,
    pierceFortify: false,
  },
  digger: {
    blast: 6,
    maxDamage: 22,
    craterRadius: 9,
    craterDepth: 12,
    pierceFortify: true,
  },
};

const AMMO_LABEL: Record<ArtilleryAmmoType, string> = {
  standard: "标准弹",
  heavy: "重弹",
  digger: "钻地弹",
};

function ok(
  value: StateChange<ArtilleryState>,
): GameResult<StateChange<ArtilleryState>> {
  return { ok: true, value };
}

function error(code: string, message: string): GameResult<never> {
  return { ok: false, error: { code, message } };
}

function distance(
  left: ArtilleryPoint,
  right: ArtilleryPoint,
): number {
  return Math.hypot(left.x - right.x, left.y - right.y);
}

function terrainAt(state: ArtilleryState, x: number): number {
  const index = Math.max(
    0,
    Math.min(ARTILLERY_TERRAIN_POINTS - 1, Math.round(x)),
  );
  return state.terrain[index]!;
}

function tankCenter(tank: ArtilleryTank): ArtilleryPoint {
  return { x: tank.x, y: tank.y - 3 };
}

function simulateShot(
  state: ArtilleryState,
  tank: ArtilleryTank,
  angle: number,
  power: number,
): { path: ArtilleryPoint[]; explosion: ArtilleryPoint } {
  const radians = (angle * Math.PI) / 180;
  const speed = power * SPEED_FACTOR;
  let x = tank.x;
  let y = tank.y - 4;
  const velocityX = Math.cos(radians) * speed;
  let velocityY = -Math.sin(radians) * speed;
  const path: ArtilleryPoint[] = [{ x, y }];
  let explosion: ArtilleryPoint | null = null;

  for (let step = 0; step < PROJECTILE_MAX_STEPS; step += 1) {
    x += velocityX;
    y += velocityY;
    velocityY += GRAVITY;
    path.push({ x, y });

    if (x < 0 || x > 100 || y > 60) {
      explosion = { x, y };
      break;
    }

    const ground = terrainAt(state, x);
    if (y >= ground) {
      explosion = { x, y: ground };
      break;
    }

    if (step > 2) {
      const hit = state.tanks.find(
        (candidate) =>
          candidate.hp > 0 &&
          distance({ x, y }, tankCenter(candidate)) < TANK_RADIUS,
      );
      if (hit) {
        explosion = { x, y };
        break;
      }
    }
  }

  return {
    path,
    explosion: explosion ?? path[path.length - 1]!,
  };
}

function damageFromExplosion(
  tanks: readonly ArtilleryTank[],
  explosion: ArtilleryPoint,
  profile: AmmoProfile,
): ArtilleryDamage[] {
  return tanks
    .filter((tank) => tank.hp > 0)
    .map((tank) => {
      const hitDistance = distance(explosion, tankCenter(tank));
      if (hitDistance > profile.blast) return null;
      const total = Math.min(
        profile.maxDamage,
        Math.round(
          profile.maxDamage * (1 - hitDistance / profile.blast),
        ),
      );
      if (total <= 0) return null;
      const fortifyAbsorbed = profile.pierceFortify
        ? 0
        : Math.min(tank.fortify, total);
      return {
        seat: tank.seat,
        amount: total - fortifyAbsorbed,
        fortify: fortifyAbsorbed,
      };
    })
    .filter((damage): damage is ArtilleryDamage => damage !== null);
}

function craterTerrain(
  terrain: readonly number[],
  explosion: ArtilleryPoint,
  radius: number,
  depth: number,
): number[] {
  return terrain.map((height, x) => {
    const distanceToBlast = Math.abs(x - explosion.x);
    if (distanceToBlast > radius) return height;
    const falloff = 1 - distanceToBlast / (radius + 1);
    return Math.max(0, height - Math.round(depth * falloff));
  });
}

function settleTanks(
  tanks: readonly ArtilleryTank[],
  terrain: readonly number[],
): ArtilleryTank[] {
  return tanks.map((tank) => ({
    ...tank,
    y: terrain[Math.round(tank.x)] ?? tank.y,
  }));
}

function nextSeat(
  state: ArtilleryState,
  tanks: readonly ArtilleryTank[],
  seat: number,
): number {
  const start = state.seatOrder.indexOf(seat);
  for (let offset = 1; offset <= state.seatOrder.length; offset += 1) {
    const candidate = state.seatOrder[(start + offset) % state.seatOrder.length]!;
    const tank = tanks.find((entry) => entry.seat === candidate);
    if (tank && tank.hp > 0) {
      return candidate;
    }
  }
  return seat;
}

export function finishArtillery(
  state: ArtilleryState,
  tanks: ArtilleryTank[],
  shotCount: number,
  lastShot: ArtilleryShot,
  reason: string,
): StateChange<ArtilleryState> {
  const alive = tanks.filter((tank) => tank.hp > 0);
  let winnerSeats: number[] = [];
  if (alive.length === 1) {
    winnerSeats = [alive[0]!.seat];
  } else if (alive.length > 1) {
    const maxHp = Math.max(...alive.map((tank) => tank.hp));
    const top = alive
      .filter((tank) => tank.hp === maxHp)
      .map((tank) => tank.seat);
    const fullDraw =
      top.length === alive.length && alive.length === tanks.length;
    winnerSeats = top.length === 1 || !fullDraw ? top : [];
  }

  return {
    state: {
      ...state,
      tanks,
      phase: "finished",
      winnerSeats,
      shotCount,
      lastShot,
    },
    outcome: {
      winnerSeats,
      reason,
      summary: {
        hp: tanks.map((tank) => ({
          seat: tank.seat,
          hp: tank.hp,
          fortify: tank.fortify,
        })),
        shotCount,
      },
      result: "COMPLETED",
    },
  };
}

export function fireArtillery(
  state: ArtilleryState,
  seat: number,
  angle: number,
  power: number,
  ammo: ArtilleryAmmoType = "standard",
): GameResult<StateChange<ArtilleryState>> {
  if (state.phase === "finished") {
    return error("FINISHED", "对局已结束");
  }
  if (state.currentSeat !== seat) {
    return error("NOT_YOUR_TURN", "还没轮到你");
  }
  if (
    !Number.isInteger(angle) ||
    angle < 0 ||
    angle > 180
  ) {
    return error("INVALID_ANGLE", "角度必须在 0–180 度之间");
  }
  if (
    !Number.isInteger(power) ||
    power < 10 ||
    power > 100
  ) {
    return error("INVALID_POWER", "力度必须在 10–100 之间");
  }

  const profile = AMMO_PROFILES[ammo];
  if (!profile) {
    return error("INVALID_AMMO", "未知弹药");
  }

  const shooter = state.tanks.find((tank) => tank.seat === seat);
  if (!shooter || shooter.hp <= 0) {
    return error("INVALID_PLAYER", "你的坦克已被击毁");
  }
  if (ammo !== "standard" && shooter.ammo[ammo] <= 0) {
    return error("NO_AMMO", `${AMMO_LABEL[ammo]}已经用完`);
  }

  const { path, explosion } = simulateShot(
    state,
    shooter,
    angle,
    power,
  );
  const damages = damageFromExplosion(state.tanks, explosion, profile);
  const damageBySeat = new Map(
    damages.map((damage) => [damage.seat, damage]),
  );
  const damagedTanks = state.tanks.map((tank) => {
    const damage = damageBySeat.get(tank.seat);
    const ammoLeft =
      tank.seat === seat && ammo !== "standard"
        ? Math.max(0, tank.ammo[ammo] - 1)
        : null;
    return {
      ...tank,
      hp: Math.max(0, tank.hp - (damage?.amount ?? 0)),
      fortify: Math.max(0, tank.fortify - (damage?.fortify ?? 0)),
      ammo:
        ammoLeft === null
          ? tank.ammo
          : { ...tank.ammo, [ammo]: ammoLeft },
    };
  });
  const terrain = craterTerrain(
    state.terrain,
    explosion,
    profile.craterRadius,
    profile.craterDepth,
  );
  const tanks = settleTanks(damagedTanks, terrain);
  const shotCount = state.shotCount + 1;
  const lastShot: ArtilleryShot = {
    seat,
    angle,
    power,
    ammo,
    path,
    explosion,
    damages,
  };

  const alive = tanks.filter((tank) => tank.hp > 0);
  if (alive.length <= 1) {
    return ok(
      finishArtillery(
        state,
        tanks,
        shotCount,
        lastShot,
        alive.length === 1
          ? "最后一名存活玩家获胜"
          : "所有坦克被击毁，平局",
      ),
    );
  }

  if (shotCount >= maxArtilleryShots(state)) {
    const maxHp = Math.max(...alive.map((tank) => tank.hp));
    const top = alive.filter((tank) => tank.hp === maxHp);
    const fullDraw =
      top.length === alive.length && alive.length === tanks.length;
    return ok(
      finishArtillery(
        state,
        tanks,
        shotCount,
        lastShot,
        top.length === 1
          ? "射击上限到达，HP 最高者获胜"
          : fullDraw
            ? "射击上限到达，全员 HP 相同，平局"
            : "射击上限到达，最高 HP 并列",
      ),
    );
  }

  return ok({
    state: {
      ...state,
      terrain,
      tanks,
      currentSeat: nextSeat(state, tanks, seat),
      shotCount,
      lastShot,
    },
  });
}

export function buildArtillery(
  state: ArtilleryState,
  seat: number,
): GameResult<StateChange<ArtilleryState>> {
  if (state.phase === "finished") {
    return error("FINISHED", "对局已结束");
  }
  if (state.currentSeat !== seat) {
    return error("NOT_YOUR_TURN", "还没轮到你");
  }
  const builder = state.tanks.find((tank) => tank.seat === seat);
  if (!builder || builder.hp <= 0) {
    return error("INVALID_PLAYER", "你的坦克已被击毁");
  }
  if (!builder.canBuild) {
    return error("NO_BUILD", "本局已经修筑过一次工事");
  }
  if (builder.fortify >= ARTILLERY_MAX_FORTIFY) {
    return error("FORTIFY_FULL", "工事已经完整");
  }

  const tanks = state.tanks.map((tank) =>
    tank.seat === seat
      ? {
          ...tank,
          fortify: ARTILLERY_MAX_FORTIFY,
          canBuild: false,
        }
      : tank,
  );

  // 修筑不消耗射击次数，但仍算一个回合，交给下一名存活玩家。
  return ok({
    state: {
      ...state,
      tanks,
      currentSeat: nextSeat(state, tanks, seat),
    },
  });
}

export function actArtillery(
  state: ArtilleryState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<ArtilleryState>> {
  if (action.type === "build") {
    return buildArtillery(state, ctx.actor.seat);
  }

  if (action.type !== "fire") {
    return error("INVALID_ACTION_TYPE", "只接受开火或修筑工事");
  }

  const angle = action.payload.angle;
  const power = action.payload.power;
  if (
    typeof angle !== "number" ||
    typeof power !== "number" ||
    !Number.isInteger(angle) ||
    !Number.isInteger(power)
  ) {
    return error("INVALID_ACTION", "角度和力度必须是整数");
  }

  const rawAmmo = action.payload.ammo;
  const ammo: ArtilleryAmmoType =
    rawAmmo === undefined ? "standard" : (rawAmmo as ArtilleryAmmoType);
  if (
    ammo !== "standard" &&
    ammo !== "heavy" &&
    ammo !== "digger"
  ) {
    return error("INVALID_AMMO", "未知弹药");
  }

  return fireArtillery(state, ctx.actor.seat, angle, power, ammo);
}

export function artilleryAmmoProfile(ammo: ArtilleryAmmoType): AmmoProfile {
  return AMMO_PROFILES[ammo];
}

export const ARTILLERY_AMMO_LABEL = AMMO_LABEL;
