/**
 * 《共谋》2p 垂直切片的纯领域类型。
 * 状态必须保持 JSON 可序列化：只用 string/number/boolean/null/array/plain object。
 */

export const COOP_STATION_ID = "coop-station";
export const COOP_BOARD_SIZE = 6;
export const COOP_ZONE_COUNT = 3;
export const COOP_PLAYER_COUNT = 2;
export const COOP_TOTAL_ROUNDS = 8;
export const COOP_MAX_PRESSURE = 3;
export const COOP_CLUES_PER_PLAYER = 3;
export const COOP_CLUES_MAX = 4;

export const MODULE_IDS = ["O2", "PWR", "ESC"] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

export const MODULE_LABELS: Record<ModuleId, string> = {
  O2: "O2 氧气",
  PWR: "PWR 电力",
  ESC: "ESC 逃生",
};

export const ZONE_NAMES = ["α", "β", "γ"] as const;
export const ZONE_CELL_LABELS = ["左上", "右上", "左下", "右下"] as const;
export const COLUMN_LABELS = ["A", "B", "C", "D", "E", "F"] as const;

export interface Cell {
  row: number;
  col: number;
}

export type ObstacleKind = "rubble" | "leak";

export interface Obstacle extends Cell {
  kind: ObstacleKind;
}

export interface ZoneState {
  id: number;
  name: string;
  /** 固定顺序：左上、右上、左下、右下。 */
  cells: Cell[];
  /** 公开的接口朝向要求 0–3。 */
  requirement: number;
  /** 标记的区内格索引 0–3；null 表示未标记。 */
  mark: number | null;
}

export interface ModuleState {
  id: ModuleId;
  orientation: number;
  /** null 表示在货舱。 */
  zone: number | null;
  /** 区内格索引 0–3；与 zone 同时为 null 或非 null。 */
  cell: number | null;
}

export const CLUE_KINDS = [
  "module-in-zone",
  "module-not-in-zone",
  "zone-cell-row",
  "zone-cell-col",
  "zone-cell-exact",
  "module-global-row",
  "module-global-col",
  "module-not-global-row",
  "module-distance",
  "modules-same-row",
  "modules-different-col",
] as const;

export type ClueKind = (typeof CLUE_KINDS)[number];

export type ClueArgValue = string | number | boolean | null;
export type ClueArgs = Record<string, ClueArgValue>;

export interface ClueState {
  id: string;
  ownerSeat: number;
  kind: ClueKind;
  args: ClueArgs;
  text: string;
  shared: boolean;
}

export interface Solution {
  /** 每个区需要的模块，下标是区 id。 */
  zoneModule: ModuleId[];
  /** 每个区真实接口的区内索引，下标是区 id。 */
  zoneCell: number[];
}

export interface SeatStats {
  seat: number;
  actions: number;
  reveals: number;
}

export interface CoopStationState {
  version: 1;
  seed: string;
  seatOrder: number[];
  totalRounds: number;
  round: number;
  /** 本回合内的行动序号 0..playerCount-1。 */
  turnIndex: number;
  phase: "playing" | "finished";
  board: {
    zones: ZoneState[];
    obstacles: Obstacle[];
    leaks: Cell[];
  };
  modules: ModuleState[];
  authorities: { seat: number; modules: ModuleId[] }[];
  clues: ClueState[];
  solution: Solution;
  pressure: number;
  faults: number;
  /** 本回合已经公开过线索的座位。 */
  revealedThisRound: number[];
  log: string[];
  stats: SeatStats[];
  completion: number | null;
  failureReason: string | null;
}

export interface ZoneView {
  id: number;
  name: string;
  cells: Cell[];
  requirement: number;
  mark: number | null;
  module: ModuleId | null;
  orientation: number | null;
}

export interface ModuleView {
  id: ModuleId;
  orientation: number;
  zone: number | null;
  cell: number | null;
}

export interface PublicClueView {
  id: string;
  ownerSeat: number;
  kind: ClueKind;
  text: string;
  shared: true;
}

