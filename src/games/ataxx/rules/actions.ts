import type {
  ActionContext,
  GameAction,
  GameResult,
  StateChange,
} from "../../contract";
import {
  ATAXX_CELL_COUNT,
  ATAXX_SIZE,
  type AtaxxCell,
  type AtaxxColor,
  type AtaxxLegalMove,
  type AtaxxMove,
  type AtaxxMoveKind,
  type AtaxxScore,
  type AtaxxState,
} from "./types";
import { ATAXX_MAX_MOVES } from "./state";

const NEIGHBOR_STEPS = [-1, 0, 1] as const;

function ok(
  value: StateChange<AtaxxState>,
): GameResult<StateChange<AtaxxState>> {
  return { ok: true, value };
}

function error(code: string, message: string): GameResult<never> {
  return { ok: false, error: { code, message } };
}

export function colorForSeat(
  state: AtaxxState,
  seat: number,
): AtaxxColor | null {
  const index = state.seatOrder.indexOf(seat);
  if (index < 0) return null;
  return (index + 1) as AtaxxColor;
}

export function seatForColor(
  state: AtaxxState,
  color: AtaxxColor,
): number {
  return state.seatOrder[color - 1]!;
}

function countColor(
  board: readonly AtaxxCell[],
  color: AtaxxColor,
): number {
  let count = 0;
  for (const cell of board) if (cell === color) count += 1;
  return count;
}

export function scoreAtaxxState(
  state: AtaxxState,
  board: readonly AtaxxCell[],
): AtaxxScore[] {
  return state.seatOrder.map((seat, index) => {
    const color = (index + 1) as AtaxxColor;
    return { seat, color, count: countColor(board, color) };
  });
}

export function listAtaxxLegalMoves(
  state: AtaxxState,
  board: readonly AtaxxCell[],
  seat: number,
): AtaxxLegalMove[] {
  const color = colorForSeat(state, seat);
  if (color === null) return [];

  const moves: AtaxxLegalMove[] = [];
  for (let from = 0; from < ATAXX_CELL_COUNT; from += 1) {
    if (board[from] !== color) continue;
    const fromRow = Math.floor(from / ATAXX_SIZE);
    const fromColumn = from % ATAXX_SIZE;

    for (let rowStep = -2; rowStep <= 2; rowStep += 1) {
      for (let columnStep = -2; columnStep <= 2; columnStep += 1) {
        if (rowStep === 0 && columnStep === 0) continue;
        const toRow = fromRow + rowStep;
        const toColumn = fromColumn + columnStep;
        if (
          toRow < 0 ||
          toRow >= ATAXX_SIZE ||
          toColumn < 0 ||
          toColumn >= ATAXX_SIZE
        ) {
          continue;
        }
        const to = toRow * ATAXX_SIZE + toColumn;
        if (board[to] !== 0) continue;
        const distance = Math.max(
          Math.abs(rowStep),
          Math.abs(columnStep),
        );
        moves.push({
          from,
          to,
          kind: distance === 1 ? "clone" : "jump",
        });
      }
    }
  }

  return moves;
}

function flipsForDestination(
  board: readonly AtaxxCell[],
  to: number,
  color: AtaxxColor,
): number[] {
  const row = Math.floor(to / ATAXX_SIZE);
  const column = to % ATAXX_SIZE;
  const flips: number[] = [];

  for (const rowStep of NEIGHBOR_STEPS) {
    for (const columnStep of NEIGHBOR_STEPS) {
      if (rowStep === 0 && columnStep === 0) continue;
      const nextRow = row + rowStep;
      const nextColumn = column + columnStep;
      if (
        nextRow < 0 ||
        nextRow >= ATAXX_SIZE ||
        nextColumn < 0 ||
        nextColumn >= ATAXX_SIZE
      ) {
        continue;
      }
      const index = nextRow * ATAXX_SIZE + nextColumn;
      const cell = board[index]!;
      if (cell !== 0 && cell !== color) flips.push(index);
    }
  }

  return flips;
}

function chooseNext(
  state: AtaxxState,
  board: readonly AtaxxCell[],
  afterSeat: number,
): { currentSeat: number; skippedSeats: number[] } | null {
  const order = state.seatOrder;
  const start = order.indexOf(afterSeat);
  const skippedSeats: number[] = [];

  for (let offset = 1; offset <= order.length; offset += 1) {
    const seat = order[(start + offset) % order.length]!;
    const color = colorForSeat(state, seat);
    if (color === null) continue;
    if (countColor(board, color) === 0) continue;
    if (listAtaxxLegalMoves(state, board, seat).length === 0) {
      skippedSeats.push(seat);
      continue;
    }
    return { currentSeat: seat, skippedSeats };
  }

  return null;
}

