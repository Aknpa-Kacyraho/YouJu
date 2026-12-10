import type {
  ActionContext,
  GameAction,
  GameResult,
  StateChange,
} from "../../contract";
import {
  ARTILLERY_BLAST_RADIUS,
  ARTILLERY_MAX_DAMAGE,
  ARTILLERY_TERRAIN_POINTS,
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
): ArtilleryDamage[] {
  return tanks
    .filter((tank) => tank.hp > 0)
    .map((tank) => {
      const hitDistance = distance(explosion, tankCenter(tank));
      if (hitDistance > ARTILLERY_BLAST_RADIUS) return null;
      const amount = Math.min(
        ARTILLERY_MAX_DAMAGE,
        Math.round(
          ARTILLERY_MAX_DAMAGE *
            (1 - hitDistance / ARTILLERY_BLAST_RADIUS),
        ),
      );
      return amount > 0 ? { seat: tank.seat, amount } : null;
    })
    .filter((damage): damage is ArtilleryDamage => damage !== null);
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

  const shooter = state.tanks.find((tank) => tank.seat === seat);
  if (!shooter || shooter.hp <= 0) {
    return error("INVALID_PLAYER", "你的坦克已被击毁");
  }

  const { path, explosion } = simulateShot(
    state,
    shooter,
    angle,
    power,
  );
  const damages = damageFromExplosion(state.tanks, explosion);
  const damageBySeat = new Map(
    damages.map((damage) => [damage.seat, damage.amount]),
  );
  const tanks = state.tanks.map((tank) => ({
    ...tank,
    hp: Math.max(0, tank.hp - (damageBySeat.get(tank.seat) ?? 0)),
  }));
  const shotCount = state.shotCount + 1;
  const lastShot: ArtilleryShot = {
    seat,
    angle,
    power,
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

  const start = state.seatOrder.indexOf(seat);
  let currentSeat = seat;
  for (let offset = 1; offset <= state.seatOrder.length; offset += 1) {
    const candidate = state.seatOrder[(start + offset) % state.seatOrder.length]!;
    const tank = tanks.find((entry) => entry.seat === candidate);
    if (tank && tank.hp > 0) {
      currentSeat = candidate;
      break;
    }
  }

  return ok({
    state: {
      ...state,
      tanks,
      currentSeat,
      shotCount,
      lastShot,
    },
  });
}

export function actArtillery(
  state: ArtilleryState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<ArtilleryState>> {
  if (action.type !== "fire") {
    return error("INVALID_ACTION_TYPE", "只接受开火行动");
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

  return fireArtillery(state, ctx.actor.seat, angle, power);
}
