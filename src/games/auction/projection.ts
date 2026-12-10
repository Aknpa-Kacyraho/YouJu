import type { Viewer } from "../contract";
import { findAuctionItem } from "./catalog";
import { TOTAL_ROUNDS, type AuctionState, type AuctionView } from "./rules/types";

function lotMeta(itemId: string) {
  const item = findAuctionItem(itemId);
  return item
    ? {
        name: item.name,
        image: item.image,
        description: item.description,
        quote: item.quote,
      }
    : {
        name: "未命名拍品",
        image: null,
        description: "来自旧版档案的拍品，目录已经遗失。",
        quote: "拍卖行拒绝为它重新命名。",
      };
}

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
      items: you.items.map((item) => ({
        ...item,
        ...lotMeta(item.itemId),
      })),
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
          itemId: state.lot.itemId,
          ...lotMeta(state.lot.itemId),
          category: state.lot.category,
          low: state.lot.low,
          high: state.lot.high,
          actual: null,
          info: state.lot.infos[viewer.seat] ?? null,
        }
      : null,
    lastResult: state.lastResult
      ? {
          ...state.lastResult,
          ...lotMeta(state.lastResult.itemId),
        }
      : null,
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
