export const ARTILLERY_ID = "artillery";
export const ARTILLERY_MIN_PLAYERS = 2;
export const ARTILLERY_MAX_PLAYERS = 4;
export const ARTILLERY_MAX_HP = 100;
export const ARTILLERY_BLAST_RADIUS = 9;
export const ARTILLERY_MAX_DAMAGE = 40;
export const ARTILLERY_MAX_SHOTS_PER_PLAYER = 6;
export const ARTILLERY_MAX_SHOT_COUNT =
  ARTILLERY_MAX_PLAYERS * ARTILLERY_MAX_SHOTS_PER_PLAYER;
export const ARTILLERY_TERRAIN_POINTS = 101;

export type ArtilleryPhase = "playing" | "finished";

export interface ArtilleryTank {
  seat: number;
  x: number;
  y: number;
  hp: number;
}

export interface ArtilleryPoint {
  x: number;
  y: number;
}

export interface ArtilleryDamage {
  seat: number;
  amount: number;
}

export interface ArtilleryShot {
  seat: number;
  angle: number;
  power: number;
  path: ArtilleryPoint[];
  explosion: ArtilleryPoint;
  damages: ArtilleryDamage[];
}

export interface ArtilleryState {
  version: 1;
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
  version: 1;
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
