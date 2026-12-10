export const ARTILLERY_ID = "artillery";
export const ARTILLERY_MIN_PLAYERS = 2;
export const ARTILLERY_MAX_PLAYERS = 4;
export const ARTILLERY_MAX_HP = 100;
export const ARTILLERY_BLAST_RADIUS = 9;
export const ARTILLERY_MAX_DAMAGE = 40;
export const ARTILLERY_MAX_SHOTS_PER_PLAYER = 6;
export const ARTILLERY_MAX_SHOT_COUNT =
  ARTILLERY_MAX_PLAYERS * ARTILLERY_MAX_SHOTS_PER_PLAYER;
export const ARTILLERY_TERRAIN_POINTS = 151;
export const ARTILLERY_MAX_X = 150;
export const ARTILLERY_MAX_Y = 90;
export const ARTILLERY_MAX_FORTIFY = 30;
export const ARTILLERY_HEAVY_AMMO = 1;
export const ARTILLERY_DIGGER_AMMO = 1;

export type ArtilleryPhase = "playing" | "finished";
export type ArtilleryAmmoType = "standard" | "heavy" | "digger";

export interface ArtilleryTank {
  seat: number;
  x: number;
  y: number;
  hp: number;
  /** 工事耐久：先于 HP 承受爆炸伤害。 */
  fortify: number;
  /** 特殊弹药库存；标准弹不单独计数，受总射击数限制。 */
  ammo: {
    heavy: number;
    digger: number;
  };
  /** 每局一次修筑工事的机会。 */
  canBuild: boolean;
}

export interface ArtilleryPoint {
  x: number;
  y: number;
}

export interface ArtilleryDamage {
  seat: number;
  /** 实际扣除的 HP。 */
  amount: number;
  /** 被工事吸收的伤害。 */
  fortify: number;
}

export interface ArtilleryShot {
  seat: number;
  angle: number;
  power: number;
  ammo: ArtilleryAmmoType;
  path: ArtilleryPoint[];
  explosion: ArtilleryPoint;
  damages: ArtilleryDamage[];
}

export interface ArtilleryState {
  version: 3;
  seed: string;
  seatOrder: number[];
  terrain: number[];
  tanks: ArtilleryTank[];
  currentSeat: number;
  phase: ArtilleryPhase;
  winnerSeats: number[];
  shotCount: number;
  lastShot: ArtilleryShot | null;
}

export interface ArtilleryView {
  version: 3;
  seatOrder: number[];
  terrain: number[];
  tanks: ArtilleryTank[];
  currentSeat: number;
  phase: ArtilleryPhase;
  winnerSeats: number[];
  shotCount: number;
  maxShots: number;
  lastShot: ArtilleryShot | null;
  selfSeat: number;
}
