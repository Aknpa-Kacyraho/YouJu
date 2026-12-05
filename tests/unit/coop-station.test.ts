import { describe, expect, it } from "vitest";
import type { GameAction, StateChange } from "@/games/contract";
import { actCoopStation, zoneResults } from "@/games/coop-station/rules/actions";
import {
  buildCluePool,
  candidateCountWithClues,
  clueTrue,
  type ClueCandidate,
} from "@/games/coop-station/rules/clues";
import { enumerateCandidates } from "@/games/coop-station/rules/generator";
import {
  createCoopStationState,
  parseCoopStationState,
} from "@/games/coop-station/rules/state";
import {
  MODULE_IDS,
  sameCell,
  turnSeatOf,
  type CoopStationState,
} from "@/games/coop-station/rules/types";
import { projectCoopStation } from "@/games/coop-station/projection";

const PLAYERS = [
  { userId: "user-0", seat: 0, displayName: "玩家一" },
  { userId: "user-1", seat: 1, displayName: "玩家二" },
] as const;

function baseState(seed = "coop-test-seed"): CoopStationState {
  return createCoopStationState(PLAYERS, seed);
}

function applyRaw(
  state: CoopStationState,
  type: string,
  payload: Record<string, unknown>,
  seat: number,
): StateChange<CoopStationState> {
  const action: GameAction = {
    actionId: crypto.randomUUID(),
    type,
    payload: payload as GameAction["payload"],
  };
  const result = actCoopStation(state, action, {
    now: 1_700_000_000_000,
    actor: { userId: `user-${seat}`, seat },
  });
  if (!result.ok) {
    throw new Error(`${result.error.code}: ${result.error.message}`);
  }
  return result.value;
}

function apply(
  state: CoopStationState,
  type: string,
  payload: Record<string, unknown>,
  seat: number,
): CoopStationState {
  return applyRaw(state, type, payload, seat).state;
}

function expectError(
  state: CoopStationState,
  type: string,
  payload: Record<string, unknown>,
  seat: number,
  code: string,
): void {
  const result = actCoopStation(
    state,
    {
      actionId: crypto.randomUUID(),
      type,
      payload: payload as GameAction["payload"],
    },
    { now: 1, actor: { userId: `user-${seat}`, seat } },
  );
  expect(result.ok).toBe(false);
  if (!result.ok) expect(result.error.code).toBe(code);
}

function clueCandidates(state: CoopStationState): {
  count: number;
  trueIndex: number;
  clues: (ClueCandidate & { ownerSeat: number })[];
} {
  const candidates = enumerateCandidates(state.board.zones, state.board.obstacles);
  const trueIndex = candidates.findIndex(
    (candidate) =>
      candidate.zoneModule.every(
        (module, index) => state.solution.zoneModule[index] === module,
      ) &&
      candidate.zoneCell.every(
        (cell, index) => state.solution.zoneCell[index] === cell,
      ),
  );
  expect(trueIndex).toBeGreaterThanOrEqual(0);
  return {
    count: candidates.length,
    trueIndex,
    clues: state.clues.map((clue) => ({
      ownerSeat: clue.ownerSeat,
      kind: clue.kind,
      args: clue.args,
      text: clue.text,
      mask: candidates.map((candidate) =>
        clueTrue(clue.kind, clue.args, candidate, state.board.zones),
      ),
    })),
  };
}

