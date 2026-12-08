import type { Viewer } from "../contract";
import {
  GOAL_TEXT,
  TOTAL_DAYS,
  type TavernState,
  type TavernView,
} from "./rules/types";

/**
 * 公开：日/资源/团队状态/事件/历史。
 * 私有：自己的秘密目标、关系、私人日志。
 * 永不：其他玩家的秘密目标、私人关系、私人日志。
 */
export function projectTavern(
  state: TavernState,
  viewer: Viewer,
): TavernView {
  const you = state.players.find((player) => player.seat === viewer.seat);
  if (!you) throw new Error("viewer is not a player");

  return {
    day: state.day,
    totalDays: TOTAL_DAYS,
    phase: state.phase,
    selfSeat: viewer.seat,
    resources: { ...state.resources },
    party: { ...state.party },
    event: { ...state.event },
    history: state.history.map((entry) => ({
      ...entry,
      lines: [...entry.lines],
      votes: { ...entry.votes },
    })),
    you: {
      goal: you.goal,
      goalText: GOAL_TEXT[you.goal],
      relationships: { ...you.relationships },
      privateLog: [...you.privateLog],
    },
    outcome: state.outcome
      ? {
          ...state.outcome,
          winners: [...state.outcome.winners],
          goals: state.outcome.goals.map((entry) => ({ ...entry })),
          epilogue: [...state.outcome.epilogue],
        }
      : null,
  };
}
