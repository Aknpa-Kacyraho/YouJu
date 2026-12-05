import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  EXITS,
  MAX_FAKES,
  MAX_SEARCHES,
  START_CAT,
  START_MOUSE,
  TOTAL_ROUNDS,
  type CatMouseState,
} from "./types";

const cellSchema = z.string().regex(/^[A-E][1-5]$/);
const directionSchema = z.enum(["up", "down", "left", "right", "stay"]);
const seatSchema = z.number().int().min(0).max(1);

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  phase: z.enum(["playing", "finished"]),
  round: z.number().int().min(1).max(TOTAL_ROUNDS),
  seatOrder: z.array(seatSchema).length(2),
  mouseSeat: seatSchema,
  catSeat: seatSchema,
  exits: z.array(cellSchema).length(3),
  mouseExit: cellSchema,
  mouse: z.object({
    cell: cellSchema,
    fakes: z.number().int().min(0).max(MAX_FAKES),
  }),
  cat: z.object({
    cell: cellSchema,
    searches: z.number().int().min(0).max(MAX_SEARCHES),
    searchHistory: z
      .array(
        z.object({
          round: z.number().int().min(1),
          target: cellSchema,
          result: z.enum(["hot", "cold"]),
        }),
      )
      .max(MAX_SEARCHES),
  }),
  lastTrace: directionSchema.nullable(),
  lastTraceFake: z.boolean(),
  mouseTrack: z.array(cellSchema).max(64),
  fakeRounds: z.array(z.number().int().min(1)).max(8),
  log: z.array(z.string()).max(120),
  outcome: z
    .object({
      winnerSeats: z.array(z.number().int()),
      reason: z.string().min(1),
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

export function createCatMouseState(
  players: readonly PlayerRef[],
  seed: string,
): CatMouseState {
  if (players.length !== 2) {
    throw new Error("cat-mouse requires exactly two players");
  }
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  if (seats[0] !== 0 || seats[1] !== 1) {
    throw new Error("cat-mouse seats must be 0 and 1");
  }

  const exitIndex = fnv1a(seed) % EXITS.length;
  return {
    version: 1,
    seed,
    phase: "playing",
    round: 1,
    seatOrder: [0, 1],
    mouseSeat: 0,
    catSeat: 1,
    exits: [...EXITS],
    mouseExit: EXITS[exitIndex]!,
    mouse: { cell: START_MOUSE, fakes: MAX_FAKES },
    cat: { cell: START_CAT, searches: MAX_SEARCHES, searchHistory: [] },
    lastTrace: null,
    lastTraceFake: false,
    mouseTrack: [START_MOUSE],
    fakeRounds: [],
    log: ["对局开始：逃跑者已看到秘密出口"],
    outcome: null,
  };
}

export function parseCatMouseState(input: unknown): CatMouseState {
  return stateSchema.parse(input);
}

export function runtimeCatMouseStatus(state: CatMouseState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
