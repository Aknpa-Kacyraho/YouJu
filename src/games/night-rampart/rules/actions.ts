import type {
  GameAction,
  GameContext,
  GameResult,
  RoundAction,
  StateChange,
} from "../../contract";
import {
  NIGHT_RAMPART_MAX_LEVEL,
  NIGHT_RAMPART_PATH,
  NIGHT_RAMPART_TOWER_TYPES,
  NIGHT_RAMPART_TOWERS,
  NIGHT_RAMPART_TOTAL_WAVES,
  NIGHT_RAMPART_WAVE_BONUS,
  type NightRampartEnemy,
  type NightRampartState,
  type NightRampartTower,
  type NightRampartTowerType,
  type NightRampartWaveReport,
} from "./types";
import {
  isValidSlot,
  slotOwnerSeat,
  slotPathIndex,
} from "./state";

interface SimulatedWave {
  kills: number;
  leaked: number;
  baseDamage: number;
  goldEarned: number;
  towerDamage: number;
  ticks: number;
  remaining: NightRampartEnemy[];
  log: string[];
}

interface EnemyInSim extends NightRampartEnemy {
  slowed: boolean;
}

function ok(
  value: StateChange<NightRampartState>,
): GameResult<StateChange<NightRampartState>> {
  return { ok: true, value };
}

function error(code: string, message: string): GameResult<never> {
  return { ok: false, error: { code, message } };
}

export function enemyForWave(wave: number): {
  count: number;
  hp: number;
  speed: number;
  reward: number;
  boss: boolean;
} {
  return {
    count: 4 + (wave - 1),
    hp: 24 + (wave - 1) * 18,
    speed: 1,
    reward: 2 + wave,
    boss: false,
  };
}

export function spawnWave(wave: number): EnemyInSim[] {
  const profile = enemyForWave(wave);
  const enemies: EnemyInSim[] = Array.from(
    { length: profile.count },
    (_, index) => ({
      id: wave * 100 + index,
      hp: profile.hp,
      maxHp: profile.hp,
      progress: -index * 0.8,
      speed: profile.speed,
      boss: false,
      reward: profile.reward,
      slowed: false,
    }),
  );
  if (wave === NIGHT_RAMPART_TOTAL_WAVES) {
    enemies.push({
      id: 899,
      hp: 600,
      maxHp: 600,
      progress: -7,
      speed: 0.5,
      boss: true,
      reward: 50,
      slowed: false,
    });
  }
  return enemies;
}

function damageEnemy(
  enemy: EnemyInSim,
  amount: number,
  result: { towerDamage: number; goldEarned: number; kills: number },
): void {
  if (enemy.hp <= 0) return;
  const applied = Math.min(enemy.hp, amount);
  enemy.hp -= applied;
  result.towerDamage += applied;
  if (enemy.hp <= 0) {
    result.kills += 1;
    result.goldEarned += enemy.reward;
  }
}

