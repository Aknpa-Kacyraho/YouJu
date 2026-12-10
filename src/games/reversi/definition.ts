import { z } from "zod";
import { defineGame } from "../contract";
import { projectReversi } from "./projection";
import { actReversi } from "./rules/actions";
import {
  createReversiState,
  parseReversiState,
  runtimeReversiStatus,
} from "./rules/state";
import type { ReversiState, ReversiView } from "./rules/types";

export const reversi = defineGame<ReversiState, ReversiView>({
  meta: {
    id: "reversi",
    name: "黑白棋",
    description:
      "2 人经典黑白棋：落子夹住对方棋子并翻转，终局棋子多者获胜。",
    modes: ["quick"],
    turnMode: "sequential",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 2 },
    estimatedMinutes: 10,
    tags: ["classic", "board", "versus", "ranked", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseReversiState,
  create: (input) => createReversiState(input.players, input.seed),
  act: actReversi,
  project: projectReversi,
  runtimeStatus: runtimeReversiStatus,
});
