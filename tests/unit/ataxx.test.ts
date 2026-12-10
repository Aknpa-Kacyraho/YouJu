import { describe, expect, it } from "vitest";
import {
  applyAtaxxMove,
  colorForSeat,
  finishAtaxxState,
  listAtaxxLegalMoves,
} from "@/games/ataxx/rules/actions";
import { createAtaxxState } from "@/games/ataxx/rules/state";
import type {
  AtaxxCell,
  AtaxxState,
} from "@/games/ataxx/rules/types";
import { projectAtaxx } from "@/games/ataxx/projection";

function players(count: number) {
  return Array.from({ length: count }, (_, seat) => ({
    userId: `ataxx-user-${seat}`,
    seat,
    displayName: `玩家 ${seat}`,
  }));
}

function base(count = 2, seed = "ataxx-test"): AtaxxState {
  return createAtaxxState(players(count), seed);
}

function play(state: AtaxxState, from: number, to: number): AtaxxState {
  const result = applyAtaxxMove(state, state.currentSeat, from, to);
  if (!result.ok) throw new Error(result.error.code);
  return result.value.state;
}

function firstTurn(state: AtaxxState): AtaxxState {
  return { ...state, currentSeat: state.seatOrder[0]! };
}

function emptyBoard(): AtaxxCell[] {
  return Array<AtaxxCell>(49).fill(0);
}

describe("ataxx setup", () => {
  it("starts 2 players on opposite corners", () => {
    const state = base(2);
    expect(state.seatOrder).toEqual([0, 1]);
    expect(state.board).toHaveLength(49);
    expect(state.board[0]).toBe(1);
    expect(state.board[48]).toBe(2);
    expect(state.board[6]).toBe(0);
    expect(state.board[42]).toBe(0);
    expect(state.currentSeat).toBe(0);
    expect(state.phase).toBe("playing");
    expect(
      listAtaxxLegalMoves(state, state.board, state.currentSeat).length,
    ).toBeGreaterThan(0);
  });

  it("starts 3 and 4 players on three/four corners", () => {
    const three = base(3);
    expect(three.board[0]).toBe(1);
    expect(three.board[6]).toBe(2);
    expect(three.board[42]).toBe(3);
    expect(three.board[48]).toBe(0);

    const four = base(4);
    expect(four.board[0]).toBe(1);
    expect(four.board[6]).toBe(2);
    expect(four.board[42]).toBe(3);
    expect(four.board[48]).toBe(4);
  });

  it("rejects invalid player counts and duplicate seats", () => {
    expect(() => createAtaxxState(players(1), "seed")).toThrow();
    expect(() => createAtaxxState(players(5), "seed")).toThrow();
    expect(() =>
      createAtaxxState(
        [
          { userId: "a", seat: 0, displayName: "A" },
          { userId: "b", seat: 0, displayName: "B" },
        ],
        "seed",
      ),
    ).toThrow();
  });
});

