import { z } from "zod";
import { defineGame } from "../contract";
import { projectArtillery } from "./projection";
import { actArtillery } from "./rules/actions";
import {
  createArtilleryState,
  parseArtilleryState,
  runtimeArtilleryStatus,
} from "./rules/state";
import type {
  ArtilleryState,
  ArtilleryView,
} from "./rules/types";

export const artillery = defineGame<ArtilleryState, ArtilleryView>({
  meta: {
    id: "artillery",
    name: "炮术",
    description:
      "2–4 人回合制炮术：调整角度和力度，炮弹沿地形飞行并爆炸；最后存活或 HP 最高者获胜。",
    modes: ["quick"],
    turnMode: "sequential",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 4 },
    estimatedMinutes: 8,
    tags: ["classic", "artillery", "versus", "ranked", "quick"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseArtilleryState,
  create: (input) => createArtilleryState(input.players, input.seed),
  act: actArtillery,
  project: projectArtillery,
  runtimeStatus: runtimeArtilleryStatus,
});
