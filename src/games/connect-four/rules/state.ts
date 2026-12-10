import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  CONNECT_FOUR_CELL_COUNT,
  CONNECT_FOUR_COLUMNS,
  CONNECT_FOUR_MAX_PLAYERS,
  CONNECT_FOUR_MIN_PLAYERS,
  CONNECT_FOUR_ROWS,
  type ConnectFourState,
} from "./types";

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .length(CONNECT_FOUR_MIN_PLAYERS),
  board: z
    .array(z.union([z.literal(0), z.literal(1), z.literal(2)]))
    .length(CONNECT_FOUR_CELL_COUNT),
  currentSeat: z.number().int().min(0).max(5),
  phase: z.enum(["playing", "finished"]),
  winnerSeat: z.number().int().min(0).max(5).nullable(),
  winningCells: z
    .array(z.number().int().min(0).max(CONNECT_FOUR_CELL_COUNT - 1))
    .max(CONNECT_FOUR_COLUMNS),
  moves: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(5),
        column: z.number().int().min(0).max(CONNECT_FOUR_COLUMNS - 1),
        row: z.number().int().min(0).max(CONNECT_FOUR_ROWS - 1),
      }),
    )
    .max(CONNECT_FOUR_CELL_COUNT),
});

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createConnectFourState(
  players: readonly PlayerRef[],
  seed: string,
): ConnectFourState {
  if (players.length !== CONNECT_FOUR_MIN_PLAYERS) {
    throw new Error(
      `connect-four requires exactly ${CONNECT_FOUR_MAX_PLAYERS} players`,
    );
  }

  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);

  if (new Set(seatOrder).size !== CONNECT_FOUR_MIN_PLAYERS) {
    throw new Error("connect-four seats must be unique");
  }

  const firstIndex = fnv1a(seed) % CONNECT_FOUR_MIN_PLAYERS;
  const currentSeat = seatOrder[firstIndex]!;

  return {
    version: 1,
    seed,
    seatOrder,
    board: Array<0>(CONNECT_FOUR_CELL_COUNT).fill(0),
    currentSeat,
    phase: "playing",
    winnerSeat: null,
    winningCells: [],
    moves: [],
  };
}

export function parseConnectFourState(input: unknown): ConnectFourState {
  return stateSchema.parse(input);
}

export function runtimeConnectFourStatus(state: ConnectFourState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
