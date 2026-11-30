import { z } from "zod";
import type {
  GameRuntimeStatus,
  PlayerRef,
} from "../../contract";
import { actCoopStation } from "./actions";
import { generatePuzzle } from "./generator";
import {
  CLUE_KINDS,
  COOP_PLAYER_COUNT,
  COOP_TOTAL_ROUNDS,
  MODULE_IDS,
  type ClueArgs,
  type CoopStationState,
} from "./types";

const cellSchema = z.object({
  row: z.number().int().min(0).max(5),
  col: z.number().int().min(0).max(5),
});

const zoneSchema = z.object({
  id: z.number().int().min(0).max(2),
  name: z.string().min(1).max(4),
  cells: z.array(cellSchema).length(4),
  requirement: z.number().int().min(0).max(3),
  mark: z.number().int().min(0).max(3).nullable(),
});

const obstacleSchema = z.object({
  row: z.number().int().min(0).max(5),
  col: z.number().int().min(0).max(5),
  kind: z.enum(["rubble", "leak"]),
});

const moduleSchema = z
  .object({
    id: z.enum(MODULE_IDS),
    orientation: z.number().int().min(0).max(3),
    zone: z.number().int().min(0).max(2).nullable(),
    cell: z.number().int().min(0).max(3).nullable(),
  })
  .refine((module) => (module.zone === null) === (module.cell === null), {
    message: "module zone and cell must both be null or both be set",
  });

const clueArgsSchema = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);

const clueSchema = z.object({
  id: z.string().min(1).max(32),
  ownerSeat: z.number().int().nonnegative(),
  kind: z.enum(CLUE_KINDS),
  args: clueArgsSchema,
  text: z.string().min(1).max(160),
  shared: z.boolean(),
});

const solutionSchema = z.object({
  zoneModule: z.array(z.enum(MODULE_IDS)).length(3),
  zoneCell: z.array(z.number().int().min(0).max(3)).length(3),
});

const statsSchema = z.object({
  seat: z.number().int().nonnegative(),
  actions: z.number().int().nonnegative(),
  reveals: z.number().int().nonnegative(),
});

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1).max(128),
  seatOrder: z.array(z.number().int().nonnegative()).length(COOP_PLAYER_COUNT),
  totalRounds: z.literal(COOP_TOTAL_ROUNDS),
  round: z.number().int().min(1).max(COOP_TOTAL_ROUNDS),
  turnIndex: z.number().int().min(0).max(COOP_PLAYER_COUNT - 1),
  phase: z.enum(["playing", "finished"]),
  board: z.object({
    zones: z.array(zoneSchema).length(3),
    obstacles: z.array(obstacleSchema).max(12),
    leaks: z.array(cellSchema).max(20),
  }),
  modules: z.array(moduleSchema).length(3),
  authorities: z
    .array(
      z.object({
        seat: z.number().int().nonnegative(),
        modules: z.array(z.enum(MODULE_IDS)).min(1).max(3),
      }),
    )
    .length(2),
  clues: z.array(clueSchema).min(1).max(12),
  solution: solutionSchema,
  pressure: z.number().int().min(0).max(3),
  faults: z.number().int().nonnegative().max(12),
  revealedThisRound: z.array(z.number().int().nonnegative()).max(2),
  log: z.array(z.string().max(240)).max(120),
  stats: z.array(statsSchema).length(2),
  completion: z.number().int().min(0).max(3).nullable(),
  failureReason: z.string().max(120).nullable(),
});

export function createCoopStationState(
  players: readonly PlayerRef[],
  seed: string,
): CoopStationState {
  if (players.length !== COOP_PLAYER_COUNT) {
    throw new Error("coop-station requires exactly two players");
  }
  const seatOrder = players
    .map((player) => player.seat)
    .sort((left, right) => left - right);
  if (
    new Set(seatOrder).size !== seatOrder.length ||
    seatOrder.some((seat) => !Number.isInteger(seat) || seat < 0)
  ) {
    throw new Error("coop-station seats must be unique non-negative integers");
  }

  const puzzle = generatePuzzle(seed, seatOrder);
  return {
    version: 1,
    seed,
    seatOrder,
    totalRounds: COOP_TOTAL_ROUNDS,
    round: 1,
    turnIndex: 0,
    phase: "playing",
    board: {
      zones: puzzle.zones,
      obstacles: puzzle.obstacles,
      leaks: [],
    },
    modules: puzzle.modules,
    authorities: puzzle.authorities,
    clues: puzzle.clues,
    solution: puzzle.solution,
    pressure: 0,
    faults: 0,
    revealedThisRound: [],
    log: ["对局开始：8 回合内修复 3 个目标区。"],
    stats: seatOrder.map((seat) => ({ seat, actions: 0, reveals: 0 })),
    completion: null,
    failureReason: null,
  };
}

export function parseCoopStationState(input: unknown): CoopStationState {
  return stateSchema.parse(input) as CoopStationState;
}

export function runtimeCoopStation(
  state: CoopStationState,
): GameRuntimeStatus {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}

export { actCoopStation };
export type { ClueArgs, CoopStationState };
