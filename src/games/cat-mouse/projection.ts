import type { Viewer } from "../contract";
import {
  TOTAL_ROUNDS,
  type CatMouseOutcomeView,
  type CatMouseState,
  type CatMouseView,
} from "./rules/types";

function buildOutcome(state: CatMouseState): CatMouseOutcomeView {
  return {
    won: state.outcome?.winnerSeats.includes(state.mouseSeat) ?? false,
    winnerSeats: state.outcome ? [...state.outcome.winnerSeats] : [],
    reason: state.outcome?.reason ?? "",
    mouseTrack: [...state.mouseTrack],
    hints: state.cat.searchHistory.map(
      (entry) => `第 ${entry.round} 轮 ${entry.target}：${entry.result === "hot" ? "热" : "冷"}`,
    ),
    exit: state.mouseExit,
    fakeRounds: [...state.fakeRounds],
  };
}

/**
 * 逃跑者看到自己与追捕者位置；追捕者只看到自己、痕迹和搜查结果。
 * 真实位置、出口、假痕迹轮次在结算前不进入对方投影。
 */
export function projectCatMouse(
  state: CatMouseState,
  viewer: Viewer,
): CatMouseView {
  const isMouse = viewer.seat === state.mouseSeat;
  return {
    round: state.round,
    totalRounds: TOTAL_ROUNDS,
    phase: state.phase,
    selfSeat: viewer.seat,
    role: isMouse ? "mouse" : "cat",
    you: isMouse ? state.mouse.cell : state.cat.cell,
    catCell: state.cat.cell,
    mouseCell: isMouse ? state.mouse.cell : null,
    exit: isMouse ? state.mouseExit : null,
    exits: [...state.exits],
    fakes: isMouse ? state.mouse.fakes : null,
    searches: isMouse ? null : state.cat.searches,
    searchHistory: isMouse
      ? []
      : state.cat.searchHistory.map((entry) => ({ ...entry })),
    lastTrace: state.lastTrace,
    log: [...state.log],
    outcome: state.phase === "finished" ? buildOutcome(state) : null,
  };
}
