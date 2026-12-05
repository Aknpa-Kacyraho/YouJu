import type { Viewer } from "../contract";
import { TOTAL_ROUNDS, type SyncState, type SyncView } from "./rules/types";

/**
 * 所有玩家看到地图、资源、位置与分数；秘密目标只给本人。
 * 结算后才公开目标完成情况与排名。
 */
export function projectSync(state: SyncState, viewer: Viewer): SyncView {
  return {
    round: state.round,
    totalRounds: TOTAL_ROUNDS,
    phase: state.phase,
    selfSeat: viewer.seat,
    players: state.players.map((player) => ({
      seat: player.seat,
      cell: player.cell,
      score: player.score,
      ...(player.seat === viewer.seat ? { goal: player.goal } : {}),
    })),
    resources: state.resources.map((resource) => ({ ...resource })),
    goal: state.players.find((player) => player.seat === viewer.seat)?.goal ?? null,
    log: [...state.log],
    outcome: state.outcome
      ? {
          ...state.outcome,
          ranking: state.outcome.ranking.map((entry) => ({ ...entry })),
          winners: [...state.outcome.winners],
        }
      : null,
  };
}