describe("coop-station generation", () => {
  it("is deterministic and keeps clues unique only when combined", () => {
    for (let index = 0; index < 120; index += 1) {
      const seed = `coop-gen-${index}`;
      const state = baseState(seed);
      const again = baseState(seed);
      expect(JSON.stringify(state)).toBe(JSON.stringify(again));
      expect(parseCoopStationState(JSON.parse(JSON.stringify(state)))).toEqual(
        state,
      );

      expect(state.board.zones).toHaveLength(3);
      expect(state.modules).toHaveLength(3);
      expect(state.authorities).toHaveLength(2);
      const authorized = state.authorities.flatMap(
        (authority) => authority.modules,
      );
      expect([...authorized].sort()).toEqual([...MODULE_IDS].sort());
      expect(state.modules.every((module) => module.zone === null)).toBe(true);

      const players = [0, 1].map((seat) =>
        state.clues.filter((clue) => clue.ownerSeat === seat),
      );
      expect(players[0]!.length).toBeGreaterThanOrEqual(2);
      expect(players[1]!.length).toBeGreaterThanOrEqual(2);
      expect(players[0]!.length).toBeLessThanOrEqual(4);
      expect(players[1]!.length).toBeLessThanOrEqual(4);

      const info = clueCandidates(state);
      expect(candidateCountWithClues(info.clues, info.count)).toBe(1);
      for (const seat of [0, 1]) {
        const own = info.clues.filter((clue) => clue.ownerSeat === seat);
        expect(candidateCountWithClues(own, info.count)).toBeGreaterThan(1);
      }

      const trueCandidate = enumerateCandidates(
        state.board.zones,
        state.board.obstacles,
      )[info.trueIndex]!;
      for (const clue of info.clues) {
        expect(
          clueTrue(clue.kind, clue.args, trueCandidate, state.board.zones),
        ).toBe(true);
      }

      expect(new Set(state.solution.zoneModule).size).toBe(3);
      for (let zone = 0; zone < 3; zone += 1) {
        const cell = state.board.zones[zone]!.cells[state.solution.zoneCell[zone]!]!;
        expect(
          state.board.obstacles.some((obstacle) => sameCell(obstacle, cell)),
        ).toBe(false);
      }
    }
  });

  it("builds a clue pool that can always distinguish the true solution", () => {
    for (let index = 0; index < 20; index += 1) {
      const state = baseState(`coop-pool-${index}`);
      const candidates = enumerateCandidates(
        state.board.zones,
        state.board.obstacles,
      );
      const trueIndex = candidates.findIndex(
        (candidate) =>
          candidate.zoneModule.every(
            (module, zone) => state.solution.zoneModule[zone] === module,
          ) &&
          candidate.zoneCell.every(
            (cell, zone) => state.solution.zoneCell[zone] === cell,
          ),
      );
      const pool = buildCluePool(
        state.solution,
        state.board.zones,
        candidates,
        trueIndex,
      );
      expect(pool.length).toBeGreaterThan(0);
      expect(pool.every((clue) => clue.mask[trueIndex])).toBe(true);
    }
  });
});

