import { describe, expect, it } from "vitest";
import {
  colorForSeat,
  finishReversiState,
  listReversiLegalMoves,
  placeReversiDisc,
} from "@/games/reversi/rules/actions";
import { createReversiState } from "@/games/reversi/rules/state";
import type {
  ReversiCell,
  ReversiState,
} from "@/games/reversi/rules/types";
import { projectReversi } from "@/games/reversi/projection";

const PLAYERS = [
  { userId: "reversi-user-0", seat: 0, displayName: "玩家 0" },
  { userId: "reversi-user-1", seat: 1, displayName: "玩家 1" },
];

function base(seed = "reversi-test"): ReversiState {
  return createReversiState(PLAYERS, seed);
}

function play(state: ReversiState, index: number): ReversiState {
  const result = placeReversiDisc(state, state.currentSeat, index);
  if (!result.ok) throw new Error(result.error.code);
  return result.value.state;
}

function boardFromCells(
  cells: Array<[number, ReversiCell]>,
): ReversiCell[] {
  const board = Array<ReversiCell>(64).fill(0);
  for (const [index, cell] of cells) board[index] = cell;
  return board;
}

describe("reversi setup", () => {
  it("creates the standard center layout and four legal opening moves", () => {
    const state = base();
    expect(state.version).toBe(1);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(state.board).toHaveLength(64);
    expect(state.board.filter((cell) => cell === 1)).toHaveLength(2);
    expect(state.board.filter((cell) => cell === 2)).toHaveLength(2);
    expect(state.board[27]).toBe(2);
    expect(state.board[28]).toBe(1);
    expect(state.board[35]).toBe(1);
    expect(state.board[36]).toBe(2);
    expect(state.currentSeat).toBe(state.blackSeat);
    expect(state.phase).toBe("playing");

    const legal = listReversiLegalMoves(state.board, 1);
    expect(legal).toEqual([19, 26, 37, 44]);
  });

  it("is deterministic for the same seed", () => {
    expect(base("same").blackSeat).toBe(base("same").blackSeat);
  });

  it("rejects invalid player counts and duplicate seats", () => {
    expect(() => createReversiState([PLAYERS[0]!], "seed")).toThrow();
    expect(() =>
      createReversiState(
        [
          { userId: "a", seat: 0, displayName: "A" },
          { userId: "b", seat: 0, displayName: "B" },
        ],
        "seed",
      ),
    ).toThrow();
  });
});

