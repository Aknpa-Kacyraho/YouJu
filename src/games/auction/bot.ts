import type { GameAction, GameContext } from "../contract";
import type { AuctionState } from "./rules/types";

function estimateLot(state: AuctionState, seat: number): number {
  const lot = state.lot;
  if (!lot) return 0;
  let value = (lot.low + lot.high) / 2;
  const info = lot.infos[seat] ?? "";
  const ge = info.match(/实际价值 ≥ (\d+)/);
  const le = info.match(/实际价值 ≤ (\d+)/);
  if (ge) value = Math.max(value, (Number(ge[1]) + lot.high) / 2);
  if (le) value = Math.min(value, (lot.low + Number(le[1])) / 2);
  if (info.includes("上半段")) value = (value + lot.high) / 2;
  if (info.includes("下半段")) value = (lot.low + value) / 2;
  if (info.includes("是 5 的倍数")) value = Math.round(value / 5) * 5;
  if (info.includes("不是 5 的倍数")) value = Math.round(value / 5) * 5 + 1;
  const oneOf = info.match(/实际价值是 ([\d、]+) 之一/);
  if (oneOf) {
    const nums = oneOf[1]!.split("、").map(Number);
    value = nums.reduce((sum, n) => sum + n, 0) / nums.length;
  }
  return Math.max(lot.low, Math.min(lot.high, value));
}

function contractBonus(state: AuctionState, seat: number): number {
  const player = state.players.find((entry) => entry.seat === seat);
  const lot = state.lot;
  if (!player || !lot || player.contract.reward <= 0) return 0;
  const categories = player.items.map((item) => item.category);
  switch (player.contract.id) {
    case "two-artifacts":
      return lot.category === "器物" &&
        categories.filter((category) => category === "器物").length < 2
        ? 8
        : 0;
    case "one-painting":
      return lot.category === "画作" && !categories.includes("画作") ? 7 : 0;
    case "three-categories":
      return !categories.includes(lot.category) ? 6 : 0;
    case "no-jewelry":
      return lot.category === "珠宝" ? -20 : 0;
    case "cash-60":
      return 0;
  }
}

/**
 * 练习局机器人：只使用公开估值和本座位私有情报，不读取 actual。
 * 出价约为估值的 55%，再按合约需求微调；不会超过现金。
 */
export function auctionBotAction(
  state: AuctionState,
  seat: number,
  _ctx: GameContext,
): GameAction {
  void _ctx;
  const player = state.players.find((entry) => entry.seat === seat);
  if (!player || !state.lot) {
    return {
      actionId: `bot-${state.seed}-${state.round}-${seat}`,
      type: "bid",
      payload: { amount: 0 },
    };
  }
  const value = estimateLot(state, seat);
  const target = value * 0.55 + contractBonus(state, seat);
  const amount = Math.max(
    0,
    Math.min(player.cash, Math.round(target)),
  );
  return {
    actionId: `bot-${state.seed}-${state.round}-${seat}`,
    type: "bid",
    payload: { amount },
  };
}
