import { z } from "zod";
import { defineGame } from "../contract";
import { auctionBotAction } from "./bot";
import { projectAuction } from "./projection";
import { resolveAuctionRound, validateAuctionAction } from "./rules/actions";
import {
  createAuctionState,
  migrateAuctionState,
  parseAuctionState,
  runtimeAuctionStatus,
} from "./rules/state";
import type { AuctionState, AuctionView } from "./rules/types";

export const auction = defineGame<AuctionState, AuctionView>({
  meta: {
    id: "auction",
    name: "落槌",
    description:
      "2–6 人异闻收藏拍卖：5 轮怪奇拍品，公开估值、私有情报与有限现金；最终净资产最高者获胜。",
    modes: ["quick"],
    turnMode: "simultaneous",
    departurePolicy: "forfeit-opponent",
    players: { min: 2, max: 6 },
    estimatedMinutes: 12,
    tags: ["versus", "auction", "economy", "hidden-info", "ranked", "quick"],
  },
  stateVersion: 2,
  configSchema: z.object({}),
  parseState: parseAuctionState,
  migrateState: (state, fromVersion) =>
    fromVersion === 1 ? migrateAuctionState(state) : parseAuctionState(state),
  create: (input) => createAuctionState(input.players, input.seed),
  botAction: auctionBotAction,
  validateAction: validateAuctionAction,
  resolveRound: resolveAuctionRound,
  project: projectAuction,
  runtimeStatus: runtimeAuctionStatus,
});
