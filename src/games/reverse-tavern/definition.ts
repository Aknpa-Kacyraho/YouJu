import { z } from "zod";
import { defineGame } from "../contract";
import { projectReverseTavern } from "./projection";
import { resolveReverseChapter, validateReverseAction } from "./rules/actions";
import {
  createReverseState,
  migrateReverseState,
  parseReverseState,
  runtimeReverseStatus,
} from "./rules/state";
import type { ReverseState, ReverseView } from "./rules/types";

export const reverseTavern = defineGame<ReverseState, ReverseView>({
  meta: {
    id: "reverse-tavern",
    name: "逆页酒馆",
    description:
      "2–4 人异步剧情：每天读一章雾栖市调查记录，与四名角色之一独处，再共同决定如何面对地图上不存在的房间。",
    modes: ["quick"],
    lifecycle: "daily",
    turnMode: "simultaneous",
    players: { min: 2, max: 4 },
    estimatedMinutes: 15,
    tags: ["story", "daily", "mystery", "simultaneous", "no-forfeit"],
  },
  stateVersion: 2,
  configSchema: z.object({}),
  parseState: parseReverseState,
  migrateState: migrateReverseState,
  create: (input) => createReverseState(input.players, input.seed),
  validateAction: validateReverseAction,
  resolveRound: resolveReverseChapter,
  project: projectReverseTavern,
  runtimeStatus: runtimeReverseStatus,
});
