export const ATAXX_ID = "ataxx";
export const ATAXX_SIZE = 7;
export const ATAXX_CELL_COUNT = ATAXX_SIZE * ATAXX_SIZE;
export const ATAXX_MIN_PLAYERS = 2;
export const ATAXX_MAX_PLAYERS = 4;

export type AtaxxPhase = "playing" | "finished";
export type AtaxxColor = 1 | 2 | 3 | 4;
export type AtaxxCell = 0 | AtaxxColor;
export type AtaxxMoveKind = "clone" | "jump";

export interface AtaxxMove {
  seat: number;
  from: number;
  to: number;
  kind: AtaxxMoveKind;
  flips: number[];
}

export interface AtaxxLegalMove {
  from: number;
  to: number;
  kind: AtaxxMoveKind;
}

export interface AtaxxScore {
  seat: number;
  color: AtaxxColor;
  count: number;
}

export interface AtaxxState {
  version: 1;
  seed: string;
  seatOrder: number[];
  board: AtaxxCell[];
  currentSeat: number;
  phase: AtaxxPhase;
  winnerSeats: number[];
  moves: AtaxxMove[];
  skippedSeats: number[];
}

export interface AtaxxView {
  version: 1;
  seatOrder: number[];
  board: AtaxxCell[];
  currentSeat: number;
  phase: AtaxxPhase;
  winnerSeats: number[];
  scores: AtaxxScore[];
  legalMoves: AtaxxLegalMove[];
  lastMove: AtaxxMove | null;
  moveCount: number;
  skippedSeats: number[];
  selfSeat: number;
}