describe("coop-station actions", () => {
  it("enforces turn order and reveal limits", () => {
    const state = baseState("coop-actions-reveal");
    expect(turnSeatOf(state)).toBe(0);

    expectError(state, "pass", {}, 1, "NOT_YOUR_TURN");
    expectError(state, "unknown", {}, 0, "UNKNOWN_ACTION");

    const clue = state.clues.find((item) => item.ownerSeat === 0)!;
    const revealed = apply(state, "reveal", { clueId: clue.id }, 0);
    expect(revealed.clues.find((item) => item.id === clue.id)?.shared).toBe(true);
    expect(revealed.turnIndex).toBe(0);
    expectError(revealed, "reveal", { clueId: clue.id }, 0, "CLUE_ALREADY_SHARED");

    const otherClue = state.clues.find(
      (item) => item.ownerSeat === 0 && item.id !== clue.id,
    )!;
    expectError(
      revealed,
      "reveal",
      { clueId: otherClue.id },
      0,
      "REVEAL_LIMIT",
    );
  });

  it("marks, places, rotates, swaps and repairs through legal turns", () => {
    const state = baseState("coop-actions-board");
    const zone = state.board.zones[0]!;
    const freeCell = zone.cells.findIndex(
      (cell) =>
        !state.board.obstacles.some((obstacle) => sameCell(obstacle, cell)),
    );
    expect(freeCell).toBeGreaterThanOrEqual(0);

    const marked = apply(state, "mark", { zone: 0, cell: freeCell }, 0);
    expect(marked.board.zones[0]!.mark).toBe(freeCell);
    expect(turnSeatOf(marked)).toBe(1);

    const authorized = state.authorities.find(
      (authority) => authority.seat === 0,
    )!.modules[0]!;
    const prepared = {
      ...marked,
      round: 1,
      turnIndex: 0,
      phase: "playing" as const,
    };
    const placed = apply(
      prepared,
      "place",
      { module: authorized, zone: 0 },
      0,
    );
    const installed = placed.modules.find(
      (module) => module.id === authorized,
    )!;
    expect(installed.zone).toBe(0);
    expect(installed.cell).toBe(freeCell);

    const rotated = apply(
      { ...placed, round: 1, turnIndex: 0, phase: "playing" as const },
      "rotate",
      { module: authorized },
      0,
    );
    expect(
      rotated.modules.find((module) => module.id === authorized)!.orientation,
    ).toBe((installed.orientation + 1) % 4);

    const swapBase = {
      ...state,
      round: 1,
      turnIndex: 0,
      phase: "playing" as const,
      board: {
        ...state.board,
        zones: state.board.zones.map((zoneState) =>
          zoneState.id === 0
            ? { ...zoneState, mark: 0 }
            : zoneState.id === 1
              ? { ...zoneState, mark: 1 }
              : zoneState,
        ),
      },
      modules: state.modules.map((module) =>
        module.id === "O2"
          ? { ...module, zone: 0, cell: 0 }
          : module.id === "PWR"
            ? { ...module, zone: 1, cell: 1 }
            : module,
      ),
    };
    const swapped = apply(swapBase, "swap", { a: "O2", b: "PWR" }, 0);
    expect(swapped.modules.find((module) => module.id === "O2")).toMatchObject({
      zone: 1,
      cell: 1,
    });
    expect(swapped.modules.find((module) => module.id === "PWR")).toMatchObject({
      zone: 0,
      cell: 0,
    });

    const pressureBase = { ...state, pressure: 2, round: 1, turnIndex: 0 };
    const repaired = apply(
      pressureBase,
      "repair",
      { target: "pressure" },
      0,
    );
    expect(repaired.pressure).toBe(1);

    const leak = { row: 0, col: 0 };
    const leakBase = {
      ...state,
      round: 1,
      turnIndex: 0,
      board: { ...state.board, leaks: [leak] },
    };
    const repairedLeak = apply(
      leakBase,
      "repair",
      { target: "leak", cell: leak },
      0,
    );
    expect(repairedLeak.board.leaks).toHaveLength(0);
  });

  it("rejects blocked cells, missing marks and unauthorized cargo installs", () => {
    const state = baseState("coop-actions-illegal");
    const zone = state.board.zones[0]!;
    const blocked = {
      ...state,
      board: {
        ...state.board,
        obstacles: [
          ...state.board.obstacles,
          { ...zone.cells[0]!, kind: "rubble" as const },
        ],
      },
    };
    expectError(blocked, "mark", { zone: 0, cell: 0 }, 0, "CELL_BLOCKED");
    expectError(state, "mark", { zone: 9, cell: 0 }, 0, "INVALID_PAYLOAD");

    const unauthorized = state.authorities.find(
      (authority) => authority.seat === 1,
    )!.modules[0]!;
    expectError(
      state,
      "place",
      { module: unauthorized, zone: 0 },
      0,
      "ZONE_NO_MARK",
    );

    const marked = {
      ...state,
      board: {
        ...state.board,
        zones: state.board.zones.map((zoneState) =>
          zoneState.id === 0 ? { ...zoneState, mark: 0 } : zoneState,
        ),
      },
    };
    expectError(
      marked,
      "place",
      { module: unauthorized, zone: 0 },
      0,
      "MODULE_NOT_AUTHORIZED",
    );
  });

  it("finishes via pressure failure after the sixth-round fault", () => {
    let state = baseState("coop-pressure-failure");
    let actions = 0;
    while (state.phase === "playing" && actions < 40) {
      const seat = turnSeatOf(state);
      expect(seat).not.toBeNull();
      state = apply(state, "pass", {}, seat!);
      actions += 1;
    }

    expect(state.phase).toBe("finished");
    expect(state.round).toBe(6);
    expect(state.faults).toBe(3);
    expect(state.pressure).toBe(3);
    expect(state.failureReason).toBe("压力过高，空间站失效");
    expect(state.completion).toBe(0);
    expect(actions).toBe(12);
  });

  it("wins when all three targets are correct at the final round", () => {
    const state = baseState("coop-win");
    const solved: CoopStationState = {
      ...state,
      round: 8,
      turnIndex: 1,
      board: {
        ...state.board,
        zones: state.board.zones.map((zone) => ({
          ...zone,
          mark: state.solution.zoneCell[zone.id]!,
        })),
      },
      modules: state.modules.map((module) => {
        const zoneId = state.solution.zoneModule.indexOf(module.id);
        return {
          ...module,
          zone: zoneId,
          cell: state.solution.zoneCell[zoneId]!,
          orientation: state.board.zones[zoneId]!.requirement,
        };
      }),
    };
    expect(turnSeatOf(solved)).toBe(0);

    const change = applyRaw(solved, "pass", {}, 0);
    expect(change.state.phase).toBe("finished");
    expect(change.state.completion).toBe(3);
    expect(change.state.failureReason).toBeNull();
    expect(change.outcome).toBeDefined();
    expect(change.outcome?.winnerSeats).toEqual([0, 1]);
    expect(change.outcome?.reason).toBe("全部目标完成");
    expect(zoneResults(change.state).every((zone) => zone.correct)).toBe(true);
  });
});

