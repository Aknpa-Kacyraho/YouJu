import { z } from "zod";
import { defineGame } from "../contract";
import { auctionBotAction } from "./bot";
import { projectAuction } from "./projection";
import { resolveAuctionRound } from "./rules/actions";
import {
  createAuctionState,
  parseAuctionState,
  runtimeAuctionStatus,
} from "./rules/state";
import type { AuctionState, AuctionView } from "./rules/types";

export const auction = defineGame<AuctionState, AuctionView>({
  meta: {
    id: "auction",
    name: "落槌",
    description:
      "2–6 人暗标拍卖：5 轮藏品，公开区间与私有情报，现金有限；最终净资产最高者获胜。",
    modes: ["quick"],
    turnMode: "simultaneous",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 6 },
    estimatedMinutes: 12,
    tags: ["versus", "auction", "economy", "hidden-info", "ranked", "quick"],
  },
  stateVersion: 1,
  configSchema: z.object({}),
  parseState: parseAuctionState,
  create: (input) => createAuctionState(input.players, input.seed),
  botAction: auctionBotAction,
  resolveRound: resolveAuctionRound,
  project: projectAuction,
  runtimeStatus: runtimeAuctionStatus,
});
