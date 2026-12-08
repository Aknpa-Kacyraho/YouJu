import type { SecretGoal, TavernState } from "./types";

export function goalDone(goal: SecretGoal, state: TavernState): boolean {
  switch (goal) {
    case "explorer":
      return state.resources.clues >= 3;
    case "investigator":
      return state.resources.clues >= 5;
    case "guardian":
      return state.resources.stamina >= 4;
    case "broker":
      return state.resources.funds >= 20000 || state.resources.intel >= 4;
  }
}