export interface PrivateClueView {
  id: string;
  ownerSeat: number;
  kind: ClueKind;
  text: string;
  shared: boolean;
}

export interface ZoneResultView {
  zone: number;
  name: string;
  module: boolean;
  cell: boolean;
  orientation: boolean;
  correct: boolean;
}

export interface CoopOutcomeView {
  won: boolean;
  completion: number;
  correctZones: number;
  failureReason: string | null;
  solution: Solution;
  zoneResults: ZoneResultView[];
  allClues: {
    id: string;
    ownerSeat: number;
    text: string;
    shared: boolean;
  }[];
  stats: SeatStats[];
}

export interface CoopStationView {
  round: number;
  totalRounds: number;
  phase: "playing" | "finished";
  selfSeat: number;
  turnSeat: number | null;
  pressure: number;
  maxPressure: number;
  faults: number;
  /** 下一次触发故障的回合；最后一回合直接结算，不会触发故障。 */
  nextFaultRound: number | null;
  board: {
    zones: ZoneView[];
    obstacles: Obstacle[];
    leaks: Cell[];
  };
  modules: ModuleView[];
  cargo: ModuleId[];
  authorities: { seat: number; modules: ModuleId[] }[];
  publicClues: PublicClueView[];
  privateClues: PrivateClueView[];
  clueCounts: { seat: number; total: number; unshared: number }[];
  log: string[];
  finished: boolean;
  hasRevealedThisRound: boolean;
  stats: SeatStats[];
  outcome: CoopOutcomeView | null;
}

export function cellKey(cell: Cell): string {
  return `${cell.row}:${cell.col}`;
}

export function cellLabel(cell: Cell): string {
  return `${COLUMN_LABELS[cell.col] ?? "?"}${cell.row + 1}`;
}

export function sameCell(left: Cell, right: Cell): boolean {
  return left.row === right.row && left.col === right.col;
}

export function manhattan(left: Cell, right: Cell): number {
  return Math.abs(left.row - right.row) + Math.abs(left.col - right.col);
}

export function zoneCellAt(zone: ZoneState, index: number): Cell | null {
  return zone.cells[index] ?? null;
}

export function turnSeatOf(state: CoopStationState): number | null {
  if (state.phase === "finished") return null;
  const seat = state.seatOrder[
    (state.round - 1 + state.turnIndex) % state.seatOrder.length
  ];
  return seat ?? null;
}

export function moduleById(
  state: CoopStationState,
  id: ModuleId,
): ModuleState | undefined {
  return state.modules.find((module) => module.id === id);
}

export function zoneById(
  state: CoopStationState,
  id: number,
): ZoneState | undefined {
  return state.board.zones.find((zone) => zone.id === id);
}

export function findModuleAt(
  state: CoopStationState,
  zone: number,
  cell: number,
): ModuleState | undefined {
  return state.modules.find(
    (module) => module.zone === zone && module.cell === cell,
  );
}

export function isObstacleAt(
  state: CoopStationState,
  cell: Cell,
  kind?: ObstacleKind,
): boolean {
  return state.board.obstacles.some(
    (obstacle) =>
      sameCell(obstacle, cell) && (kind === undefined || obstacle.kind === kind),
  );
}

export function isLeakAt(state: CoopStationState, cell: Cell): boolean {
  return state.board.leaks.some((leak) => sameCell(leak, cell));
}

export function isBlockedCell(
  state: CoopStationState,
  cell: Cell,
  options: { allowModuleId?: ModuleId } = {},
): boolean {
  if (isObstacleAt(state, cell) || isLeakAt(state, cell)) return true;
  const occupant = state.modules.find((module) => {
    if (module.zone === null || module.cell === null) return false;
    const zone = state.board.zones[module.zone];
    if (!zone) return false;
    const moduleCell = zoneCellAt(zone, module.cell);
    return moduleCell !== null && sameCell(moduleCell, cell);
  });
  if (!occupant) return false;
  return occupant.id !== options.allowModuleId;
}
