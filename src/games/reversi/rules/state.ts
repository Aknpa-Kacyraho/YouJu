import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  REVERSI_CELL_COUNT,
  REVERSI_MAX_PLAYERS,
  REVERSI_MIN_PLAYERS,
  REVERSI_SIZE,
  type ReversiState,
} from "./types";

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .length(REVERSI_MIN_PLAYERS),
  blackSeat: z.number().int().min(0).max(5),
  board: z
    .array(z.union([z.literal(0), z.literal(1), z.literal(2)]))
    .length(REVERSI_CELL_COUNT),
  currentSeat: z.number().int().min(0).max(5),
  phase: z.enum(["playing", "finished"]),
  winnerSeat: z.number().int().min(0).max(5).nullable(),
  moves: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(5),
        index: z.number().int().min(0).max(REVERSI_CELL_COUNT - 1),
        flips: z
          .array(
            z.number().int().min(0).max(REVERSI_CELL_COUNT - 1),
          )
          .max(REVERSI_CELL_COUNT),
      }),
    )
    .max(REVERSI_CELL_COUNT - 4),
  lastPassSeat: z.number().int().min(0).max(5).nullable(),
});

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createReversiState(
  players: readonly PlayerRef[],
  seed: string,
): ReversiState {
  if (players.length !== REVERSI_MIN_PLAYERS) {
    throw new Error(
      `reversi requires exactly ${REVERSI_MAX_PLAYERS} players`,
    );
  }

  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);

  if (new Set(seatOrder).size !== REVERSI_MIN_PLAYERS) {
    throw new Error("reversi seats must be unique");
  }

  const blackSeat =
    seatOrder[fnv1a(seed) % REVERSI_MIN_PLAYERS]!;
  const board = Array<0 | 1 | 2>(REVERSI_CELL_COUNT).fill(0);

  // 标准初始四子：黑方在 (3,4)/(4,3)，白方在 (3,3)/(4,4)。
  board[3 * REVERSI_SIZE + 4] = 1;
  board[4 * REVERSI_SIZE + 3] = 1;
  board[3 * REVERSI_SIZE + 3] = 2;
  board[4 * REVERSI_SIZE + 4] = 2;

  return {
    version: 1,
    seed,
    seatOrder,
    blackSeat,
    board,
    currentSeat: blackSeat,
    phase: "playing",
    winnerSeat: null,
    moves: [],
    lastPassSeat: null,
  };
}

export function parseReversiState(input: unknown): ReversiState {
  return stateSchema.parse(input);
}

export function runtimeReversiStatus(state: ReversiState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
