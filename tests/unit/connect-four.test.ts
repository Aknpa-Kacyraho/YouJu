import { describe, expect, it } from "vitest";
import {
  dropConnectFourDisc,
} from "@/games/connect-four/rules/actions";
import {
  createConnectFourState,
} from "@/games/connect-four/rules/state";
import type {
  ConnectFourCell,
  ConnectFourState,
} from "@/games/connect-four/rules/types";
import { projectConnectFour } from "@/games/connect-four/projection";

const PLAYERS = [
  { userId: "connect-user-0", seat: 0, displayName: "红方玩家" },
  { userId: "connect-user-1", seat: 1, displayName: "黄方玩家" },
];

function base(seed = "connect-four-test"): ConnectFourState {
  return createConnectFourState(PLAYERS, seed);
}

function playColumn(
  state: ConnectFourState,
  column: number,
): ConnectFourState {
  const result = dropConnectFourDisc(state, state.currentSeat, column);
  if (!result.ok) throw new Error(result.error.code);
  return result.value.state;
}

describe("connect four setup", () => {
  it("creates a 7x6 empty board with two players", () => {
    const state = base();
    expect(state.version).toBe(1);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(state.board).toHaveLength(42);
    expect(state.board.every((cell) => cell === 0)).toBe(true);
    expect(state.phase).toBe("playing");
    expect(state.moves).toEqual([]);
    expect(state.seatOrder).toContain(state.currentSeat);
  });

  it("is deterministic for the same seed", () => {
    expect(base("same-seed").currentSeat).toBe(base("same-seed").currentSeat);
  });

  it("rejects invalid player counts and duplicate seats", () => {
    expect(() => createConnectFourState([PLAYERS[0]!], "seed")).toThrow();
    expect(() =>
      createConnectFourState(
        [
          { userId: "a", seat: 0, displayName: "A" },
          { userId: "b", seat: 0, displayName: "B" },
        ],
        "seed",
      ),
    ).toThrow();
  });
});

describe("connect four actions", () => {
  it("rejects a move out of turn", () => {
    const state = base();
    const otherSeat = state.seatOrder.find(
      (seat) => seat !== state.currentSeat,
    )!;
    const result = dropConnectFourDisc(state, otherSeat, 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("NOT_YOUR_TURN");
  });

  it("drops to the lowest empty cell and alternates turns", () => {
    const state = base();
    const firstSeat = state.currentSeat;
    const secondSeat = state.seatOrder.find((seat) => seat !== firstSeat)!;

    const first = playColumn(state, 0);
    expect(first.board[35]).toBe(firstSeat === 0 ? 1 : 2);
    expect(first.currentSeat).toBe(secondSeat);

    const second = playColumn(first, 0);
    expect(second.board[28]).toBe(secondSeat === 0 ? 1 : 2);
    expect(second.currentSeat).toBe(firstSeat);
  });

  it("rejects invalid and full columns", () => {
    const state = base();
    expect(dropConnectFourDisc(state, state.currentSeat, -1).ok).toBe(false);
    expect(dropConnectFourDisc(state, state.currentSeat, 7).ok).toBe(false);

    let filled = state;
    for (let index = 0; index < 6; index += 1) {
      filled = playColumn(filled, 0);
    }
    const result = dropConnectFourDisc(filled, filled.currentSeat, 0);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("COLUMN_FULL");
  });

  it("detects a horizontal win", () => {
    let state = base();
    const firstSeat = state.currentSeat;
    const secondSeat = state.seatOrder.find((seat) => seat !== firstSeat)!;

    for (const column of [0, 6, 1, 6, 2, 6, 3]) {
      state = playColumn(state, column);
    }

    expect(state.phase).toBe("finished");
    expect(state.winnerSeat).toBe(firstSeat);
    expect(state.winningCells).toHaveLength(4);
    expect(state.winningCells).toEqual(
      expect.arrayContaining([35, 36, 37, 38]),
    );
    expect(secondSeat).not.toBe(firstSeat);
  });

  it("detects a vertical win", () => {
    let state = base();
    const firstSeat = state.currentSeat;

    for (const column of [0, 6, 0, 6, 0, 6, 0]) {
      state = playColumn(state, column);
    }

    expect(state.phase).toBe("finished");
    expect(state.winnerSeat).toBe(firstSeat);
    expect(state.winningCells).toEqual(
      expect.arrayContaining([35, 28, 21, 14]),
    );
  });

  it("detects a diagonal win", () => {
    let state = base();
    const firstSeat = state.currentSeat;

    for (const column of [0, 1, 1, 6, 2, 2, 2, 6, 3, 3, 3, 6, 3]) {
      state = playColumn(state, column);
    }

    expect(state.phase).toBe("finished");
    expect(state.winnerSeat).toBe(firstSeat);
    expect(state.winningCells).toEqual(
      expect.arrayContaining([35, 29, 23, 17]),
    );
  });

  it("ends in a draw when the board is full without four in a row", () => {
    const state = base();
    const pattern = [
      0, 1, 1, 0, 1, 1, 1,
      1, 1, 0, 0, 1, 0, 0,
      1, 1, 1, 0, 0, 1, 0,
      1, 0, 1, 1, 1, 0, 1,
      0, 0, 1, 0, 0, 0, 1,
      0, 0, 1, 1, 0, 0, 0,
    ];
    const board = pattern.map((cell) => (cell === 0 ? 1 : 2)) as ConnectFourCell[];
    board[0] = 0;

    const drawState: ConnectFourState = {
      ...state,
      board,
      currentSeat: state.seatOrder[0]!,
      phase: "playing",
      winnerSeat: null,
      winningCells: [],
      moves: Array.from({ length: 41 }, (_, index) => ({
        seat: state.seatOrder[index % 2]!,
        column: 0,
        row: 5,
      })),
    };

    const result = dropConnectFourDisc(
      drawState,
      drawState.currentSeat,
      0,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.phase).toBe("finished");
    expect(result.value.state.winnerSeat).toBeNull();
    expect(result.value.outcome?.winnerSeats).toEqual([]);
    expect(result.value.outcome?.result).toBe("COMPLETED");
    expect(result.value.outcome?.reason).toContain("平局");
  });
});

describe("connect four projection", () => {
  it("returns a public board and the viewer seat", () => {
    const state = playColumn(base(), 3);
    const view = projectConnectFour(state, {
      kind: "player",
      userId: "connect-user-0",
      seat: 0,
    });

    expect(view.selfSeat).toBe(0);
    expect(view.board).toEqual(state.board);
    expect(view.moves).toHaveLength(1);
    expect(view.moveCount).toBe(1);

    view.board[0] = 2;
    expect(state.board[0]).toBe(0);
  });

  it("rejects a viewer who is not a player", () => {
    expect(() =>
      projectConnectFour(base(), {
        kind: "player",
        userId: "outsider",
        seat: 9,
      }),
    ).toThrow();
  });
});

describe("connect four simulation", () => {
  it("finishes 100 deterministic games", () => {
    for (let gameIndex = 0; gameIndex < 100; gameIndex += 1) {
      let state = base(`simulation-${gameIndex}`);
      for (let move = 0; move < 42; move += 1) {
        if (state.phase === "finished") break;
        const column = [0, 1, 2, 3, 4, 5, 6].find(
          (candidate) => state.board[candidate] === 0,
        );
        expect(column).toBeDefined();
        state = playColumn(state, column!);
      }
      expect(state.phase).toBe("finished");
      expect(() => JSON.stringify(state)).not.toThrow();
    }
  });
});
