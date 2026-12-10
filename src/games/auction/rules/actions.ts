import type {
  GameContext,
  GameResult,
  RoundAction,
  StateChange,
} from "../../contract";
import { findAuctionItem } from "../catalog";
import type { JsonObject } from "../../shared/json";
import { generateLot } from "./state";
import {
  TOTAL_ROUNDS,
  type AuctionPlayerState,
  type AuctionRankingEntry,
  type AuctionState,
} from "./types";

function error(code: string, message: string) {
  return { ok: false as const, error: { code, message } };
}

function contractDone(player: AuctionPlayerState): boolean {
  const categories = player.items.map((item) => item.category);
  switch (player.contract.id) {
    case "two-artifacts":
      return categories.filter((category) => category === "器物").length >= 2;
    case "one-painting":
      return categories.includes("画作");
    case "cash-60":
      return player.cash >= 60;
    case "three-categories":
      return new Set(categories).size >= 3;
    case "no-jewelry":
      return !categories.includes("珠宝");
  }
}

function finish(state: AuctionState): AuctionState {
  const ranking: AuctionRankingEntry[] = state.players
    .map((player) => {
      const itemsValue = player.items.reduce((sum, item) => sum + item.value, 0);
      const done = contractDone(player);
      return {
        seat: player.seat,
        cash: player.cash,
        itemsValue,
        itemCount: player.items.length,
        contractDone: done,
        contractReward: done ? player.contract.reward : 0,
        netWorth: player.cash + itemsValue + (done ? player.contract.reward : 0),
      };
    })
    .sort(
      (a, b) =>
        b.netWorth - a.netWorth ||
        b.itemCount - a.itemCount ||
        a.seat - b.seat,
    );
  const top = ranking[0];
  const winners = ranking
    .filter(
      (entry) =>
        entry.netWorth === top?.netWorth && entry.itemCount === top?.itemCount,
    )
    .map((entry) => entry.seat);
  return {
    ...state,
    phase: "finished",
    lot: null,
    outcome: {
      ranking,
      winners,
      reason: "5 轮结束，净资产最高者获胜",
    },
    log: [...state.log, "对局结束"],
  };
}

export function resolveAuctionRound(
  state: AuctionState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<AuctionState>> {
  void _ctx;
  if (state.phase === "finished") return error("FINISHED", "对局已结束");
  if (!state.lot) return error("INVALID_STATE", "缺少拍品");
  if (actions.length !== state.players.length) {
    return error("MISSING_ACTIONS", "需要所有玩家的出价");
  }

  const bids = new Map<number, number>();
  for (const item of actions) {
    if (item.action.type !== "bid") {
      return error("INVALID_ACTION_TYPE", "只接受出价");
    }
    const amount = item.action.payload.amount;
    if (typeof amount !== "number" || !Number.isInteger(amount) || amount < 0) {
      return error("INVALID_PAYLOAD", "出价必须是非负整数");
    }
    const player = state.players.find((entry) => entry.seat === item.seat);
    if (!player) return error("INVALID_SEAT", "座位不存在");
    if (amount > player.cash) {
      return error("BID_EXCEEDS_CASH", "出价不能超过现金");
    }
    if (bids.has(item.seat)) {
      return error("DUPLICATE_SEAT", "同一座位提交了多次");
    }
    bids.set(item.seat, amount);
  }
  for (const player of state.players) {
    if (!bids.has(player.seat)) return error("MISSING_ACTIONS", "缺少玩家出价");
  }

  const values = [...bids.values()];
  const top = Math.max(...values);
  const winners = [...bids.entries()]
    .filter(([, amount]) => amount === top)
    .map(([seat]) => seat);
  const awarded =
    top > 0 && winners.length === 1 ? winners[0]! : null;

  const lot = state.lot;
  const players = state.players.map((player) => {
    if (player.seat !== awarded) return player;
    return {
      ...player,
      cash: player.cash - top,
      items: [
        ...player.items,
        { itemId: lot.itemId, category: lot.category, value: lot.actual },
      ],
    };
  });

  const log = [...state.log];
  const bidSummary = [...bids.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([seat, amount]) => `座位 ${seat + 1} 出价 ${amount}`)
    .join("，");
  const lotName = findAuctionItem(lot.itemId)?.name ?? lot.category;
  if (awarded === null) {
    log.push(
      `第 ${state.round} 轮：${bidSummary}，流拍（${lotName}，实际价值 ${lot.actual}）`,
    );
  } else {
    log.push(
      `第 ${state.round} 轮：${bidSummary}；座位 ${awarded + 1} 以 ${top} 拍得${lotName}，实际价值 ${lot.actual}`,
    );
  }

  const nextState: AuctionState = {
    ...state,
    players,
    lastResult: {
      round: state.round,
      itemId: lot.itemId,
      winner: awarded,
      price: awarded === null ? 0 : top,
      actual: lot.actual,
      category: lot.category,
    },
    log,
  };

  if (state.round >= TOTAL_ROUNDS) {
    const finished = finish({ ...nextState, lot: null });
    return {
      ok: true,
      value: {
        state: finished,
        outcome: {
          winnerSeats: finished.outcome?.winners ?? [],
          reason: finished.outcome?.reason ?? "对局结束",
          summary: {
            ranking:
              finished.outcome?.ranking.map((entry) => ({
                seat: entry.seat,
                netWorth: entry.netWorth,
                itemCount: entry.itemCount,
              })) ?? [],
          } as unknown as JsonObject,
        },
      },
    };
  }

  return {
    ok: true,
    value: {
      state: {
        ...nextState,
        round: state.round + 1,
        lot: generateLot(state.seed, state.round + 1, state.seatOrder),
        log: [...log, `第 ${state.round + 1} 轮开始`],
      },
    },
  };
}
