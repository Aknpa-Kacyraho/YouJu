import { describe, expect, it } from "vitest";
import type { GameAction } from "@/games/contract";
import type { JsonObject } from "@/games/shared/json";
import { projectCatMouse } from "@/games/cat-mouse/projection";
import { resolveCatMouseRound } from "@/games/cat-mouse/rules/actions";
import { createCatMouseState } from "@/games/cat-mouse/rules/state";
import type {
  CatMouseState,
  Direction,
} from "@/games/cat-mouse/rules/types";

const PLAYERS = [
  { userId: "user-0", seat: 0, displayName: "鼠" },
  { userId: "user-1", seat: 1, displayName: "猫" },
];

function baseState(seed = "cat-mouse-test"): CatMouseState {
  return createCatMouseState(PLAYERS, seed);
}

function action(
  seat: number,
  type: string,
  payload: JsonObject,
): { seat: number; action: GameAction } {
  return {
    seat,
    action: { actionId: crypto.randomUUID(), type, payload },
  };
}

function play(
  state: CatMouseState,
  mouseDir: Direction,
  catAction: { type: string; payload: JsonObject },
  options: { fake?: boolean; trace?: Direction } = {},
) {
  const result = resolveCatMouseRound(
    state,
    [
      action(0, "mouse-move", {
        dir: mouseDir,
        fake: options.fake ?? false,
        trace: options.trace ?? mouseDir,
      }),
      action(1, catAction.type, catAction.payload),
    ],
    { now: 1_700_000_000_000 },
  );
  if (!result.ok) throw new Error(result.error.code);
  return result.value;
}

describe("cat-mouse setup", () => {
  it("creates a two-player state with secret exit and limited resources", () => {
    const state = baseState();
    expect(state.mouse.cell).toBe("A1");
    expect(state.cat.cell).toBe("C3");
    expect(state.mouse.fakes).toBe(2);
    expect(state.cat.searches).toBe(3);
    expect(state.exits).toEqual(["E5", "A5", "E1"]);
    expect(state.exits).toContain(state.mouseExit);
    expect(state.round).toBe(1);
    expect(state.phase).toBe("playing");
  });

  it("uses the seed deterministically for the secret exit", () => {
    expect(baseState("same-seed").mouseExit).toBe(
      baseState("same-seed").mouseExit,
    );
  });
});

describe("cat-mouse rounds", () => {
  it("lets the mouse win by entering the secret exit", () => {
    const state = { ...baseState(), mouseExit: "B1" };
    const change = play(state, "right", { type: "cat-move", payload: { dir: "stay" } });
    expect(change.state.phase).toBe("finished");
    expect(change.outcome?.winnerSeats).toEqual([0]);
    expect(change.state.outcome?.reason).toContain("出口");
  });

  it("lets the cat win on the same cell", () => {
    const state = {
      ...baseState(),
      mouse: { ...baseState().mouse, cell: "D3" },
      cat: { ...baseState().cat, cell: "C3" },
      mouseExit: "E5",
    };
    const change = play(state, "stay", { type: "cat-move", payload: { dir: "right" } });
    expect(change.outcome?.winnerSeats).toEqual([1]);
  });

  it("lets the cat win on a position swap", () => {
    const state = {
      ...baseState(),
      mouse: { ...baseState().mouse, cell: "A1" },
      cat: { ...baseState().cat, cell: "B1" },
      mouseExit: "E5",
    };
    const change = play(state, "right", { type: "cat-move", payload: { dir: "left" } });
    expect(change.outcome?.winnerSeats).toEqual([1]);
  });

  it("rejects a fake trace when no fakes remain", () => {
    const state = {
      ...baseState(),
      mouse: { ...baseState().mouse, fakes: 0 },
    };
    const result = resolveCatMouseRound(
      state,
      [
        action(0, "mouse-move", { dir: "right", fake: true, trace: "left" }),
        action(1, "cat-move", { payload: { dir: "stay" } }),
      ],
      { now: 1 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NO_FAKES");
  });

  it("records a hot search against the position before the mouse moves", () => {
    const state = baseState();
    const change = play(state, "right", {
      type: "cat-search",
      payload: { target: "A1" },
    });
    expect(change.state.cat.searches).toBe(2);
    expect(change.state.cat.searchHistory[0]).toMatchObject({
      round: 1,
      target: "A1",
      result: "hot",
    });
  });

  it("records a cold search when the target is far away", () => {
    const state = baseState();
    const change = play(state, "right", {
      type: "cat-search",
      payload: { target: "E5" },
    });
    expect(change.state.cat.searchHistory[0]?.result).toBe("cold");
  });

  it("consumes a fake trace and records the declared direction", () => {
    const state = baseState();
    const change = play(
      state,
      "right",
      { type: "cat-move", payload: { dir: "stay" } },
      { fake: true, trace: "left" },
    );
    expect(change.state.mouse.fakes).toBe(1);
    expect(change.state.lastTrace).toBe("left");
    expect(change.state.lastTraceFake).toBe(true);
    expect(change.state.fakeRounds).toEqual([1]);
  });

  it("ends with a cat win after ten rounds", () => {
    let state = baseState();
    for (let round = 0; round < 10; round += 1) {
      if (state.phase === "finished") break;
      const change = play(
        state,
        "stay",
        { type: "cat-move", payload: { dir: "stay" } },
      );
      state = change.state;
    }
    expect(state.phase).toBe("finished");
    expect(state.outcome?.winnerSeats).toEqual([1]);
    expect(state.outcome?.reason).toContain("回合耗尽");
  });
});

describe("cat-mouse projection", () => {
  it("hides the mouse position and exit from the cat", () => {
    const state = baseState();
    const mouseView = projectCatMouse(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    const catView = projectCatMouse(state, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });

    expect(mouseView.exit).toBe(state.mouseExit);
    expect(catView.exit).toBeNull();
    expect(mouseView.mouseCell).toBe("A1");
    expect(catView.mouseCell).toBeNull();
    expect(catView.catCell).toBe("C3");

    const serialized = JSON.stringify(catView);
    expect(serialized).not.toContain(`"exit":"${state.mouseExit}"`);
    expect(serialized).not.toContain('"mouseCell":"A1"');
    expect(catView.exits).toEqual([...state.exits]);
  });

  it("hides search history from the mouse", () => {
    const state = baseState();
    const change = play(state, "right", {
      type: "cat-search",
      payload: { target: "A1" },
    });
    const mouseView = projectCatMouse(change.state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    const catView = projectCatMouse(change.state, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });
    expect(mouseView.searches).toBeNull();
    expect(catView.searches).toBe(2);
    expect(mouseView.searchHistory).toEqual([]);
    expect(catView.searchHistory).toEqual([
      { round: 1, target: "A1", result: "hot" },
    ]);
    expect(JSON.stringify(mouseView)).not.toContain("hot");
    expect(JSON.stringify(mouseView)).not.toContain("A1：");
  });

  it("publishes the full track only after the game ends", () => {
    const state = { ...baseState(), mouseExit: "B1" };
    const change = play(state, "right", { type: "cat-move", payload: { dir: "stay" } });
    const catView = projectCatMouse(change.state, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });
    expect(catView.outcome?.exit).toBe("B1");
    expect(catView.outcome?.mouseTrack).toEqual(["A1", "B1"]);
  });
});