describe("reversi actions", () => {
  it("rejects out-of-turn, occupied and non-flipping moves", () => {
    const state = base();
    const otherSeat = state.seatOrder.find(
      (seat) => seat !== state.currentSeat,
    )!;

    const outOfTurn = placeReversiDisc(state, otherSeat, 19);
    expect(outOfTurn.ok).toBe(false);
    if (!outOfTurn.ok) expect(outOfTurn.error.code).toBe("NOT_YOUR_TURN");

    const occupied = placeReversiDisc(state, state.currentSeat, 27);
    expect(occupied.ok).toBe(false);
    if (!occupied.ok) expect(occupied.error.code).toBe("INVALID_CELL");

    const illegal = placeReversiDisc(state, state.currentSeat, 0);
    expect(illegal.ok).toBe(false);
    if (!illegal.ok) expect(illegal.error.code).toBe("ILLEGAL_MOVE");

    expect(placeReversiDisc(state, state.currentSeat, -1).ok).toBe(false);
    expect(placeReversiDisc(state, state.currentSeat, 64).ok).toBe(false);
  });

  it("places a disc and flips the caught line", () => {
    const state = base();
    const next = play(state, 19);
    const blackColor = state.currentSeat === state.blackSeat ? 1 : 2;

    expect(next.board[19]).toBe(blackColor);
    expect(next.board[27]).toBe(blackColor);
    expect(next.moves).toHaveLength(1);
    expect(next.moves[0]?.flips).toEqual([27]);
    expect(next.currentSeat).not.toBe(state.currentSeat);
    expect(next.phase).toBe("playing");
  });

  it("flips in all eight directions at once", () => {
    const state = base();
    const blackColor = 1;
    const board = boardFromCells([
      [18, 2], [19, 2], [20, 2],
      [26, 2], [28, 2],
      [34, 2], [35, 2], [36, 2],
      [9, 1], [11, 1], [13, 1],
      [25, 1], [29, 1],
      [41, 1], [43, 1], [45, 1],
    ]);
    const custom: ReversiState = {
      ...state,
      board,
      currentSeat: state.blackSeat,
      phase: "playing",
      winnerSeat: null,
      moves: [],
      lastPassSeat: null,
    };

    const result = placeReversiDisc(custom, custom.currentSeat, 27);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const move = result.value.state.moves[0]!;
    expect(move.flips.sort((a, b) => a - b)).toEqual([
      18, 19, 20, 26, 28, 34, 35, 36,
    ]);
    for (const index of move.flips) {
      expect(result.value.state.board[index]).toBe(blackColor);
    }
    expect(result.value.state.board[27]).toBe(blackColor);
  });

  it("auto-passes when the opponent has no legal move", () => {
    let found: ReversiState | null = null;

    for (let game = 0; game < 20 && !found; game += 1) {
      let state = base(`pass-search-${game}`);
      for (let step = 0; step < 60 && state.phase === "playing"; step += 1) {
        const color = colorForSeat(state, state.currentSeat);
        if (color === null) break;
        const moves = listReversiLegalMoves(state.board, color);
        if (moves.length === 0) break;

        for (const index of moves) {
          const result = placeReversiDisc(state, state.currentSeat, index);
          if (result.ok && result.value.state.lastPassSeat !== null) {
            found = result.value.state;
            break;
          }
        }

        const result = placeReversiDisc(state, state.currentSeat, moves[0]!);
        if (!result.ok) break;
        state = result.value.state;
      }
    }

    expect(found).not.toBeNull();
    expect(found?.lastPassSeat).not.toBe(found?.currentSeat);
  });

  it("finishes with a winner or a draw and counts discs", () => {
    const state = base();
    const blackBoard = Array<ReversiCell>(64).fill(1);
    const blackWin = finishReversiState(state, blackBoard, []);
    expect(blackWin.state.phase).toBe("finished");
    expect(blackWin.state.winnerSeat).toBe(state.blackSeat);
    expect(blackWin.outcome?.winnerSeats).toEqual([state.blackSeat]);
    expect(blackWin.outcome?.reason).toContain("黑方获胜");

    const drawBoard = Array<ReversiCell>(64).fill(1);
    for (let index = 32; index < 64; index += 1) drawBoard[index] = 2;
    const draw = finishReversiState(state, drawBoard, []);
    expect(draw.state.phase).toBe("finished");
    expect(draw.state.winnerSeat).toBeNull();
    expect(draw.outcome?.winnerSeats).toEqual([]);
    expect(draw.outcome?.reason).toContain("平局");
  });
});

describe("reversi projection", () => {
  it("returns the public board, scores and legal moves", () => {
    const state = base();
    const view = projectReversi(state, {
      kind: "player",
      userId: "reversi-user-0",
      seat: 0,
    });

    expect(view.selfSeat).toBe(0);
    expect(view.board).toEqual(state.board);
    expect(view.scores).toEqual({ black: 2, white: 2 });
    expect(view.legalMoves).toHaveLength(4);
    expect(view.moveCount).toBe(0);

    view.board[0] = 1;
    expect(state.board[0]).toBe(0);
  });

  it("rejects a viewer who is not a player", () => {
    expect(() =>
      projectReversi(base(), {
        kind: "player",
        userId: "outsider",
        seat: 9,
      }),
    ).toThrow();
  });
});

describe("reversi simulation", () => {
  it("finishes 100 deterministic games", () => {
    for (let game = 0; game < 100; game += 1) {
      let state = base(`reversi-simulation-${game}`);
      for (let step = 0; step < 60 && state.phase === "playing"; step += 1) {
        const color = colorForSeat(state, state.currentSeat);
        if (color === null) break;
        const moves = listReversiLegalMoves(state.board, color);
        expect(moves.length).toBeGreaterThan(0);
        state = play(state, moves[0]!);
      }
      expect(state.phase).toBe("finished");
      expect(() => JSON.stringify(state)).not.toThrow();
    }
  });
});
