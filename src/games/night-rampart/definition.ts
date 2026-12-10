import { z } from "zod";
import { defineGame } from "../contract";
import { projectNightRampart } from "./projection";
import { resolveNightRampartRound } from "./rules/actions";
import {
  createNightRampartState,
  parseNightRampartState,
  runtimeNightRampartStatus,
} from "./rules/state";
import type {
  NightRampartState,
  NightRampartView,
} from "./rules/types";

/**
 * 合作塔防原型。规则与测试先落地；暂不注册到生产注册表，
 * 等 UI 和真实试玩评审通过后再决定是否开放入口。
 */
export const nightRampart = defineGame<
  NightRampartState,
  NightRampartView
>({
  meta: {
    id: "night-rampart",
    name: "夜垒",
    description:
      "2–4 人合作塔防：每波一起建造或升级塔，服务器离散结算，守住 8 波。",
    modes: ["quick"],
    turnMode: "simultaneous",
    departurePolicy: "cancel",
    players: { min: 2, max: 4 },
    estimatedMinutes: 12,
    tags: ["coop", "tower-defense", "quick"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseNightRampartState,
  create: (input) => createNightRampartState(input.players, input.seed),
  resolveRound: resolveNightRampartRound,
  project: projectNightRampart,
  runtimeStatus: runtimeNightRampartStatus,
});
