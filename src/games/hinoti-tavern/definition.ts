import { z } from "zod";
import { defineGame } from "../contract";
import { projectTavern } from "./projection";
import { resolveTavernDay } from "./rules/actions";
import {
  createTavernState,
  migrateTavernState,
  parseTavernState,
  runtimeTavernStatus,
} from "./rules/state";
import type { TavernState, TavernView } from "./rules/types";

export const hinotiTavern = defineGame<TavernState, TavernView>({
  meta: {
    id: "hinoti-tavern",
    name: "日之地酒馆",
    description:
      "2–4 人异步剧情：5 天酒馆日报、私人行动、秘密目标与角色关系；一起调查东区的异常魔力。",
    modes: ["quick"],
    turnMode: "simultaneous",
    departurePolicy: "cancel",
    players: { min: 2, max: 4 },
    estimatedMinutes: 50,
    tags: ["story", "social", "secret-goals", "simultaneous", "quick", "archived"],
  },
  stateVersion: 2,
  configSchema: z.object({}),
  parseState: parseTavernState,
  migrateState: migrateTavernState,
  create: (input) => createTavernState(input.players, input.seed),
  resolveRound: resolveTavernDay,
  project: projectTavern,
  runtimeStatus: runtimeTavernStatus,
});
