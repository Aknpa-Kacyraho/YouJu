export const SYNC_ID = "sync";
export const BOARD_SIZE = 5;
export const TOTAL_ROUNDS = 5;
export const RESOURCES_PER_ROUND = 6;
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 3;
export const ACTIONS_PER_ROUND = 3;
export const START_CELLS = ["A1", "E1", "A5", "E5"] as const;

export type Direction = "up" | "down" | "left" | "right";

export type SyncActionType =
  | "move"
  | "collect"
  | "interfere"
  | "shield"
  | "wait";

export interface SyncGoal {
  id: "score6" | "interfere2" | "center";
  text: string;
  done: boolean;
}

export interface SyncPlayerState {
  seat: number;
  cell: string;
  score: number;
  goal: SyncGoal;
  interferenceHits: number;
  centerCollects: number;
}

export interface SyncResource {
  cell: string;
  value: number;
}

export interface SyncRankingEntry {
  seat: number;
  score: number;
  goalDone: boolean;
  total: number;
}

export interface SyncState {
  version: 1;
  seed: string;
  phase: "playing" | "finished";
  round: number;
  seatOrder: number[];
  players: SyncPlayerState[];
  resources: SyncResource[];
  log: string[];
  outcome: {
    ranking: SyncRankingEntry[];
    winners: number[];
    reason: string;
  } | null;
}

export interface SyncView {
  round: number;
  totalRounds: number;
  phase: "playing" | "finished";
  selfSeat: number;
  players: Array<{
    seat: number;
    cell: string;
    score: number;
    goal?: SyncGoal;
  }>;
  resources: SyncResource[];
  goal: SyncGoal | null;
  log: string[];
  outcome: SyncState["outcome"];
}
