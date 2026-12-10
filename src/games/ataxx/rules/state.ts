import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  ATAXX_CELL_COUNT,
  ATAXX_MAX_PLAYERS,
  ATAXX_MIN_PLAYERS,
  ATAXX_SIZE,
  type AtaxxState,
} from "./types";

const MAX_MOVES = 120;

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  seatOrder: z
    .array(z.number().int().min(0).max(5))
    .min(ATAXX_MIN_PLAYERS)
    .max(ATAXX_MAX_PLAYERS),
  board: z
    .array(
      z.union([
        z.literal(0),
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
      ]),
    )
    .length(ATAXX_CELL_COUNT),
  currentSeat: z.number().int().min(0).max(5),
  phase: z.enum(["playing", "finished"]),
  winnerSeats: z
    .array(z.number().int().min(0).max(5))
    .max(ATAXX_MAX_PLAYERS),
  moves: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(5),
        from: z.number().int().min(0).max(ATAXX_CELL_COUNT - 1),
        to: z.number().int().min(0).max(ATAXX_CELL_COUNT - 1),
        kind: z.enum(["clone", "jump"]),
        flips: z
          .array(z.number().int().min(0).max(ATAXX_CELL_COUNT - 1))
          .max(8),
      }),
    )
    .max(MAX_MOVES),
  skippedSeats: z
    .array(z.number().int().min(0).max(5))
    .max(ATAXX_MAX_PLAYERS),
});

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function startingCorners(playerCount: number): number[] {
  const corners = [
    0,
    ATAXX_SIZE - 1,
    (ATAXX_SIZE - 1) * ATAXX_SIZE,
    ATAXX_CELL_COUNT - 1,
  ];
  if (playerCount === 2) return [corners[0]!, corners[3]!];
  if (playerCount === 3) return [corners[0]!, corners[1]!, corners[2]!];
  return corners;
}

export function createAtaxxState(
  players: readonly PlayerRef[],
  seed: string,
): AtaxxState {
  if (
    players.length < ATAXX_MIN_PLAYERS ||
    players.length > ATAXX_MAX_PLAYERS
  ) {
    throw new Error(
      `ataxx requires ${ATAXX_MIN_PLAYERS}-${ATAXX_MAX_PLAYERS} players`,
    );
  }

  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);

  if (new Set(seatOrder).size !== players.length) {
    throw new Error("ataxx seats must be unique");
  }

  const board = Array<0 | 1 | 2 | 3 | 4>(ATAXX_CELL_COUNT).fill(0);
  const corners = startingCorners(players.length);
  corners.forEach((corner, index) => {
    board[corner] = (index + 1) as 1 | 2 | 3 | 4;
  });

  const currentSeat =
    seatOrder[fnv1a(seed) % seatOrder.length]!;

  return {
    version: 1,
    seed,
    seatOrder,
    board,
    currentSeat,
    phase: "playing",
    winnerSeats: [],
    moves: [],
    skippedSeats: [],
  };
}

export function parseAtaxxState(input: unknown): AtaxxState {
  return stateSchema.parse(input);
}

export function runtimeAtaxxStatus(state: AtaxxState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}

export { MAX_MOVES as ATAXX_MAX_MOVES };
