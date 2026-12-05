export const CAT_MOUSE_ID = "cat-mouse";
export const BOARD_SIZE = 5;
export const TOTAL_ROUNDS = 10;
export const MAX_SEARCHES = 3;
export const MAX_FAKES = 2;
export const START_MOUSE = "A1";
export const START_CAT = "C3";
export const OBSTACLES = ["B2", "D4"] as const;
export const EXITS = ["E5", "A5", "E1"] as const;

export type Direction = "up" | "down" | "left" | "right" | "stay";
export type Role = "mouse" | "cat";

export interface CatMouseOutcomeView {
  won: boolean;
  winnerSeats: number[];
  reason: string;
  mouseTrack: string[];
  hints: string[];
  exit: string;
  fakeRounds: number[];
}

export interface CatMouseState {
  version: 1;
  seed: string;
  phase: "playing" | "finished";
  round: number;
  seatOrder: number[];
  mouseSeat: number;
  catSeat: number;
  exits: string[];
  mouseExit: string;
  mouse: {
    cell: string;
    fakes: number;
  };
  cat: {
    cell: string;
    searches: number;
    searchHistory: Array<{
      round: number;
      target: string;
      result: "hot" | "cold";
    }>;
  };
  lastTrace: Direction | null;
  lastTraceFake: boolean;
  mouseTrack: string[];
  fakeRounds: number[];
  log: string[];
  outcome: {
    winnerSeats: number[];
    reason: string;
  } | null;
}

export interface CatMouseView {
  round: number;
  totalRounds: number;
  phase: "playing" | "finished";
  selfSeat: number;
  role: Role;
  you: string;
  catCell: string;
  mouseCell: string | null;
  exit: string | null;
  exits: string[];
  fakes: number | null;
  searches: number | null;
  searchHistory: Array<{
    round: number;
    target: string;
    result: "hot" | "cold";
  }>;
  lastTrace: Direction | null;
  log: string[];
  outcome: CatMouseOutcomeView | null;
}
