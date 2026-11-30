import { describe, expect, it } from "vitest";
import {
  actDemoQuick,
  createDemoQuickState,
  parseDemoQuickState,
  type DemoQuickState,
  type DemoQuickView,
} from "@/games/demo-quick/rules/state";
import { projectDemoQuick } from "@/games/demo-quick/projection";
import type { GameAction, PlayerRef } from "@/games/contract";

function players(count: number): PlayerRef[] {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `玩家${seat + 1}`,
  }));
}

function play(
  state: DemoQuickState,
  seat: number,
  card: number,
  actionId = `action-${seat}-${card}`,
): DemoQuickState {
  const result = actDemoQuick(
    state,
    {
      actionId,
      type: "play",
      payload: { card },
    } satisfies GameAction,
    { now: 1, actor: { userId: `user-${seat}`, seat } },
  );
  if (!result.ok) throw new Error(result.error.message);
  return result.value.state;
}

function currentCard(state: DemoQuickState): { seat: number; card: number } {
  const seat = state.seatOrder[state.turnIndex]!;
  const card = state.hands[String(seat)]![0]!;
  return { seat, card };
}

function hostView(state: DemoQuickState, seat = 0): DemoQuickView {
  return projectDemoQuick(state, {
    kind: "player",
    userId: `user-${seat}`,
    seat,
  });
}

describe("demo-quick rules", () => {
  it("deals a unique private hand to 4-6 players", () => {
    for (const count of [4, 6]) {
      const state = createDemoQuickState(players(count), `seed-${count}`);
      const allCards = Object.values(state.hands).flat();

      expect(state.seatOrder).toHaveLength(count);
      expect(Object.values(state.hands).every((hand) => hand.length === 3)).toBe(
        true,
      );
      expect(new Set(allCards).size).toBe(count * 3);
      expect(Math.min(...allCards)).toBe(1);
      expect(Math.max(...allCards)).toBe(count * 3);
      expect(state.finished).toBe(false);
      expect(state.round).toBe(1);
    }

    expect(() => createDemoQuickState(players(3), "too-small")).toThrow(
      "4-6 players",
    );
  });

  it("is deterministic for the same seed", () => {
    const first = createDemoQuickState(players(4), "replay-seed");
    const second = createDemoQuickState(players(4), "replay-seed");
    expect(first).toEqual(second);

    const firstWithPlay = play(first, 0, first.hands["0"]![0]!);
    const secondWithPlay = play(second, 0, second.hands["0"]![0]!);
    expect(firstWithPlay).toEqual(secondWithPlay);

    expect(parseDemoQuickState(firstWithPlay)).toEqual(firstWithPlay);
  });

  it("rejects wrong turn, unknown actions, and cards outside the hand", () => {
    const state = createDemoQuickState(players(4), "invalid-seed");

    const wrongTurn = actDemoQuick(
      state,
      { actionId: "a1", type: "play", payload: { card: state.hands["1"]![0]! } },
      { now: 1, actor: { userId: "user-1", seat: 1 } },
    );
    expect(wrongTurn).toMatchObject({
      ok: false,
      error: { code: "NOT_YOUR_TURN" },
    });

    const unknown = actDemoQuick(
      state,
      { actionId: "a2", type: "dance", payload: {} },
      { now: 1, actor: { userId: "user-0", seat: 0 } },
    );
    expect(unknown).toMatchObject({
      ok: false,
      error: { code: "UNKNOWN_ACTION" },
    });

    const notInHand = actDemoQuick(
      state,
      { actionId: "a3", type: "play", payload: { card: 999 } },
      { now: 1, actor: { userId: "user-0", seat: 0 } },
    );
    expect(notInHand).toMatchObject({
      ok: false,
      error: { code: "CARD_NOT_IN_HAND" },
    });
  });

  it("keeps other hands and pending cards out of the projection", () => {
    const state = createDemoQuickState(players(4), "projection-seed");
    const view0 = hostView(state, 0);
    const view1 = hostView(state, 1);

    expect(view0.yourHand).toEqual(state.hands["0"]);
    expect(view1.yourHand).toEqual(state.hands["1"]);
    expect(view0.yourPendingCard).toBeNull();
    expect(view0).not.toHaveProperty("hands");
    expect(view0).not.toHaveProperty("pending");
    expect(view0.revealed).toEqual([]);

    const guestCards = new Set(state.hands["1"]);
    expect(view0.yourHand.some((card) => guestCards.has(card))).toBe(false);

    const afterHostPlay = play(state, 0, state.hands["0"]![0]!);
    const hostAfter = hostView(afterHostPlay, 0);
    const guestAfter = hostView(afterHostPlay, 1);
    expect(hostAfter.yourPendingCard).toBe(state.hands["0"]![0]);
    expect(guestAfter.yourPendingCard).toBeNull();
    expect(guestAfter.playedSeats).toEqual([0]);
    expect(JSON.stringify(guestAfter)).not.toContain('"card":');
    expect(JSON.stringify(hostAfter)).toContain('"yourPendingCard"');
  });

  it("reveals a round, awards the highest card, and hides values until then", () => {
    let state = createDemoQuickState(players(4), "round-seed");
    const firstPlays: number[] = [];

    for (let turn = 0; turn < 4; turn += 1) {
      const { seat, card } = currentCard(state);
      firstPlays.push(card);
      state = play(state, seat, card);
    }

    expect(state.pending).toEqual([]);
    expect(state.revealed).toHaveLength(1);
    expect(state.round).toBe(2);
    expect(state.revealed[0]!.plays).toHaveLength(4);
    expect(state.revealed[0]!.winningCard).toBe(Math.max(...firstPlays));
    expect(
      state.scores[String(state.revealed[0]!.winnerSeat)],
    ).toBe(1);
    expect(hostView(state).revealed[0]!.winningCard).toBe(
      Math.max(...firstPlays),
    );
  });

  it("finishes after three rounds with deterministic winners", () => {
    let state = createDemoQuickState(players(4), "full-game-seed");
    const actions: Array<{ seat: number; card: number }> = [];

    for (let turn = 0; turn < 12; turn += 1) {
      const { seat, card } = currentCard(state);
      actions.push({ seat, card });
      state = play(state, seat, card, `full-${turn}`);
    }

    expect(state.finished).toBe(true);
    expect(state.revealed).toHaveLength(3);
    expect(Object.values(state.scores).reduce((sum, score) => sum + score, 0)).toBe(
      3,
    );

    const result = actDemoQuick(
      state,
      { actionId: "after-finish", type: "play", payload: { card: 1 } },
      { now: 1, actor: { userId: "user-0", seat: 0 } },
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: "FINISHED" },
    });

    let replay = createDemoQuickState(players(4), "full-game-seed");
    for (let turn = 0; turn < actions.length; turn += 1) {
      const action = actions[turn]!;
      replay = play(replay, action.seat, action.card, `full-${turn}`);
    }
    expect(replay).toEqual(state);
    expect(hostView(state).finished).toBe(true);
    expect(hostView(state).turnSeat).toBeNull();
  });
});
