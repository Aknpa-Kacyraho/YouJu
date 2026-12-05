import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import type { JsonObject } from "@/games/shared/json";
import { projectSync } from "@/games/sync/projection";
import { resolveSyncRound } from "@/games/sync/rules/actions";
import { createSyncState } from "@/games/sync/rules/state";
import type { SyncState } from "@/games/sync/rules/types";

function players(count: 3 | 4) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `user-${seat}`,
    seat,
    displayName: `P${seat + 1}`,
  }));
}

function baseState(count: 3 | 4 = 3, seed = "sync-test") {
  return createSyncState(players(count), seed);
}

function roundAction(
  seat: number,
  items: JsonObject[],
): { seat: number; action: GameAction } {
  return {
    seat,
    action: {
      actionId: crypto.randomUUID(),
      type: "sync-round",
      payload: { items },
    },
  };
}

function play(state: SyncState, actions: ReturnType<typeof roundAction>[]) {
  const result = resolveSyncRound(state, actions, { now: 1_700_000_000_000 });
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

function waitItems() {
  return [{ type: "wait" }, { type: "wait" }, { type: "wait" }];
}

describe("sync setup", () => {
  it("creates a three-player game with six resources and secret goals", () => {
    const state = baseState(3);
    expect(state.players).toHaveLength(3);
    expect(state.players.map((player) => player.cell)).toEqual(["A1", "E1", "A5"]);
    expect(state.resources).toHaveLength(6);
    expect(state.round).toBe(1);
    expect(state.phase).toBe("playing");
    for (const player of state.players) {
      expect(player.goal.id).toBeTruthy();
    }
  });

  it("is deterministic for the same seed", () => {
    expect(baseState(3, "same").resources).toEqual(
      baseState(3, "same").resources,
    );
  });

  it("supports four players with distinct start cells", () => {
    const state = baseState(4);
    expect(state.players.map((player) => player.cell)).toEqual([
      "A1",
      "E1",
      "A5",
      "E5",
    ]);
  });
});

describe("sync rounds", () => {
  it("collects a resource under the player", () => {
    const state = {
      ...baseState(3),
      resources: [{ cell: "A1", value: 3 }],
    };
    const change = play(state, [
      roundAction(0, [{ type: "collect" }, { type: "wait" }, { type: "wait" }]),
      roundAction(1, waitItems()),
      roundAction(2, waitItems()),
    ]);
    expect(change.state.players[0]?.score).toBe(3);
    expect(change.state.round).toBe(2);
    expect(change.state.resources).toHaveLength(6);
  });

  it("cancels collection when two players collide", () => {
    const state = {
      ...baseState(3),
      players: [
        { ...baseState(3).players[0]!, cell: "A1" },
        { ...baseState(3).players[1]!, cell: "B1" },
        { ...baseState(3).players[2]!, cell: "A5" },
      ],
      resources: [{ cell: "B1", value: 2 }],
    };
    const change = play(state, [
      roundAction(0, [
        { type: "move", dir: "right" },
        { type: "collect" },
        { type: "wait" },
      ]),
      roundAction(1, [{ type: "collect" }, { type: "wait" }, { type: "wait" }]),
      roundAction(2, waitItems()),
    ]);
    // 双方碰撞回到原位，收集失效
    expect(change.state.players[0]?.score).toBe(0);
    expect(change.state.players[1]?.score).toBe(0);
    expect(change.state.players[0]?.cell).toBe("A1");
    expect(change.state.players[1]?.cell).toBe("B1");
  });

  it("blocks collection with interference, unless shielded", () => {
    const blocked = play(
      {
        ...baseState(3),
        resources: [{ cell: "A1", value: 2 }],
      },
      [
        roundAction(0, [{ type: "collect" }, { type: "wait" }, { type: "wait" }]),
        roundAction(1, [
          { type: "interfere", target: 0 },
          { type: "wait" },
          { type: "wait" },
        ]),
        roundAction(2, waitItems()),
      ],
    );
    expect(blocked.state.players[0]?.score).toBe(0);
    expect(blocked.state.players[1]?.interferenceHits).toBe(1);

    const shielded = play(
      {
        ...baseState(3),
        resources: [{ cell: "A1", value: 2 }],
      },
      [
        roundAction(0, [
          { type: "collect" },
          { type: "shield" },
          { type: "wait" },
        ]),
        roundAction(1, [
          { type: "interfere", target: 0 },
          { type: "wait" },
          { type: "wait" },
        ]),
        roundAction(2, waitItems()),
      ],
    );
    expect(shielded.state.players[0]?.score).toBe(2);
  });

  it("finishes after five rounds and ranks by total", () => {
    let state = baseState(3);
    for (let round = 0; round < 5; round += 1) {
      if (state.phase === "finished") break;
      const change = play(state, [
        roundAction(0, waitItems()),
        roundAction(1, waitItems()),
        roundAction(2, waitItems()),
      ]);
      state = change.state;
    }
    expect(state.phase).toBe("finished");
    expect(state.outcome?.ranking).toHaveLength(3);
    expect(state.outcome?.winners.length).toBeGreaterThan(0);
  });

  it("rejects invalid action counts", () => {
    const result = resolveSyncRound(
      baseState(3),
      [
        roundAction(0, [{ type: "wait" }]),
        roundAction(1, waitItems()),
        roundAction(2, waitItems()),
      ],
      { now: 1 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INVALID_PAYLOAD");
  });
});

describe("sync projection", () => {
  it("hides other players' secret goals", () => {
    const state = baseState(3);
    const view = projectSync(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.goal).not.toBeNull();
    const serialized = JSON.stringify(view);
    const otherGoalText = state.players[1]!.goal.text;
    // 自己目标可能恰好相同；只断言公开字段里没有他人的 goal 字段对象
    expect(view.players[1]).not.toHaveProperty("goal");
    expect(view.players[2]).not.toHaveProperty("goal");
    expect(serialized).toContain(state.players[0]!.goal.text);
    expect(serialized).not.toContain(`"seat":1,"cell":"E1","score":0,"goal"`);
    void otherGoalText;
  });

  it("publishes the ranking only after the game ends", () => {
    let state = baseState(3);
    for (let round = 0; round < 5; round += 1) {
      const change = play(state, [
        roundAction(0, waitItems()),
        roundAction(1, waitItems()),
        roundAction(2, waitItems()),
      ]);
      state = change.state;
    }
    const view = projectSync(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    expect(view.outcome?.ranking).toHaveLength(3);
  });
});
