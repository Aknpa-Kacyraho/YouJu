import type { JsonObject } from "@/games/shared/json";

export interface StartGameResult {
  gameId: string;
  started: boolean;
  roomCode: string;
  roomVersion: number;
}

export interface RematchGameResult {
  gameId: string;
  roomCode: string;
  roomVersion: number;
}

export interface GameViewPayload {
  gameId: string;
  gameName: string;
  gameType: string;
  roomCode: string | null;
  mode: "QUICK" | "PERSISTENT";
  status: "ACTIVE" | "FINISHED";
  revision: number;
  schemaVersion: number;
  phase: string;
  deadlineAt: number | null;
  finished: boolean;
  selfSeat: number;
  submittedSeats: number[];
  isPractice: boolean;
  players: Array<{
    seat: number;
    displayName: string;
    isAnonymous: boolean;
  }>;
  view: unknown;
  outcome: unknown;
  /** 从 outcome 归一化出的胜者座位；认输/取消也可靠。 */
  winnerSeats: number[];
}

export interface GameAccess {
  gameId: string;
  status: "ACTIVE" | "FINISHED";
  revision: number;
  finished: boolean;
  phase: string;
}

export interface ApplyActionInput {
  actionId: string;
  type: string;
  payload: JsonObject;
  actorId: string;
}

export interface GameActionResult {
  gameId: string;
  revision: number;
  status: "ACTIVE" | "FINISHED";
  finished: boolean;
  idempotent: boolean;
  /** 同时行动：本轮还在等待其他玩家。 */
  pending?: boolean;
  submittedSeats?: number[];
}
