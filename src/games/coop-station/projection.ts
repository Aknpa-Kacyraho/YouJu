import type { Viewer } from "../contract";
import { countCompletion, zoneResults } from "./rules/actions";
import {
  COOP_MAX_PRESSURE,
  turnSeatOf,
  type CoopOutcomeView,
  type CoopStationState,
  type CoopStationView,
  type ModuleView,
  type ZoneView,
} from "./rules/types";

function buildZones(state: CoopStationState): ZoneView[] {
  return state.board.zones.map((zone) => {
    const installedModule = state.modules.find((item) => item.zone === zone.id);
    return {
      id: zone.id,
      name: zone.name,
      cells: zone.cells.map((cell) => ({ ...cell })),
      requirement: zone.requirement,
      mark: zone.mark,
      module: installedModule?.id ?? null,
      orientation: installedModule?.orientation ?? null,
    };
  });
}

/**
 * 与服务端故障规则保持一致：偶数回合结束触发，最后一回合直接结算。
 * 只投影“下一次”，玩家不需要自己推导。
 */
function nextFaultRound(state: CoopStationState): number | null {
  if (state.phase === "finished") return null;
  for (let round = state.round; round < state.totalRounds; round += 1) {
    if (round % 2 === 0) return round;
  }
  return null;
}

function buildOutcome(state: CoopStationState): CoopOutcomeView {
  const completion = state.completion ?? countCompletion(state);
  const won =
    state.phase === "finished" &&
    state.failureReason === null &&
    completion === state.board.zones.length;

  return {
    won,
    completion,
    correctZones: completion,
    failureReason: state.failureReason,
    solution: {
      zoneModule: [...state.solution.zoneModule],
      zoneCell: [...state.solution.zoneCell],
    },
    zoneResults: zoneResults(state),
    allClues: state.clues.map((clue) => ({
      id: clue.id,
      ownerSeat: clue.ownerSeat,
      text: clue.text,
      shared: clue.shared,
    })),
    stats: state.stats.map((entry) => ({ ...entry })),
  };
}

/**
 * 每个观察者只拿自己的私有线索；真实解、其他玩家未公开线索永远不进入投影。
 * 结算后才在 outcome 中公开解与全部线索。
 */
export function projectCoopStation(
  state: CoopStationState,
  viewer: Viewer,
): CoopStationView {
  const modules: ModuleView[] = state.modules.map((module) => ({
    id: module.id,
    orientation: module.orientation,
    zone: module.zone,
    cell: module.cell,
  }));

  return {
    round: state.round,
    totalRounds: state.totalRounds,
    phase: state.phase,
    selfSeat: viewer.seat,
    turnSeat: turnSeatOf(state),
    pressure: state.pressure,
    maxPressure: COOP_MAX_PRESSURE,
    faults: state.faults,
    nextFaultRound: nextFaultRound(state),
    board: {
      zones: buildZones(state),
      obstacles: state.board.obstacles.map((obstacle) => ({ ...obstacle })),
      leaks: state.board.leaks.map((leak) => ({ ...leak })),
    },
    modules,
    cargo: modules
      .filter((module) => module.zone === null)
      .map((module) => module.id),
    authorities: state.authorities.map((authority) => ({
      seat: authority.seat,
      modules: [...authority.modules],
    })),
    publicClues: state.clues
      .filter((clue) => clue.shared)
      .map((clue) => ({
        id: clue.id,
        ownerSeat: clue.ownerSeat,
        kind: clue.kind,
        text: clue.text,
        shared: true as const,
      })),
    privateClues: state.clues
      .filter((clue) => clue.ownerSeat === viewer.seat)
      .map((clue) => ({
        id: clue.id,
        ownerSeat: clue.ownerSeat,
        kind: clue.kind,
        text: clue.text,
        shared: clue.shared,
      })),
    clueCounts: state.seatOrder.map((seat) => {
      const clues = state.clues.filter((clue) => clue.ownerSeat === seat);
      return {
        seat,
        total: clues.length,
        unshared: clues.filter((clue) => !clue.shared).length,
      };
    }),
    log: [...state.log],
    finished: state.phase === "finished",
    hasRevealedThisRound: state.revealedThisRound.includes(viewer.seat),
    stats: state.stats.map((entry) => ({ ...entry })),
    outcome: state.phase === "finished" ? buildOutcome(state) : null,
  };
}
