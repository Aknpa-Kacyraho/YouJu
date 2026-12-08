import type { Viewer } from "../contract";
import {
  GOAL_TEXT,
  TOTAL_DAYS,
  type TavernState,
  type TavernView,
} from "./rules/types";
import { goalDone } from "./rules/goals";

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

  const personalEpilogue: string[] = [];
  if (state.outcome) {
    personalEpilogue.push(
      goalDone(you.goal, state)
        ? "你的秘密目标完成了。"
        : "你的秘密目标没能完成。",
    );
    const bonds = [
      {
        name: "美禄",
        value: you.relationships.mira,
        text: "美禄把学生会的备用钥匙交给你，说明天也在酒馆等你。",
      },
      {
        name: "水织",
        value: you.relationships.mizuori,
        text: "水织把训练场的钥匙扔给你，约你明天再打一场。",
      },
      {
        name: "希耶儿",
        value: you.relationships.shiel,
        text: "希耶儿把掌机递给你，屏幕上是一段只属于你们的波形。",
      },
    ].sort((left, right) => right.value - left.value);
    const top = bonds[0]!;
    personalEpilogue.push(
      top.value >= 4
        ? top.text
        : top.value >= 2
          ? `${top.name}记住了你今晚的选择。`
          : "酒馆的灯还亮着，但没有人特别为你停留。",
    );
    personalEpilogue.push(
      state.outcome.team === "truth"
        ? "东区的真相会留在你的记录里。"
        : "东区的门重新封上，秘密还在里面。",
    );
  }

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
      personalEpilogue,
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
