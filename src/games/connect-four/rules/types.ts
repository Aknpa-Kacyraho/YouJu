export const CONNECT_FOUR_ID = "connect-four";
export const CONNECT_FOUR_COLUMNS = 7;
export const CONNECT_FOUR_ROWS = 6;
export const CONNECT_FOUR_WIN_LENGTH = 4;
export const CONNECT_FOUR_CELL_COUNT =
  CONNECT_FOUR_COLUMNS * CONNECT_FOUR_ROWS;
export const CONNECT_FOUR_MIN_PLAYERS = 2;
export const CONNECT_FOUR_MAX_PLAYERS = 2;

export type ConnectFourPhase = "playing" | "finished";
export type ConnectFourCell = 0 | 1 | 2;

export interface ConnectFourMove {
  seat: number;
  column: number;
  row: number;
}

export interface ConnectFourState {
  version: 1;
  seed: string;
  seatOrder: number[];
  board: ConnectFourCell[];
  currentSeat: number;
  phase: ConnectFourPhase;
  winnerSeat: number | null;
  winningCells: number[];
  moves: ConnectFourMove[];
}

export interface ConnectFourView {
  version: 1;
  seatOrder: number[];
  board: ConnectFourCell[];
  currentSeat: number;
  phase: ConnectFourPhase;
  winnerSeat: number | null;
  winningCells: number[];
  moves: ConnectFourMove[];
  selfSeat: number;
  moveCount: number;
}
