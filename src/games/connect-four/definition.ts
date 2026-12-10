import { z } from "zod";
import { defineGame } from "../contract";
import { projectConnectFour } from "./projection";
import { actConnectFour } from "./rules/actions";
import {
  createConnectFourState,
  parseConnectFourState,
  runtimeConnectFourStatus,
} from "./rules/state";
import type { ConnectFourState, ConnectFourView } from "./rules/types";

export const connectFour = defineGame<ConnectFourState, ConnectFourView>({
  meta: {
    id: "connect-four",
    name: "四子棋",
    description:
      "2 人经典四子棋：轮流选择一列落子，横、竖或斜线先连成四子者获胜。",
    modes: ["quick"],
    turnMode: "sequential",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 2 },
    estimatedMinutes: 5,
    tags: ["classic", "board", "versus", "ranked", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseConnectFourState,
  create: (input) => createConnectFourState(input.players, input.seed),
  act: actConnectFour,
  project: projectConnectFour,
  runtimeStatus: runtimeConnectFourStatus,
});