describe("ataxx moves", () => {
  it("clones to an adjacent empty cell and keeps the source", () => {
    const state = firstTurn(base(2));
    const color = colorForSeat(state, state.currentSeat);
    const next = play(state, 0, 1);
    expect(next.board[0]).toBe(color);
    expect(next.board[1]).toBe(color);
    expect(next.moves[0]?.kind).toBe("clone");
    expect(next.moves[0]?.flips).toEqual([]);
  });

  it("jumps two cells and moves the source", () => {
    const state = firstTurn(base(2));
    const color = colorForSeat(state, state.currentSeat);
    const next = play(state, 0, 14);
    expect(next.board[0]).toBe(0);
    expect(next.board[14]).toBe(color);
    expect(next.moves[0]?.kind).toBe("jump");
  });

  it("rejects illegal distance, occupied cells and wrong source", () => {
    const state = firstTurn(base(2));
    expect(() => play(state, 0, 10)).toThrow("INVALID_MOVE");
    expect(() => play(state, 0, 48)).toThrow("INVALID_TO");
    expect(() => play(state, 1, 2)).toThrow("INVALID_FROM");
    expect(() => play(state, 0, 0)).toThrow("INVALID_MOVE");
  });

  it("flips all eight neighbors, without chain flips", () => {
    const state = base(2);
    const board = emptyBoard();
    board[8] = 1;
    board[24] = 0;
    for (const index of [16, 17, 18, 23, 25, 30, 31, 32]) {
      board[index] = 2;
    }
    const custom: AtaxxState = {
      ...state,
      board,
      currentSeat: state.seatOrder[0]!,
      moves: [],
      skippedSeats: [],
    };

    const result = applyAtaxxMove(custom, custom.currentSeat, 8, 24);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.moves[0]?.flips.sort((a, b) => a - b)).toEqual(
      [16, 17, 18, 23, 25, 30, 31, 32],
    );
    for (const index of [16, 17, 18, 23, 25, 30, 31, 32]) {
      expect(result.value.state.board[index]).toBe(1);
    }
    expect(result.value.state.board[8]).toBe(0);
    expect(result.value.state.board[24]).toBe(1);
  });

  it("eliminates a player whose last piece is flipped", () => {
    const state = base(2);
    const board = emptyBoard();
    board[0] = 1;
    board[8] = 2;
    const custom: AtaxxState = {
      ...state,
      board,
      currentSeat: state.seatOrder[0]!,
      moves: [],
      skippedSeats: [],
    };

    const result = applyAtaxxMove(custom, custom.currentSeat, 0, 15);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.phase).toBe("finished");
    expect(result.value.state.winnerSeats).toEqual([state.seatOrder[0]]);
    expect(result.value.outcome?.winnerSeats).toEqual([
      state.seatOrder[0],
    ]);
  });

  it("finishes with a winner or a draw by piece count", () => {
    const state = base(2);
    const winBoard = emptyBoard();
    for (let index = 0; index < 25; index += 1) winBoard[index] = 1;
    for (let index = 25; index < 49; index += 1) winBoard[index] = 2;
    const win = finishAtaxxState(state, winBoard, []);
    expect(win.state.phase).toBe("finished");
    expect(win.state.winnerSeats).toEqual([state.seatOrder[0]]);
    expect(win.outcome?.winnerSeats).toEqual([state.seatOrder[0]]);

    const drawBoard = emptyBoard();
    for (let index = 0; index < 24; index += 1) drawBoard[index] = 1;
    for (let index = 24; index < 48; index += 1) drawBoard[index] = 2;
    const draw = finishAtaxxState(state, drawBoard, []);
    expect(draw.state.phase).toBe("finished");
    expect(draw.state.winnerSeats).toEqual([]);
    expect(draw.outcome?.winnerSeats).toEqual([]);
    expect(draw.outcome?.reason).toContain("平局");
  });

  it("keeps a partial top tie as co-winners instead of a full draw", () => {
    const state = base(4);
    const board = emptyBoard();
    for (let index = 0; index < 10; index += 1) board[index] = 1;
    for (let index = 10; index < 20; index += 1) board[index] = 2;
    for (let index = 20; index < 25; index += 1) board[index] = 3;
    for (let index = 25; index < 30; index += 1) board[index] = 4;

    const result = finishAtaxxState(state, board, []);
    expect(result.state.phase).toBe("finished");
    expect(result.state.winnerSeats).toEqual([0, 1]);
    expect(result.outcome?.winnerSeats).toEqual([0, 1]);
    expect(result.outcome?.reason).toContain("并列");
  });

  it("auto-skips a player with pieces but no legal move", () => {
    const state = base(2);
    const board = emptyBoard();
    // 金方棋子把红方角位 0 周围两圈全部堵住。
    board[0] = 2;
    for (const index of [1, 2, 7, 8, 9, 14, 15, 16]) {
      board[index] = 1;
    }
    board[25] = 1;
    const custom: AtaxxState = {
      ...state,
      board,
      currentSeat: state.seatOrder[0]!,
      moves: [],
      skippedSeats: [],
    };

    const result = applyAtaxxMove(custom, custom.currentSeat, 25, 39);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.state.phase).toBe("playing");
    expect(result.value.state.currentSeat).toBe(state.seatOrder[0]);
    expect(result.value.state.skippedSeats).toEqual([state.seatOrder[1]]);
  });
});

describe("ataxx projection", () => {
  it("returns the public board, scores and legal moves", () => {
    const state = base(4);
    const view = projectAtaxx(state, {
      kind: "player",
      userId: "ataxx-user-0",
      seat: 0,
    });

    expect(view.selfSeat).toBe(0);
    expect(view.board).toEqual(state.board);
    expect(view.scores).toHaveLength(4);
    expect(view.scores.map((score) => score.count)).toEqual([1, 1, 1, 1]);
    expect(view.legalMoves.length).toBeGreaterThan(0);
    expect(view.moveCount).toBe(0);

    view.board[0] = 0;
    expect(state.board[0]).toBe(1);
  });

  it("rejects a viewer who is not a player", () => {
    expect(() =>
      projectAtaxx(base(2), {
        kind: "player",
        userId: "outsider",
        seat: 9,
      }),
    ).toThrow();
  });
});

describe("ataxx simulation", () => {
  it("finishes 100 deterministic games with 2-4 players", () => {
    for (let game = 0; game < 100; game += 1) {
      const count = 2 + (game % 3);
      let state = base(count, `ataxx-simulation-${game}`);
      for (let step = 0; step < 120 && state.phase === "playing"; step += 1) {
        const moves = listAtaxxLegalMoves(
          state,
          state.board,
          state.currentSeat,
        );
        if (moves.length === 0) break;
        state = play(state, moves[0]!.from, moves[0]!.to);
      }
      expect(state.phase).toBe("finished");
      expect(() => JSON.stringify(state)).not.toThrow();
    }
  });
});
