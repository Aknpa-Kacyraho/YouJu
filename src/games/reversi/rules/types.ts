export const REVERSI_ID = "reversi";
export const REVERSI_SIZE = 8;
export const REVERSI_CELL_COUNT = REVERSI_SIZE * REVERSI_SIZE;
export const REVERSI_MIN_PLAYERS = 2;
export const REVERSI_MAX_PLAYERS = 2;

export type ReversiPhase = "playing" | "finished";
export type ReversiColor = 1 | 2;
export type ReversiCell = 0 | ReversiColor;

export interface ReversiMove {
  seat: number;
  index: number;
  flips: number[];
}

export interface ReversiState {
  version: 1;
  seed: string;
  seatOrder: number[];
  blackSeat: number;
  board: ReversiCell[];
  currentSeat: number;
  phase: ReversiPhase;
  winnerSeat: number | null;
  moves: ReversiMove[];
  lastPassSeat: number | null;
}

export interface ReversiView {
  version: 1;
  seatOrder: number[];
  blackSeat: number;
  board: ReversiCell[];
  currentSeat: number;
  phase: ReversiPhase;
  winnerSeat: number | null;
  scores: {
    black: number;
    white: number;
  };
  legalMoves: number[];
  lastMove: ReversiMove | null;
  moveCount: number;
  lastPassSeat: number | null;
  selfSeat: number;
}
