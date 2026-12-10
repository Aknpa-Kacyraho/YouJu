import { z } from "zod";
import { defineGame } from "../contract";
import { projectArtillery } from "./projection";
import { actArtillery } from "./rules/actions";
import {
  createArtilleryState,
  migrateArtilleryState,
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
      "2–4 人回合制要塞炮术：炸开地形、修筑工事，用三种弹药把对手轰出战场；最后存活或 HP 最高者获胜。",
    modes: ["quick"],
    turnMode: "sequential",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 4 },
    estimatedMinutes: 10,
    tags: ["classic", "artillery", "versus", "ranked", "quick"],
  },
  stateVersion: 3,
  configSchema: z.object({}),
  parseState: parseArtilleryState,
  migrateState: (state, fromVersion) =>
    fromVersion === 1 || fromVersion === 2
      ? migrateArtilleryState(state)
      : parseArtilleryState(state),
  create: (input) => createArtilleryState(input.players, input.seed),
  act: actArtillery,
  project: projectArtillery,
  runtimeStatus: runtimeArtilleryStatus,
});
