import { z } from "zod";
import { defineGame } from "../contract";
import { projectCatMouse } from "./projection";
import { resolveCatMouseRound, validateCatMouseAction } from "./rules/actions";
import {
  createCatMouseState,
  parseCatMouseState,
  runtimeCatMouseStatus,
} from "./rules/state";
import type { CatMouseState, CatMouseView } from "./rules/types";

export const catMouse = defineGame<CatMouseState, CatMouseView>({
  meta: {
    id: "cat-mouse",
    name: "猫鼠",
    description:
      "2 人非对称追逃：逃跑者秘密选择出口并留下真假痕迹，追捕者靠痕迹与搜查找出真实位置。",
    modes: ["quick"],
    turnMode: "simultaneous",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 2 },
    estimatedMinutes: 8,
    tags: ["versus", "hidden-info", "spatial", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseCatMouseState,
  create: (input) => createCatMouseState(input.players, input.seed),
  validateAction: validateCatMouseAction,
  resolveRound: resolveCatMouseRound,
  project: projectCatMouse,
  runtimeStatus: runtimeCatMouseStatus,
});
