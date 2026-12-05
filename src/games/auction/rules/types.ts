export const AUCTION_ID = "auction";
export const TOTAL_ROUNDS = 5;
export const START_CASH = 100;
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 6;
export const CATEGORIES = ["器物", "画作", "珠宝", "手稿"] as const;

export type Category = (typeof CATEGORIES)[number];

export type ContractId =
  | "two-artifacts"
  | "one-painting"
  | "cash-60"
  | "three-categories"
  | "no-jewelry";

export interface Contract {
  id: ContractId;
  text: string;
  reward: number;
}

export interface AuctionItem {
  category: Category;
  value: number;
}

export interface AuctionLot {
  category: Category;
  low: number;
  high: number;
  actual: number;
  infos: Record<number, string>;
}

export interface AuctionPlayerState {
  seat: number;
  cash: number;
  items: AuctionItem[];
  contract: Contract;
}

export interface AuctionRankingEntry {
  seat: number;
  cash: number;
  itemsValue: number;
  itemCount: number;
  contractDone: boolean;
  contractReward: number;
  netWorth: number;
}

export interface AuctionState {
  version: 1;
  seed: string;
  phase: "playing" | "finished";
  round: number;
  seatOrder: number[];
  players: AuctionPlayerState[];
  lot: AuctionLot | null;
  lastResult: {
    round: number;
    winner: number | null;
    price: number;
    actual: number;
    category: Category;
  } | null;
  log: string[];
  outcome: {
    ranking: AuctionRankingEntry[];
    winners: number[];
    reason: string;
  } | null;
}

export interface AuctionView {
  round: number;
  totalRounds: number;
  phase: "playing" | "finished";
  selfSeat: number;
  you: {
    cash: number;
    items: AuctionItem[];
    contract: Contract;
    info: string | null;
  };
  players: Array<{
    seat: number;
    cash: number;
    itemCount: number;
  }>;
  lot: {
    category: Category;
    low: number;
    high: number;
    actual: number | null;
    info: string | null;
  } | null;
  lastResult: AuctionState["lastResult"];
  log: string[];
  outcome: AuctionState["outcome"];
}
