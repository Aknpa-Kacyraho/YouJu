import { z } from "zod";
import { defineGame } from "../contract";
import { projectDemoQuick } from "./projection";
import {
  actDemoQuick,
  createDemoQuickState,
  parseDemoQuickState,
  runtimeDemoQuick,
  type DemoQuickState,
  type DemoQuickView,
} from "./rules/state";

export const demoQuick = defineGame<DemoQuickState, DemoQuickView>({
  meta: {
    id: "demo-quick",
    name: "暗牌竞速",
    description:
      "4～6 人，3 轮暗牌比拼。每轮同时打出一张暗牌，最高牌获胜；胜局最多者胜。",
    modes: ["quick"],
    players: { min: 4, max: 6 },
    estimatedMinutes: 3,
    tags: ["demo", "quick", "cards", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseDemoQuickState,
  create: (input) => createDemoQuickState(input.players, input.seed),
  act: actDemoQuick,
  project: projectDemoQuick,
  runtimeStatus: runtimeDemoQuick,
});
