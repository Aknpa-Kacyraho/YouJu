import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  ARTILLERY_DIGGER_AMMO,
  ARTILLERY_HEAVY_AMMO,
  ARTILLERY_MAX_FORTIFY,
  ARTILLERY_MAX_HP,
  ARTILLERY_MAX_PLAYERS,
  ARTILLERY_MAX_SHOTS_PER_PLAYER,
  ARTILLERY_MAX_X,
  ARTILLERY_MAX_Y,
  ARTILLERY_MIN_PLAYERS,
  ARTILLERY_TERRAIN_POINTS,
  type ArtilleryState,
  type ArtilleryTank,
} from "./types";

const pointSchema = z.object({
  x: z.number(),
  y: z.number(),
});

const stateSchema = z.object({
  version: z.literal(3),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .min(ARTILLERY_MIN_PLAYERS)
    .max(ARTILLERY_MAX_PLAYERS),
  terrain: z
    .array(z.number().int().min(0).max(ARTILLERY_MAX_Y))
    .length(ARTILLERY_TERRAIN_POINTS),
  tanks: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(5),
        x: z.number().int().min(0).max(ARTILLERY_MAX_X),
        y: z.number().int().min(0).max(ARTILLERY_MAX_Y),
        hp: z.number().int().min(0).max(ARTILLERY_MAX_HP),
        fortify: z.number().int().min(0).max(ARTILLERY_MAX_FORTIFY),
        ammo: z.object({
          heavy: z.number().int().min(0).max(ARTILLERY_HEAVY_AMMO),
          digger: z.number().int().min(0).max(ARTILLERY_DIGGER_AMMO),
        }),
        canBuild: z.boolean(),
      }),
    )
    .min(ARTILLERY_MIN_PLAYERS)
    .max(ARTILLERY_MAX_PLAYERS),
  currentSeat: z.number().int().min(0).max(5),
  phase: z.enum(["playing", "finished"]),
  winnerSeats: z
    .array(z.number().int().min(0).max(5))
    .max(ARTILLERY_MAX_PLAYERS),
  shotCount: z
    .number()
    .int()
    .min(0)
    .max(ARTILLERY_MAX_PLAYERS * ARTILLERY_MAX_SHOTS_PER_PLAYER),
  lastShot: z
    .object({
      seat: z.number().int().min(0).max(5),
      angle: z.number().int().min(0).max(180),
      power: z.number().int().min(10).max(100),
      ammo: z.enum(["standard", "heavy", "digger"]),
      path: z.array(pointSchema).max(240),
      explosion: pointSchema,
      damages: z
        .array(
          z.object({
            seat: z.number().int().min(0).max(5),
            amount: z.number().int().min(0),
            fortify: z.number().int().min(0),
          }),
        )
        .max(ARTILLERY_MAX_PLAYERS),
    })
    .nullable(),
});

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function terrainForSeed(seed: string): number[] {
  const offset = fnv1a(seed) % 101;
  return Array.from({ length: ARTILLERY_TERRAIN_POINTS }, (_, x) => {
    const height =
      62 +
      9 * Math.sin((x + offset) * 0.11) +
      5 * Math.sin((x + offset) * 0.29);
    return Math.max(50, Math.min(80, Math.round(height)));
  });
}

function tankXs(playerCount: number): number[] {
  if (playerCount === 2) return [30, 120];
  if (playerCount === 3) return [22, 75, 128];
  return [18, 55, 95, 132];
}

export function maxArtilleryShots(state: ArtilleryState): number {
  return (
    state.seatOrder.length * ARTILLERY_MAX_SHOTS_PER_PLAYER
  );
}