export function finishAtaxxState(
  state: AtaxxState,
  board: AtaxxCell[],
  moves: AtaxxMove[],
): StateChange<AtaxxState> {
  const scores = scoreAtaxxState(state, board);
  const maxScore = Math.max(...scores.map((score) => score.count));
  const topSeats = scores
    .filter((score) => score.count === maxScore && score.count > 0)
    .map((score) => score.seat);
  const fullDraw = topSeats.length === state.seatOrder.length;
  const winnerSeats =
    topSeats.length === 1 || !fullDraw ? topSeats : [];
  const reason =
    winnerSeats.length === 1
      ? "终局：棋子最多者获胜"
      : fullDraw
        ? "终局：全员棋子数相同，平局"
        : winnerSeats.length > 1
          ? "终局：最高棋子数并列"
          : "终局：平局";

  return {
    state: {
      ...state,
      board,
      phase: "finished",
      winnerSeats,
      moves,
      skippedSeats: [],
    },
    outcome: {
      winnerSeats,
      reason,
      summary: {
        scores: scores.map((score) => ({
          seat: score.seat,
          count: score.count,
        })),
        moveCount: moves.length,
      },
      result: "COMPLETED",
    },
  };
}

export function applyAtaxxMove(
  state: AtaxxState,
  seat: number,
  from: number,
  to: number,
): GameResult<StateChange<AtaxxState>> {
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
    !Number.isInteger(from) ||
    from < 0 ||
    from >= ATAXX_CELL_COUNT ||
    !Number.isInteger(to) ||
    to < 0 ||
    to >= ATAXX_CELL_COUNT
  ) {
    return error("INVALID_MOVE", "移动位置超出棋盘");
  }
  if (from === to) {
    return error("INVALID_MOVE", "起点和终点不能相同");
  }
  if (state.board[from] !== color) {
    return error("INVALID_FROM", "起点不是你的棋子");
  }
  if (state.board[to] !== 0) {
    return error("INVALID_TO", "终点必须是空格");
  }

  const fromRow = Math.floor(from / ATAXX_SIZE);
  const fromColumn = from % ATAXX_SIZE;
  const toRow = Math.floor(to / ATAXX_SIZE);
  const toColumn = to % ATAXX_SIZE;
  const distance = Math.max(
    Math.abs(toRow - fromRow),
    Math.abs(toColumn - fromColumn),
  );
  if (distance !== 1 && distance !== 2) {
    return error("INVALID_MOVE", "只能克隆到相邻格或跳跃两格");
  }

  const kind: AtaxxMoveKind = distance === 1 ? "clone" : "jump";
  const board = [...state.board];
  board[to] = color;
  if (kind === "jump") board[from] = 0;

  const flips = flipsForDestination(board, to, color);
  for (const flip of flips) board[flip] = color;

  const moves = [...state.moves, { seat, from, to, kind, flips }];
  const survivors = state.seatOrder.filter((candidate) => {
    const candidateColor = colorForSeat(state, candidate);
    return (
      candidateColor !== null &&
      countColor(board, candidateColor) > 0
    );
  });

  if (survivors.length <= 1 || moves.length >= ATAXX_MAX_MOVES) {
    return ok(finishAtaxxState(state, board, moves));
  }

  const next = chooseNext(state, board, seat);
  if (next === null) {
    return ok(finishAtaxxState(state, board, moves));
  }

  return ok({
    state: {
      ...state,
      board,
      currentSeat: next.currentSeat,
      moves,
      skippedSeats: next.skippedSeats,
    },
  });
}

export function actAtaxx(
  state: AtaxxState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<AtaxxState>> {
  if (action.type !== "move") {
    return error("INVALID_ACTION_TYPE", "只接受移动行动");
  }

  const from = action.payload.from;
  const to = action.payload.to;
  if (
    typeof from !== "number" ||
    !Number.isInteger(from) ||
    typeof to !== "number" ||
    !Number.isInteger(to)
  ) {
    return error("INVALID_MOVE", "起点和终点必须是整数");
  }

  return applyAtaxxMove(state, ctx.actor.seat, from, to);
}
