import { z } from "zod";
import { defineGame } from "../contract";
import { projectCoopStation } from "./projection";
import {
  actCoopStation,
  createCoopStationState,
  parseCoopStationState,
  runtimeCoopStation,
  type CoopStationState,
} from "./rules/state";
import type { CoopStationView } from "./rules/types";

export const coopStation = defineGame<CoopStationState, CoopStationView>({
  meta: {
    id: "coop-station",
    name: "共谋",
    description:
      "2 人合作解谜：共享 6×6 空间站蓝图，用各自掌握的线索在 8 回合内修复 3 个目标区。",
    modes: ["quick"],
    players: { min: 2, max: 2 },
    estimatedMinutes: 15,
    tags: ["coop", "puzzle", "asymmetric-info", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseCoopStationState,
  create: (input) => createCoopStationState(input.players, input.seed),
  act: actCoopStation,
  project: projectCoopStation,
  runtimeStatus: runtimeCoopStation,
});
