import { z } from "zod";
import { defineGame } from "../contract";
import { projectAtaxx } from "./projection";
import { actAtaxx } from "./rules/actions";
import {
  createAtaxxState,
  parseAtaxxState,
  runtimeAtaxxStatus,
} from "./rules/state";
import type { AtaxxState, AtaxxView } from "./rules/types";

export const ataxx = defineGame<AtaxxState, AtaxxView>({
  meta: {
    id: "ataxx",
    name: "翻色棋",
    description:
      "2–4 人经典翻色棋：克隆或跳跃到空格，落点周围的对方棋子翻成你的颜色；终局棋子最多者获胜。",
    modes: ["quick"],
    turnMode: "sequential",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 4 },
    estimatedMinutes: 10,
    tags: ["classic", "board", "versus", "ranked", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseAtaxxState,
  create: (input) => createAtaxxState(input.players, input.seed),
  act: actAtaxx,
  project: projectAtaxx,
  runtimeStatus: runtimeAtaxxStatus,
});