export function createArtilleryState(
  players: readonly PlayerRef[],
  seed: string,
): ArtilleryState {
  if (
    players.length < ARTILLERY_MIN_PLAYERS ||
    players.length > ARTILLERY_MAX_PLAYERS
  ) {
    throw new Error(
      `artillery requires ${ARTILLERY_MIN_PLAYERS}-${ARTILLERY_MAX_PLAYERS} players`,
    );
  }

  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);
  if (new Set(seatOrder).size !== players.length) {
    throw new Error("artillery seats must be unique");
  }

  const terrain = terrainForSeed(seed);
  const tanks: ArtilleryTank[] = tankXs(players.length).map(
    (x, index) => ({
      seat: seatOrder[index]!,
      x,
      y: terrain[x]!,
      hp: ARTILLERY_MAX_HP,
      fortify: ARTILLERY_MAX_FORTIFY,
      ammo: {
        heavy: ARTILLERY_HEAVY_AMMO,
        digger: ARTILLERY_DIGGER_AMMO,
      },
      canBuild: true,
    }),
  );

  return {
    version: 3,
    seed,
    seatOrder,
    terrain,
    tanks,
    currentSeat:
      seatOrder[fnv1a(seed) % seatOrder.length]!,
    phase: "playing",
    winnerSeats: [],
    shotCount: 0,
    lastShot: null,
  };
}

export function parseArtilleryState(input: unknown): ArtilleryState {
  return stateSchema.parse(input);
}

/**
 * v1 → v2：补工事、特殊弹药和 build 行动。旧局不白送工事/弹药。
 * v2 → v3：地图 100×60 → 150×90，地形、坦克、弹道坐标按 1.5 倍缩放。
 */
function upgradeArtilleryV1ToV2(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const tanks = Array.isArray(raw.tanks)
    ? raw.tanks.map((entry) => {
        const tank = entry as Record<string, unknown>;
        return {
          ...tank,
          fortify: 0,
          ammo: { heavy: 0, digger: 0 },
          canBuild: true,
        };
      })
    : [];

  const lastShot =
    raw.lastShot && typeof raw.lastShot === "object"
      ? {
          ...(raw.lastShot as Record<string, unknown>),
          ammo: "standard",
          damages: Array.isArray(
            (raw.lastShot as Record<string, unknown>).damages,
          )
            ? (
                (raw.lastShot as Record<string, unknown>).damages as unknown[]
              ).map((entry) => ({
                ...(entry as Record<string, unknown>),
                fortify: 0,
              }))
            : [],
        }
      : null;

  return { ...raw, version: 2, tanks, lastShot };
}

function upgradeArtilleryV2ToV3(
  raw: Record<string, unknown>,
): ArtilleryState {
  const scale = (value: unknown): number =>
    Math.round((typeof value === "number" ? value : 0) * 1.5);

  const terrain = Array.isArray(raw.terrain)
    ? raw.terrain.map((height) => scale(height))
    : [];
  const tanks = Array.isArray(raw.tanks)
    ? raw.tanks.map((entry) => {
        const tank = entry as Record<string, unknown>;
        return { ...tank, x: scale(tank.x), y: scale(tank.y) };
      })
    : [];
  const lastShot =
    raw.lastShot && typeof raw.lastShot === "object"
      ? {
          ...(raw.lastShot as Record<string, unknown>),
          path: Array.isArray(
            (raw.lastShot as Record<string, unknown>).path,
          )
            ? (
                (raw.lastShot as Record<string, unknown>).path as unknown[]
              ).map((entry) => {
                const point = entry as Record<string, unknown>;
                return { x: scale(point.x), y: scale(point.y) };
              })
            : [],
          explosion: (() => {
            const point = (raw.lastShot as Record<string, unknown>)
              .explosion as Record<string, unknown> | undefined;
            return { x: scale(point?.x), y: scale(point?.y) };
          })(),
        }
      : null;

  return parseArtilleryState({
    ...raw,
    version: 3,
    terrain,
    tanks,
    lastShot,
  });
}

export function migrateArtilleryState(input: unknown): ArtilleryState {
  const raw = input as Record<string, unknown>;
  if (raw.version === 1) {
    return upgradeArtilleryV2ToV3(upgradeArtilleryV1ToV2(raw));
  }
  if (raw.version === 2) {
    return upgradeArtilleryV2ToV3(raw);
  }
  throw new Error(
    `unsupported artillery state version ${String(raw.version)}`,
  );
}

export function runtimeArtilleryStatus(state: ArtilleryState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
