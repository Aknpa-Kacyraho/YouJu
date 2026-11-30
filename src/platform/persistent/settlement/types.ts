import type { GameOutcome } from "@/games/contract";
import type { JsonObject } from "@/games/shared/json";

export interface SettlementNextDayView {
  dayNumber: number;
  opensAt: Date;
  closesAt: Date;
}

export interface SettlementView {
  gameId: string;
  dayNumber: number;
  attemptId: string;
  previewHash: string;
  revision: number;
  status: "ACTIVE" | "FINISHED";
  finished: boolean;
  report: JsonObject;
  outcome: GameOutcome | null;
  nextDay: SettlementNextDayView | null;
  idempotent: boolean;
}

export type BeginSettleResult =
  | {
      kind: "begun";
      attemptId: string;
      previewHash: string;
    }
  | {
      kind: "already_settled";
      settlement: SettlementView;
    };

export interface RoomSettlementEvent {
  code: string;
  version: number;
}

export type ApplySettleResult =
  | {
      applied: false;
    }
  | {
      applied: true;
      settlement: SettlementView;
      roomEvent: RoomSettlementEvent | null;
    };
