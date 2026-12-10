import type { Viewer } from "../contract";
import { maxArtilleryShots } from "./rules/state";
import type {
  ArtilleryState,
  ArtilleryView,
} from "./rules/types";

/**
 * 炮术没有隐藏信息：地形、坦克位置、HP 与弹道都公开。
 * 仍然按 viewer 投影，避免平台层直接暴露完整 state。
 */
export function projectArtillery(
  state: ArtilleryState,
  viewer: Viewer,
): ArtilleryView {
  if (!state.seatOrder.includes(viewer.seat)) {
    throw new Error("viewer is not a player");
  }

  return {
    version: state.version,
    seatOrder: [...state.seatOrder],
    terrain: [...state.terrain],
    tanks: state.tanks.map((tank) => ({
      ...tank,
      ammo: { ...tank.ammo },
    })),
    currentSeat: state.currentSeat,
    phase: state.phase,
    winnerSeats: [...state.winnerSeats],
    shotCount: state.shotCount,
    maxShots: maxArtilleryShots(state),
    lastShot: state.lastShot
      ? {
          ...state.lastShot,
          path: state.lastShot.path.map((point) => ({ ...point })),
          explosion: { ...state.lastShot.explosion },
          damages: state.lastShot.damages.map((damage) => ({
            ...damage,
          })),
        }
      : null,
    selfSeat: viewer.seat,
  };
}
