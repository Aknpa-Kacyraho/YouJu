import type { Viewer } from "../contract";
import {
  colorForSeat,
  countReversiDiscs,
  listReversiLegalMoves,
} from "./rules/actions";
import type { ReversiState, ReversiView } from "./rules/types";

/**
 * 黑白棋没有隐藏信息：棋盘、合法落点与比分都公开。
 * 仍然按 viewer 投影，避免平台层直接暴露完整 state。
 */
export function projectReversi(
  state: ReversiState,
  viewer: Viewer,
): ReversiView {
  if (!state.seatOrder.includes(viewer.seat)) {
    throw new Error("viewer is not a player");
  }

  const currentColor = colorForSeat(state, state.currentSeat);
  const legalMoves =
    state.phase === "playing" && currentColor !== null
      ? listReversiLegalMoves(state.board, currentColor)
      : [];
  const lastMove = state.moves[state.moves.length - 1] ?? null;

  return {
    version: state.version,
    seatOrder: [...state.seatOrder],
    blackSeat: state.blackSeat,
    board: [...state.board],
    currentSeat: state.currentSeat,
    phase: state.phase,
    winnerSeat: state.winnerSeat,
    scores: countReversiDiscs(state.board),
    legalMoves,
    lastMove: lastMove
      ? { ...lastMove, flips: [...lastMove.flips] }
      : null,
    moveCount: state.moves.length,
    lastPassSeat: state.lastPassSeat,
    selfSeat: viewer.seat,
  };
}
