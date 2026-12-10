import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  ARTILLERY_MAX_HP,
  ARTILLERY_MAX_PLAYERS,
  ARTILLERY_MAX_SHOTS_PER_PLAYER,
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
  version: z.literal(1),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .min(ARTILLERY_MIN_PLAYERS)
    .max(ARTILLERY_MAX_PLAYERS),
  terrain: z
    .array(z.number().int().min(0).max(60))
    .length(ARTILLERY_TERRAIN_POINTS),
  tanks: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(5),
        x: z.number().int().min(0).max(100),
        y: z.number().int().min(0).max(60),
        hp: z.number().int().min(0).max(ARTILLERY_MAX_HP),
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
      path: z.array(pointSchema).max(240),
      explosion: pointSchema,
      damages: z
        .array(
          z.object({
            seat: z.number().int().min(0).max(5),
            amount: z.number().int().min(0),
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
      40 +
      7 * Math.sin((x + offset) * 0.11) +
      4 * Math.sin((x + offset) * 0.29);
    return Math.max(30, Math.min(50, Math.round(height)));
  });
}

function tankXs(playerCount: number): number[] {
  if (playerCount === 2) return [16, 84];
  if (playerCount === 3) return [12, 50, 88];
  return [10, 36, 64, 90];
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
    }),
  );

  return {
    version: 1,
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

export function runtimeArtilleryStatus(state: ArtilleryState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