export function simulateWave(
  towers: readonly NightRampartTower[],
  wave: number,
  enemiesOverride?: readonly NightRampartEnemy[],
): SimulatedWave {
  const enemies: EnemyInSim[] = (
    enemiesOverride ?? spawnWave(wave)
  ).map((enemy) => ({ ...enemy, slowed: false }));
  const result = {
    kills: 0,
    leaked: 0,
    baseDamage: 0,
    goldEarned: 0,
    towerDamage: 0,
  };
  const orderedTowers = [...towers].sort(
    (left, right) => left.slot - right.slot,
  );
  let ticks = 0;

  const active = () =>
    enemies.filter(
      (enemy) => enemy.hp > 0 && enemy.progress < NIGHT_RAMPART_PATH,
    );

  while (active().length > 0 && ticks < 400) {
    for (const tower of orderedTowers) {
      const stats = NIGHT_RAMPART_TOWERS[tower.type];
      const center = slotPathIndex(tower.slot);
      const inRange = enemies
        .filter(
          (enemy) =>
            enemy.hp > 0 &&
            enemy.progress >= 0 &&
            enemy.progress < NIGHT_RAMPART_PATH &&
            Math.abs(enemy.progress - center) <= stats.range,
        )
        .sort(
          (left, right) =>
            right.progress - left.progress || left.id - right.id,
        );
      if (inRange.length === 0) continue;
      const target = inRange[0]!;
      const damage = stats.damage[tower.level];
      damageEnemy(target, damage, result);
      if (tower.type === "cannon") {
        for (const other of inRange) {
          if (other.id === target.id || other.hp <= 0) continue;
          if (Math.abs(other.progress - target.progress) <= 1) {
            damageEnemy(other, Math.floor(damage / 2), result);
          }
        }
      }
      if (tower.type === "frost" && target.hp > 0) {
        target.slowed = true;
      }
    }

    for (const enemy of enemies) {
      if (enemy.hp <= 0 || enemy.progress >= NIGHT_RAMPART_PATH) continue;
      const speed = enemy.slowed ? enemy.speed * 0.5 : enemy.speed;
      enemy.progress += speed;
      enemy.slowed = false;
      if (enemy.progress >= NIGHT_RAMPART_PATH) {
        result.leaked += 1;
        result.baseDamage += enemy.boss ? 5 : 1;
      }
    }
    ticks += 1;
  }

  const remaining = enemies.filter(
    (enemy) => enemy.hp > 0 && enemy.progress < NIGHT_RAMPART_PATH,
  );
  const log: string[] = [
    `第 ${wave} 波：击杀 ${result.kills}，漏过 ${result.leaked}`,
  ];
  if (result.baseDamage > 0) {
    log.push(`基地受到 ${result.baseDamage} 点伤害`);
  }
  if (remaining.length > 0) {
    log.push(`仍有 ${remaining.length} 个敌人留在场上`);
  }

  return {
    ...result,
    ticks,
    remaining,
    log,
  };
}

type ParsedAction =
  | { type: "build"; slot: number; tower: NightRampartTowerType }
  | { type: "upgrade"; slot: number }
  | { type: "wait" };

function parseAction(
  action: GameAction,
): { ok: true; value: ParsedAction } | { ok: false; error: { code: string; message: string } } {
  if (action.type === "wait") {
    return { ok: true, value: { type: "wait" } };
  }
  const slot = action.payload.slot;
  if (typeof slot !== "number" || !isValidSlot(slot)) {
    return {
      ok: false,
      error: { code: "INVALID_SLOT", message: "槽位不存在" },
    };
  }
  if (action.type === "build") {
    const tower = action.payload.tower;
    if (
      typeof tower !== "string" ||
      !NIGHT_RAMPART_TOWER_TYPES.includes(tower as NightRampartTowerType)
    ) {
      return {
        ok: false,
        error: { code: "INVALID_TOWER", message: "未知塔类型" },
      };
    }
    return {
      ok: true,
      value: { type: "build", slot, tower: tower as NightRampartTowerType },
    };
  }
  if (action.type === "upgrade") {
    return { ok: true, value: { type: "upgrade", slot } };
  }
  return {
    ok: false,
    error: { code: "INVALID_ACTION_TYPE", message: "未知行动" },
  };
}

