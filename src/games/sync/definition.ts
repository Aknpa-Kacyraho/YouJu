import { z } from "zod";
import { defineGame } from "../contract";
import { projectSync } from "./projection";
import { resolveSyncRound } from "./rules/actions";
import {
  createSyncState,
  parseSyncState,
  runtimeSyncStatus,
} from "./rules/state";
import type { SyncState, SyncView } from "./rules/types";

export const sync = defineGame<SyncState, SyncView>({
  meta: {
    id: "sync",
    name: "同步",
    description:
      "3–4 人同时规划：抢资源、干扰对手、开护盾；5 轮后资源与秘密目标总分最高者获胜。",
    modes: ["quick"],
    turnMode: "simultaneous",
    players: { min: 3, max: 4 },
    estimatedMinutes: 10,
    tags: ["versus", "simultaneous", "strategy", "ranked", "quick", "archived"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseSyncState,
  create: (input) => createSyncState(input.players, input.seed),
  resolveRound: resolveSyncRound,
  project: projectSync,
  runtimeStatus: runtimeSyncStatus,
});
