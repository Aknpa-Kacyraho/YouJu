import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  NIGHT_RAMPART_BASE_HP,
  NIGHT_RAMPART_GOLD_PER_PLAYER,
  NIGHT_RAMPART_MAX_LEVEL,
  NIGHT_RAMPART_MAX_PLAYERS,
  NIGHT_RAMPART_MIN_PLAYERS,
  NIGHT_RAMPART_PATH,
  NIGHT_RAMPART_SLOTS,
  NIGHT_RAMPART_START_GOLD,
  NIGHT_RAMPART_TOWER_TYPES,
  type NightRampartState,
  type NightRampartTower,
} from "./types";

const towerTypeSchema = z.enum(NIGHT_RAMPART_TOWER_TYPES);

const reportSchema = z.object({
  wave: z.number().int().min(1).max(8),
  kills: z.number().int().min(0),
  leaked: z.number().int().min(0),
  baseDamage: z.number().int().min(0),
  goldEarned: z.number().int().min(0),
  towerDamage: z.number().int().min(0),
  skipped: z.array(
    z.object({
      seat: z.number().int().min(0).max(5),
      slot: z.number().int().min(0).max(NIGHT_RAMPART_SLOTS - 1),
      reason: z.string(),
    }),
  ),
  log: z.array(z.string()).max(40),
});

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .min(NIGHT_RAMPART_MIN_PLAYERS)
    .max(NIGHT_RAMPART_MAX_PLAYERS),
  wave: z.number().int().min(1).max(8),
  phase: z.enum(["playing", "finished"]),
  baseHp: z.number().int().min(0).max(NIGHT_RAMPART_BASE_HP),
  gold: z.number().int().min(0).max(9999),
  towers: z
    .array(
      z.object({
        slot: z.number().int().min(0).max(NIGHT_RAMPART_SLOTS - 1),
        ownerSeat: z.number().int().min(0).max(5),
        type: towerTypeSchema,
        level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      }),
    )
    .max(NIGHT_RAMPART_SLOTS),
  lastReport: reportSchema.nullable(),
  winnerSeats: z.array(z.number().int().min(0).max(5)).max(4),
  reason: z.string().nullable(),
});

export function slotOwnerSeat(
  seatOrder: readonly number[],
  slot: number,
): number {
  return seatOrder[slot % seatOrder.length]!;
}

/** 每个槽位覆盖的路径段中心。 */
export function slotPathIndex(slot: number): number {
  return 2 + slot;
}

export function createNightRampartState(
  players: readonly PlayerRef[],
  seed: string,
): NightRampartState {
  if (
    players.length < NIGHT_RAMPART_MIN_PLAYERS ||
    players.length > NIGHT_RAMPART_MAX_PLAYERS
  ) {
    throw new Error(
      `night-rampart requires ${NIGHT_RAMPART_MIN_PLAYERS}-${NIGHT_RAMPART_MAX_PLAYERS} players`,
    );
  }
  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);
  if (new Set(seatOrder).size !== players.length) {
    throw new Error("night-rampart seats must be unique");
  }

  return {
    version: 1,
    seed,
    seatOrder,
    wave: 1,
    phase: "playing",
    baseHp: NIGHT_RAMPART_BASE_HP,
    gold:
      NIGHT_RAMPART_START_GOLD +
      seatOrder.length * NIGHT_RAMPART_GOLD_PER_PLAYER,
    towers: [],
    lastReport: null,
    winnerSeats: [],
    reason: null,
  };
}

export function parseNightRampartState(input: unknown): NightRampartState {
  return stateSchema.parse(input);
}

export function runtimeNightRampartStatus(state: NightRampartState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}

export function towerAt(
  state: NightRampartState,
  slot: number,
): NightRampartTower | null {
  return state.towers.find((tower) => tower.slot === slot) ?? null;
}

export function pathProgressOf(tower: NightRampartTower): number {
  return slotPathIndex(tower.slot);
}

export function isValidSlot(slot: number): boolean {
  return Number.isInteger(slot) && slot >= 0 && slot < NIGHT_RAMPART_SLOTS;
}

export function pathLength(): number {
  return NIGHT_RAMPART_PATH;
}
