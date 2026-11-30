import type { Viewer } from "../contract";
import type { DemoQuickState, DemoQuickView } from "./rules/state";

/**
 * 只返回观察者自己的手牌与自己的暗牌；其他玩家的手牌和未揭晓暗牌
 * 永远不进入投影。已揭晓的轮次是公开信息。
 */
export function projectDemoQuick(
  state: DemoQuickState,
  viewer: Viewer,
): DemoQuickView {
  const seatKey = String(viewer.seat);
  const ownPending = state.pending.find(
    (play) => play.seat === viewer.seat,
  );

  return {
    round: state.round,
    totalRounds: state.rounds,
    yourSeat: viewer.seat,
    yourHand: [...(state.hands[seatKey] ?? [])],
    yourPendingCard: ownPending?.card ?? null,
    turnSeat: state.finished
      ? null
      : (state.seatOrder[state.turnIndex] ?? null),
    scores: { ...state.scores },
    playedSeats: state.pending
      .map((play) => play.seat)
      .sort((left, right) => left - right),
    revealed: state.revealed.map((round) => ({
      ...round,
      plays: round.plays.map((play) => ({ ...play })),
    })),
    log: [...state.log],
    finished: state.finished,
  };
}
