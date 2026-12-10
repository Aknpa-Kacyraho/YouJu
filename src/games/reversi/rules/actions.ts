import type {
  ActionContext,
  GameAction,
  GameResult,
  StateChange,
} from "../../contract";
import {
  REVERSI_CELL_COUNT,
  REVERSI_SIZE,
  type ReversiCell,
  type ReversiColor,
  type ReversiMove,
  type ReversiState,
} from "./types";

const DIRECTIONS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const;

function ok(
  value: StateChange<ReversiState>,
): GameResult<StateChange<ReversiState>> {
  return { ok: true, value };
}

function error(code: string, message: string): GameResult<never> {
  return { ok: false, error: { code, message } };
}

export function colorForSeat(
  state: ReversiState,
  seat: number,
): ReversiColor | null {
  if (!state.seatOrder.includes(seat)) return null;
  return seat === state.blackSeat ? 1 : 2;
}

export function seatForColor(
  state: ReversiState,
  color: ReversiColor,
): number {
  if (color === 1) return state.blackSeat;
  return state.seatOrder.find((seat) => seat !== state.blackSeat)!;
}

export function countReversiDiscs(
  board: readonly ReversiCell[],
): { black: number; white: number } {
  let black = 0;
  let white = 0;
  for (const cell of board) {
    if (cell === 1) black += 1;
    else if (cell === 2) white += 1;
  }
  return { black, white };
}

/**
 * 返回在 index 落 color 会翻转的所有对方棋子。
 * 只翻转被己方棋子夹住的连续对方棋子；八个方向都要检查。
 */
export function collectReversiFlips(
  board: readonly ReversiCell[],
  index: number,
  color: ReversiColor,
): number[] {
  if (board[index] !== 0) return [];

  const row = Math.floor(index / REVERSI_SIZE);
  const column = index % REVERSI_SIZE;
  const flips: number[] = [];

  for (const [rowStep, columnStep] of DIRECTIONS) {
    const line: number[] = [];
    let nextRow = row + rowStep;
    let nextColumn = column + columnStep;

    while (
      nextRow >= 0 &&
      nextRow < REVERSI_SIZE &&
      nextColumn >= 0 &&
      nextColumn < REVERSI_SIZE
    ) {
      const candidate = nextRow * REVERSI_SIZE + nextColumn;
      const cell = board[candidate]!;

      if (cell === 0) break;
      if (cell === color) {
        if (line.length > 0) flips.push(...line);
        break;
      }

      line.push(candidate);
      nextRow += rowStep;
      nextColumn += columnStep;
    }
  }

  return flips;
}

export function listReversiLegalMoves(
  board: readonly ReversiCell[],
  color: ReversiColor,
): number[] {
  const moves: number[] = [];
  for (let index = 0; index < REVERSI_CELL_COUNT; index += 1) {
    if (board[index] !== 0) continue;
    if (collectReversiFlips(board, index, color).length > 0) {
      moves.push(index);
    }
  }
  return moves;
}

export function finishReversiState(
  state: ReversiState,
  board: ReversiCell[],
  moves: ReversiMove[],
): StateChange<ReversiState> {
  const scores = countReversiDiscs(board);
  const winnerSeat =
    scores.black === scores.white
      ? null
      : scores.black > scores.white
        ? state.blackSeat
        : seatForColor(state, 2);
  const reason =
    scores.black === scores.white
      ? `黑方 ${scores.black} : ${scores.white} 白方，平局`
      : scores.black > scores.white
        ? `黑方 ${scores.black} : ${scores.white} 白方，黑方获胜`
        : `黑方 ${scores.black} : ${scores.white} 白方，白方获胜`;

  return {
    state: {
      ...state,
      board,
      phase: "finished",
      winnerSeat,
      moves,
      lastPassSeat: null,
    },
    outcome: {
      winnerSeats: winnerSeat === null ? [] : [winnerSeat],
      reason,
      summary: {
        black: scores.black,
        white: scores.white,
        moveCount: moves.length,
      },
      result: "COMPLETED",
    },
  };
}

export function placeReversiDisc(
  state: ReversiState,
  seat: number,
  index: number,
): GameResult<StateChange<ReversiState>> {
  if (state.phase === "finished") {
    return error("FINISHED", "对局已结束");
  }
  if (state.currentSeat !== seat) {
    return error("NOT_YOUR_TURN", "还没轮到你");
  }

  const color = colorForSeat(state, seat);
  if (color === null) {
    return error("INVALID_PLAYER", "你不是该对局玩家");
  }
  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= REVERSI_CELL_COUNT
  ) {
    return error("INVALID_CELL", "落子位置超出棋盘");
  }
  if (state.board[index] !== 0) {
    return error("INVALID_CELL", "这个位置已经有棋子");
  }

  const flips = collectReversiFlips(state.board, index, color);
  if (flips.length === 0) {
    return error("ILLEGAL_MOVE", "这里不能翻转任何对方棋子");
  }

  const board = [...state.board];
  board[index] = color;
  for (const flip of flips) board[flip] = color;
  const moves = [...state.moves, { seat, index, flips: [...flips] }];

  const otherColor = color === 1 ? 2 : 1;
  const otherSeat = seatForColor(state, otherColor);
  const otherMoves = listReversiLegalMoves(board, otherColor);

  if (otherMoves.length > 0) {
    return ok({
      state: {
        ...state,
        board,
        currentSeat: otherSeat,
        moves,
        lastPassSeat: null,
      },
    });
  }

  const currentMoves = listReversiLegalMoves(board, color);
  if (currentMoves.length > 0) {
    // 对手无子可下，自动跳过；当前玩家继续落子。
    return ok({
      state: {
        ...state,
        board,
        currentSeat: seat,
        moves,
        lastPassSeat: otherSeat,
      },
    });
  }

  return ok(finishReversiState(state, board, moves));
}

export function actReversi(
  state: ReversiState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<ReversiState>> {
  if (action.type !== "place") {
    return error("INVALID_ACTION_TYPE", "只接受落子行动");
  }

  const index = action.payload.index;
  if (typeof index !== "number" || !Number.isInteger(index)) {
    return error("INVALID_CELL", "落子位置必须是整数");
  }

  return placeReversiDisc(state, ctx.actor.seat, index);
}
