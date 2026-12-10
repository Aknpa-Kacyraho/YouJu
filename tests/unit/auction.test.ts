import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import { AUCTION_ITEMS } from "@/games/auction/catalog";
import { auction } from "@/games/auction/definition";
import { projectAuction } from "@/games/auction/projection";
import { resolveAuctionRound } from "@/games/auction/rules/actions";
import {
  createAuctionState,
  generateLot,
  migrateAuctionState,
} from "@/games/auction/rules/state";
import { parseGameState } from "@/platform/engine/definitions";
import type { AuctionState } from "@/games/auction/rules/types";

function players(count: number) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `P${seat + 1}`,
  }));
}

function baseState(count = 3, seed = "auction-test"): AuctionState {
  return createAuctionState(players(count), seed);
}

function bid(seat: number, amount: number): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "bid",
      payload: { amount },
    },
  };
}

function play(state: AuctionState, bids: Array<{ seat: number; action: GameAction }>) {
  const result = resolveAuctionRound(state, bids, { now: 1_700_000_000_000 });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe("auction catalog", () => {
  it("keeps at least twenty lots across all four categories", () => {
    expect(AUCTION_ITEMS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(AUCTION_ITEMS.map((item) => item.category))).toEqual(
      new Set(["器物", "画作", "珠宝", "手稿"]),
    );
    expect(new Set(AUCTION_ITEMS.map((item) => item.id)).size).toBe(
      AUCTION_ITEMS.length,
    );
  });

  it("uses five distinct weird lots per game", () => {
    const ids = [1, 2, 3, 4, 5].map(
      (round) => generateLot("catalog-seed", round, [0, 1]).itemId,
    );
    expect(new Set(ids).size).toBe(5);
    for (const id of ids) {
      expect(AUCTION_ITEMS.some((item) => item.id === id)).toBe(true);
    }
  });

  it("projects lot names and images without leaking actual value", () => {
    const state = baseState(3, "catalog-view");
    const view = projectAuction(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.lot?.name).toBeTruthy();
    expect(view.lot?.image).toMatch(/^\/games\/auction\/lots\/.+\.webp$/);
    expect(view.lot?.description).toBeTruthy();
    expect(view.lot?.actual).toBeNull();
  });

  it("migrates v1 lots and owned items to a legacy item id", () => {
    const state = baseState(3, "legacy-state");
    const legacy = {
      ...state,
      version: 1 as const,
      players: state.players.map((player) => ({
        ...player,
        items: player.items.map((item) => ({
          category: item.category,
          value: item.value,
        })),
      })),
      lot: state.lot
        ? Object.fromEntries(
            Object.entries(state.lot).filter(([key]) => key !== "itemId"),
          )
        : null,
      lastResult: null,
    };

    const migrated = migrateAuctionState(legacy);
    expect(migrated.version).toBe(2);
    expect(migrated.lot?.itemId).toBe("legacy-untitled");

    const viaPlatform = parseGameState(auction, legacy) as typeof migrated;
    expect(viaPlatform.version).toBe(2);
    expect(viaPlatform.lot?.itemId).toBe("legacy-untitled");
  });
});

describe("auction setup", () => {
  it("creates players with cash, contracts and private infos", () => {
    const state = baseState(3);
    expect(state.players).toHaveLength(3);
    for (const player of state.players) {
      expect(player.cash).toBe(100);
      expect(player.contract.reward).toBeGreaterThan(0);
    }
    expect(state.lot).not.toBeNull();
    expect(state.lot!.actual).toBeGreaterThanOrEqual(state.lot!.low);
    expect(state.lot!.actual).toBeLessThanOrEqual(state.lot!.high);
    for (const player of state.players) {
      expect(state.lot!.infos[player.seat]).toBeTruthy();
    }
  });

  it("is deterministic for the same seed", () => {
    expect(baseState(3, "same").lot).toEqual(baseState(3, "same").lot);
  });

  it("supports 3 to 6 players", () => {
    expect(baseState(6).players).toHaveLength(6);
  });
});

describe("auction rounds", () => {
  it("awards the lot to the single highest bid and deducts cash", () => {
    const state = baseState(3);
    const change = play(state, [bid(0, 30), bid(1, 20), bid(2, 10)]);
    const winner = change.state.players[0]!;
    expect(winner.cash).toBe(70);
    expect(winner.items).toHaveLength(1);
    expect(change.state.lastResult?.winner).toBe(0);
    expect(change.state.lastResult?.price).toBe(30);
    expect(change.state.log.some((line) => line.includes("座位 2 出价 20"))).toBe(true);
    expect(change.state.log.some((line) => line.includes("座位 3 出价 10"))).toBe(true);
    expect(change.state.round).toBe(2);
  });

  it("passes when the top bid is tied", () => {
    const state = baseState(3);
    const change = play(state, [bid(0, 30), bid(1, 30), bid(2, 10)]);
    expect(change.state.lastResult?.winner).toBeNull();
    expect(change.state.players[0]?.cash).toBe(100);
    expect(change.state.players[0]?.items).toHaveLength(0);
    expect(change.state.log.some((line) => line.includes("座位 1 出价 30"))).toBe(true);
    expect(change.state.log.some((line) => line.includes("座位 2 出价 30"))).toBe(true);
  });

  it("passes when everyone bids zero", () => {
    const state = baseState(3);
    const change = play(state, [bid(0, 0), bid(1, 0), bid(2, 0)]);
    expect(change.state.lastResult?.winner).toBeNull();
  });

  it("rejects a bid above the player's cash", () => {
    const state = {
      ...baseState(3),
      players: baseState(3).players.map((player) =>
        player.seat === 0 ? { ...player, cash: 10 } : player,
      ),
    };
    const result = resolveAuctionRound(
      state,
      [bid(0, 20), bid(1, 5), bid(2, 5)],
      { now: 1 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("BID_EXCEEDS_CASH");
  });

  it("finishes after five rounds with a net worth ranking", () => {
    let state = baseState(3);
    for (let round = 0; round < 5; round += 1) {
      if (state.phase === "finished") break;
      const change = play(state, [
        bid(0, 1),
        bid(1, 2),
        bid(2, 3),
      ]);
      state = change.state;
    }
    expect(state.phase).toBe("finished");
    expect(state.outcome?.ranking).toHaveLength(3);
    expect(state.outcome?.winners.length).toBeGreaterThan(0);
    const ranking = state.outcome!.ranking;
    expect(ranking[0]!.netWorth).toBeGreaterThanOrEqual(
      ranking[ranking.length - 1]!.netWorth,
    );
  });
});

describe("auction projection", () => {
  it("hides lot actual value and other players' contracts", () => {
    const state = baseState(3);
    const view = projectAuction(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.lot?.actual).toBeNull();
    expect(view.you.contract.id).toBe(state.players[0]!.contract.id);
    expect(view.you.info).toBe(state.lot!.infos[0]);
    expect(view.players[1]).not.toHaveProperty("contract");
    expect(view.players[2]).not.toHaveProperty("contract");
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain(`"actual":${state.lot!.actual}`);
  });

  it("publishes the result after a round", () => {
    const state = baseState(3);
    const change = play(state, [bid(0, 30), bid(1, 20), bid(2, 10)]);
    const view = projectAuction(change.state, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });
    expect(view.lastResult?.actual).toBeGreaterThan(0);
    expect(view.lastResult?.winner).toBe(0);
  });
});
