import type { Viewer } from "../contract";
import {
  listAtaxxLegalMoves,
  scoreAtaxxState,
} from "./rules/actions";
import type { AtaxxState, AtaxxView } from "./rules/types";

/**
 * 翻色棋没有隐藏信息：棋盘、比分和合法移动都公开。
 * 仍然按 viewer 投影，避免平台层直接暴露完整 state。
 */
export function projectAtaxx(
  state: AtaxxState,
  viewer: Viewer,
): AtaxxView {
  if (!state.seatOrder.includes(viewer.seat)) {
    throw new Error("viewer is not a player");
  }

  const legalMoves =
    state.phase === "playing"
      ? listAtaxxLegalMoves(state, state.board, state.currentSeat)
      : [];
  const lastMove = state.moves[state.moves.length - 1] ?? null;

  return {
    version: state.version,
    seatOrder: [...state.seatOrder],
    board: [...state.board],
    currentSeat: state.currentSeat,
    phase: state.phase,
    winnerSeats: [...state.winnerSeats],
    scores: scoreAtaxxState(state, state.board),
    legalMoves,
    lastMove: lastMove
      ? { ...lastMove, flips: [...lastMove.flips] }
      : null,
    moveCount: state.moves.length,
    skippedSeats: [...state.skippedSeats],
    selfSeat: viewer.seat,
  };
}