describe("coop-station projection", () => {
  it("shows only the viewer's private clues during play", () => {
    const state = baseState("coop-projection");
    const view0 = projectCoopStation(state, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    const view1 = projectCoopStation(state, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });

    expect(view0.privateClues.every((clue) => clue.ownerSeat === 0)).toBe(true);
    expect(view1.privateClues.every((clue) => clue.ownerSeat === 1)).toBe(true);
    expect(view0.nextFaultRound).toBe(2);
    const lateView = projectCoopStation(
      { ...state, round: 7 },
      { kind: "player", userId: "user-0", seat: 0 },
    );
    expect(lateView.nextFaultRound).toBeNull();
    expect(view0.publicClues).toHaveLength(0);
    expect(view0).not.toHaveProperty("solution");
    const serialized = JSON.stringify(view0);
    expect(serialized).not.toContain("zoneModule");
    expect(serialized).not.toContain("zoneCell");
    expect(serialized).not.toContain('"solution"');

    const otherIds = new Set(view1.privateClues.map((clue) => clue.id));
    expect(
      view0.privateClues.some((clue) => otherIds.has(clue.id)),
    ).toBe(false);
    expect(
      view0.publicClues.some((clue) => otherIds.has(clue.id)),
    ).toBe(false);

    const clue = view0.privateClues[0]!;
    const revealed = apply(state, "reveal", { clueId: clue.id }, 0);
    const after0 = projectCoopStation(revealed, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });
    const after1 = projectCoopStation(revealed, {
      kind: "player",
      userId: "user-1",
      seat: 1,
    });
    expect(after0.publicClues.map((item) => item.id)).toContain(clue.id);
    expect(after1.publicClues.map((item) => item.id)).toContain(clue.id);
    expect(after0.privateClues.find((item) => item.id === clue.id)?.shared).toBe(
      true,
    );
  });

  it("publishes the solution and all clues only after the game ends", () => {
    const state = baseState("coop-projection-finished");
    const solved: CoopStationState = {
      ...state,
      round: 8,
      turnIndex: 1,
      board: {
        ...state.board,
        zones: state.board.zones.map((zone) => ({
          ...zone,
          mark: state.solution.zoneCell[zone.id]!,
        })),
      },
      modules: state.modules.map((module) => {
        const zoneId = state.solution.zoneModule.indexOf(module.id);
        return {
          ...module,
          zone: zoneId,
          cell: state.solution.zoneCell[zoneId]!,
          orientation: state.board.zones[zoneId]!.requirement,
        };
      }),
    };
    const finished = apply(solved, "pass", {}, 0);
    const view = projectCoopStation(finished, {
      kind: "player",
      userId: "user-0",
      seat: 0,
    });

    expect(view.finished).toBe(true);
    expect(view.turnSeat).toBeNull();
    expect(view.nextFaultRound).toBeNull();
    expect(view.outcome).not.toBeNull();
    expect(view.outcome?.won).toBe(true);
    expect(view.outcome?.solution).toEqual(finished.solution);
    expect(view.outcome?.allClues).toHaveLength(finished.clues.length);
    expect(view.outcome?.zoneResults.every((zone) => zone.correct)).toBe(true);
  });
});