export function resolveNightRampartRound(
  state: NightRampartState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<NightRampartState>> {
  void _ctx;
  if (state.phase === "finished") {
    return error("FINISHED", "对局已结束");
  }
  if (actions.length !== state.seatOrder.length) {
    return error("MISSING_ACTIONS", "需要所有玩家提交本波行动");
  }

  const submitted = new Set<number>();
  const parsed: Array<{ seat: number; action: ParsedAction }> = [];
  for (const entry of actions) {
    if (!state.seatOrder.includes(entry.seat)) {
      return error("INVALID_SEAT", "座位不存在");
    }
    if (submitted.has(entry.seat)) {
      return error("DUPLICATE_SEAT", "同一座位提交了多次");
    }
    submitted.add(entry.seat);
    const result = parseAction(entry.action);
    if (!result.ok) return { ok: false, error: result.error };
    parsed.push({ seat: entry.seat, action: result.value });
  }
  for (const seat of state.seatOrder) {
    if (!submitted.has(seat)) {
      return error("MISSING_ACTIONS", "缺少玩家行动");
    }
  }

  const towers = state.towers.map((tower) => ({ ...tower }));
  let gold = state.gold;
  const skipped: NightRampartWaveReport["skipped"] = [];

  parsed.sort((left, right) => left.seat - right.seat);
  for (const entry of parsed) {
    const action = entry.action;
    if (action.type === "wait") continue;
    if (slotOwnerSeat(state.seatOrder, action.slot) !== entry.seat) {
      return error("INVALID_SLOT_OWNER", "不能操作其他玩家的槽位");
    }
    const existing = towers.find((tower) => tower.slot === action.slot);
    if (action.type === "build") {
      if (existing) {
        skipped.push({
          seat: entry.seat,
          slot: action.slot,
          reason: "槽位已有塔",
        });
        continue;
      }
      const stats = NIGHT_RAMPART_TOWERS[action.tower];
      if (gold < stats.cost) {
        skipped.push({
          seat: entry.seat,
          slot: action.slot,
          reason: "金币不足",
        });
        continue;
      }
      gold -= stats.cost;
      towers.push({
        slot: action.slot,
        ownerSeat: entry.seat,
        type: action.tower,
        level: 1,
      });
      continue;
    }
    if (!existing) {
      skipped.push({
        seat: entry.seat,
        slot: action.slot,
        reason: "槽位没有塔",
      });
      continue;
    }
    if (existing.level >= NIGHT_RAMPART_MAX_LEVEL) {
      skipped.push({
        seat: entry.seat,
        slot: action.slot,
        reason: "已是最高等级",
      });
      continue;
    }
    const nextLevel = (existing.level + 1) as 2 | 3;
    const cost = NIGHT_RAMPART_TOWERS[existing.type].upgrade[nextLevel];
    if (gold < cost) {
      skipped.push({
        seat: entry.seat,
        slot: action.slot,
        reason: "金币不足",
      });
      continue;
    }
    gold -= cost;
    existing.level = nextLevel;
  }

  const simulated = simulateWave(towers, state.wave);
  const waveBonus = NIGHT_RAMPART_WAVE_BONUS + state.seatOrder.length;
  gold += simulated.goldEarned + waveBonus;
  const baseHp = Math.max(0, state.baseHp - simulated.baseDamage);
  const report: NightRampartWaveReport = {
    wave: state.wave,
    kills: simulated.kills,
    leaked: simulated.leaked,
    baseDamage: simulated.baseDamage,
    goldEarned: simulated.goldEarned + waveBonus,
    towerDamage: simulated.towerDamage,
    skipped,
    log: simulated.log,
  };

  const nextWave = state.wave + 1;
  const failed = baseHp <= 0;
  const won = !failed && state.wave >= NIGHT_RAMPART_TOTAL_WAVES;
  const finished = failed || won;

  return ok({
    state: {
      ...state,
      wave: finished ? state.wave : nextWave,
      phase: finished ? "finished" : "playing",
      baseHp,
      gold,
      towers,
      lastReport: report,
      winnerSeats: won ? [...state.seatOrder] : [],
      reason: failed
        ? "基地被攻破"
        : won
          ? "守住了全部 8 波"
          : null,
    },
    ...(finished
      ? {
          outcome: {
            winnerSeats: won ? [...state.seatOrder] : [],
            reason: failed ? "基地被攻破" : "守住了全部 8 波",
            summary: {
              wave: state.wave,
              baseHp,
              gold,
              towers: towers.length,
            },
            result: "COMPLETED" as const,
          },
        }
      : {}),
  });
}
