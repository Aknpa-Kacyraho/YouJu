export const NIGHT_RAMPART_ID = "night-rampart";
export const NIGHT_RAMPART_MIN_PLAYERS = 2;
export const NIGHT_RAMPART_MAX_PLAYERS = 4;
export const NIGHT_RAMPART_TOTAL_WAVES = 8;
export const NIGHT_RAMPART_SLOTS_PER_PLAYER = 3;
export const NIGHT_RAMPART_SLOTS = 12;
export const NIGHT_RAMPART_PATH = 20;
export const NIGHT_RAMPART_BASE_HP = 20;
export const NIGHT_RAMPART_START_GOLD = 50;
export const NIGHT_RAMPART_GOLD_PER_PLAYER = 0;
export const NIGHT_RAMPART_MAX_LEVEL = 3;
export const NIGHT_RAMPART_WAVE_BONUS = 6;

export const NIGHT_RAMPART_TOWER_TYPES = ["arrow", "cannon", "frost"] as const;
export type NightRampartTowerType =
  (typeof NIGHT_RAMPART_TOWER_TYPES)[number];

export interface NightRampartTowerStats {
  cost: number;
  range: number;
  damage: Record<1 | 2 | 3, number>;
  upgrade: Record<2 | 3, number>;
}

export const NIGHT_RAMPART_TOWERS: Record<
  NightRampartTowerType,
  NightRampartTowerStats
> = {
  arrow: {
    cost: 20,
    range: 3,
    damage: { 1: 8, 2: 14, 3: 22 },
    upgrade: { 2: 15, 3: 25 },
  },
  cannon: {
    cost: 30,
    range: 2,
    damage: { 1: 6, 2: 11, 3: 18 },
    upgrade: { 2: 20, 3: 32 },
  },
  frost: {
    cost: 25,
    range: 3,
    damage: { 1: 3, 2: 5, 3: 8 },
    upgrade: { 2: 18, 3: 28 },
  },
};

export interface NightRampartTower {
  slot: number;
  ownerSeat: number;
  type: NightRampartTowerType;
  level: 1 | 2 | 3;
}

export interface NightRampartEnemy {
  id: number;
  hp: number;
  maxHp: number;
  progress: number;
  speed: number;
  boss: boolean;
  reward: number;
}

export interface NightRampartWaveReport {
  wave: number;
  kills: number;
  leaked: number;
  baseDamage: number;
  goldEarned: number;
  towerDamage: number;
  skipped: Array<{ seat: number; slot: number; reason: string }>;
  log: string[];
}

export interface NightRampartState {
  version: 1;
  seed: string;
  seatOrder: number[];
  wave: number;
  phase: "playing" | "finished";
  baseHp: number;
  gold: number;
  towers: NightRampartTower[];
  lastReport: NightRampartWaveReport | null;
  winnerSeats: number[];
  reason: string | null;
}

export interface NightRampartView {
  version: 1;
  seatOrder: number[];
  wave: number;
  totalWaves: number;
  phase: "playing" | "finished";
  baseHp: number;
  gold: number;
  towers: NightRampartTower[];
  slots: Array<{ slot: number; ownerSeat: number; pathIndex: number }>;
  lastReport: NightRampartWaveReport | null;
  winnerSeats: number[];
  reason: string | null;
  selfSeat: number;
}
