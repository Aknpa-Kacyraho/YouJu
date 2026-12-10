import type { Viewer } from "../contract";
import {
  NIGHT_RAMPART_SLOTS,
  NIGHT_RAMPART_TOTAL_WAVES,
  type NightRampartState,
  type NightRampartView,
} from "./rules/types";
import { slotOwnerSeat, slotPathIndex } from "./rules/state";

export function projectNightRampart(
  state: NightRampartState,
  viewer: Viewer,
): NightRampartView {
  if (!state.seatOrder.includes(viewer.seat)) {
    throw new Error("viewer is not a player");
  }
  return {
    version: state.version,
    seatOrder: [...state.seatOrder],
    wave: state.wave,
    totalWaves: NIGHT_RAMPART_TOTAL_WAVES,
    phase: state.phase,
    baseHp: state.baseHp,
    gold: state.gold,
    towers: state.towers.map((tower) => ({ ...tower })),
    slots: Array.from({ length: NIGHT_RAMPART_SLOTS }, (_, slot) => ({
      slot,
      ownerSeat: slotOwnerSeat(state.seatOrder, slot),
      pathIndex: slotPathIndex(slot),
    })),
    lastReport: state.lastReport
      ? {
          ...state.lastReport,
          skipped: state.lastReport.skipped.map((entry) => ({ ...entry })),
          log: [...state.lastReport.log],
        }
      : null,
    winnerSeats: [...state.winnerSeats],
    reason: state.reason,
    selfSeat: viewer.seat,
  };
}
