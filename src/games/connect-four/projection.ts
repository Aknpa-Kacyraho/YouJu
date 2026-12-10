import type { Viewer } from "../contract";
import type { ConnectFourState, ConnectFourView } from "./rules/types";

/**
 * 四子棋没有隐藏信息：棋盘、轮次与胜负都公开。
 * 仍然按 viewer 投影，避免平台层直接暴露完整 state。
 */
export function projectConnectFour(
  state: ConnectFourState,
  viewer: Viewer,
): ConnectFourView {
  if (!state.seatOrder.includes(viewer.seat)) {
    throw new Error("viewer is not a player");
  }

  return {
    version: state.version,
    seatOrder: [...state.seatOrder],
    board: [...state.board],
    currentSeat: state.currentSeat,
    phase: state.phase,
    winnerSeat: state.winnerSeat,
    winningCells: [...state.winningCells],
    moves: state.moves.map((move) => ({ ...move })),
    selfSeat: viewer.seat,
    moveCount: state.moves.length,
  };
}
