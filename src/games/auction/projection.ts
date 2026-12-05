import type { Viewer } from "../contract";
import { TOTAL_ROUNDS, type AuctionState, type AuctionView } from "./rules/types";

/**
 * 拍品的实际价值在拍卖前只存在于 state；投影只给本人情报。
 * 拍卖结束后通过 lastResult 公开上一轮成交与实际价值。
 */
export function projectAuction(
  state: AuctionState,
  viewer: Viewer,
): AuctionView {
  const you = state.players.find((player) => player.seat === viewer.seat);
  if (!you) {
    throw new Error("viewer is not a player");
  }
  return {
    round: state.round,
    totalRounds: TOTAL_ROUNDS,
    phase: state.phase,
    selfSeat: viewer.seat,
    you: {
      cash: you.cash,
      items: you.items.map((item) => ({ ...item })),
      contract: { ...you.contract },
      info: state.lot?.infos[viewer.seat] ?? null,
    },
    players: state.players.map((player) => ({
      seat: player.seat,
      cash: player.cash,
      itemCount: player.items.length,
    })),
    lot: state.lot
      ? {
          category: state.lot.category,
          low: state.lot.low,
          high: state.lot.high,
          actual: null,
          info: state.lot.infos[viewer.seat] ?? null,
        }
      : null,
    lastResult: state.lastResult ? { ...state.lastResult } : null,
    log: [...state.log],
    outcome: state.outcome
      ? {
          ...state.outcome,
          ranking: state.outcome.ranking.map((entry) => ({ ...entry })),
          winners: [...state.outcome.winners],
        }
      : null,
  };
}
