import type {
  ActionContext,
  GameAction,
  GameResult,
  StateChange,
} from "../../contract";
import {
  CONNECT_FOUR_CELL_COUNT,
  CONNECT_FOUR_COLUMNS,
  CONNECT_FOUR_ROWS,
  CONNECT_FOUR_WIN_LENGTH,
  type ConnectFourCell,
  type ConnectFourState,
} from "./types";

const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
] as const;

function ok(
  value: StateChange<ConnectFourState>,
): GameResult<StateChange<ConnectFourState>> {
  return { ok: true, value };
}

function error(code: string, message: string): GameResult<never> {
  return { ok: false, error: { code, message } };
}

function colorForSeat(
  state: ConnectFourState,
  seat: number,
): ConnectFourCell | null {
  const index = state.seatOrder.indexOf(seat);
  if (index === 0) return 1;
  if (index === 1) return 2;
  return null;
}

function findDropRow(
  board: readonly ConnectFourCell[],
  column: number,
): number | null {
  for (let row = CONNECT_FOUR_ROWS - 1; row >= 0; row -= 1) {
    if (board[row * CONNECT_FOUR_COLUMNS + column] === 0) return row;
  }
  return null;
}

function findWinningCells(
  board: readonly ConnectFourCell[],
  index: number,
  color: ConnectFourCell,
): number[] {
  const row = Math.floor(index / CONNECT_FOUR_COLUMNS);
  const column = index % CONNECT_FOUR_COLUMNS;

  for (const [rowStep, columnStep] of DIRECTIONS) {
    const cells = [index];

    for (const sign of [-1, 1] as const) {
      let nextRow = row + rowStep * sign;
      let nextColumn = column + columnStep * sign;

      while (
        nextRow >= 0 &&
        nextRow < CONNECT_FOUR_ROWS &&
        nextColumn >= 0 &&
        nextColumn < CONNECT_FOUR_COLUMNS
      ) {
        const candidate = nextRow * CONNECT_FOUR_COLUMNS + nextColumn;
        if (board[candidate] !== color) break;
        cells.push(candidate);
        nextRow += rowStep * sign;
        nextColumn += columnStep * sign;
      }
    }

    if (cells.length >= CONNECT_FOUR_WIN_LENGTH) {
      return cells.sort((left, right) => left - right);
    }
  }

  return [];
}

export function dropConnectFourDisc(
  state: ConnectFourState,
  seat: number,
  column: number,
): GameResult<StateChange<ConnectFourState>> {
  if (state.phase === "finished") {
    return error("FINISHED", "对局已结束");
  }
  if (state.currentSeat !== seat) {
    return error("NOT_YOUR_TURN", "还没轮到你");
  }
  if (
    !Number.isInteger(column) ||
    column < 0 ||
    column >= CONNECT_FOUR_COLUMNS
  ) {
    return error("INVALID_COLUMN", "列号超出棋盘");
  }

  const color = colorForSeat(state, seat);
  if (color === null) {
    return error("INVALID_PLAYER", "你不是该对局玩家");
  }

  const row = findDropRow(state.board, column);
  if (row === null) {
    return error("COLUMN_FULL", "这一列已经满了");
  }

  const index = row * CONNECT_FOUR_COLUMNS + column;
  const board = [...state.board];
  board[index] = color;
  const moves = [...state.moves, { seat, column, row }];
  const winningCells = findWinningCells(board, index, color);

  if (winningCells.length >= CONNECT_FOUR_WIN_LENGTH) {
    const colorName = color === 1 ? "红方" : "黄方";
    return ok({
      state: {
        ...state,
        board,
        phase: "finished",
        winnerSeat: seat,
        winningCells,
        moves,
      },
      outcome: {
        winnerSeats: [seat],
        reason: `${colorName}四子连线，获胜`,
        summary: {
          winnerSeat: seat,
          winningCells: [...winningCells],
          moveCount: moves.length,
        },
        result: "COMPLETED",
      },
    });
  }

  if (moves.length >= CONNECT_FOUR_CELL_COUNT) {
    return ok({
      state: {
        ...state,
        board,
        phase: "finished",
        winnerSeat: null,
        winningCells: [],
        moves,
      },
      outcome: {
        winnerSeats: [],
        reason: "棋盘已满，平局",
        summary: { moveCount: moves.length },
        result: "COMPLETED",
      },
    });
  }

  const seatIndex = state.seatOrder.indexOf(seat);
  const currentSeat = state.seatOrder[(seatIndex + 1) % 2]!;

  return ok({
    state: {
      ...state,
      board,
      currentSeat,
      moves,
    },
  });
}

export function actConnectFour(
  state: ConnectFourState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<ConnectFourState>> {
  if (action.type !== "drop") {
    return error("INVALID_ACTION_TYPE", "只接受落子行动");
  }

  const column = action.payload.column;
  if (typeof column !== "number" || !Number.isInteger(column)) {
    return error("INVALID_COLUMN", "列号必须是整数");
  }

  return dropConnectFourDisc(state, ctx.actor.seat, column);
}
