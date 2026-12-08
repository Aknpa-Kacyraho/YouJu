import type { Viewer } from "../contract";
import {
  GOAL_TEXT,
  TOTAL_DAYS,
  type TavernState,
  type TavernView,
} from "./rules/types";
import { goalDone } from "./rules/goals";
import { bondEpilogue, warmthFor, type SceneCharacter } from "./rules/scenes";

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
    const bonds: Array<{
      character: SceneCharacter;
      name: string;
      value: number;
      warmth: number;
    }> = [
      {
        character: "mira",
        name: "美禄",
        value: you.relationships.mira,
        warmth: warmthFor("mira", you.sceneChoices),
      },
      {
        character: "mizuori",
        name: "水织",
        value: you.relationships.mizuori,
        warmth: warmthFor("mizuori", you.sceneChoices),
      },
      {
        character: "shiel",
        name: "希耶儿",
        value: you.relationships.shiel,
        warmth: warmthFor("shiel", you.sceneChoices),
      },
    ];
    bonds.sort((left, right) => right.value - left.value);
    const top = bonds[0]!;
    personalEpilogue.push(
      bondEpilogue(top.character, top.value, top.warmth),
    );
    const second = bonds[1];
    if (second && second.value >= 3) {
      personalEpilogue.push(
        bondEpilogue(second.character, second.value, second.warmth),
      );
    }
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
      sceneChoices: you.sceneChoices.map((entry) => ({ ...entry })),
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
