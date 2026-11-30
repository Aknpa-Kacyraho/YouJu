import { nextInt, type RngState } from "../../shared/rng";
import {
  buildCluePool,
  candidateCountWithClues,
  clueFromSpec,
  clueTrue,
  fallbackClueSpecs,
  selectUniqueClues,
  type Candidate,
  type ClueCandidate,
} from "./clues";
import {
  COOP_BOARD_SIZE,
  COOP_CLUES_MAX,
  COOP_CLUES_PER_PLAYER,
  COOP_ZONE_COUNT,
  MODULE_IDS,
  ZONE_NAMES,
  type Cell,
  type ClueState,
  type ModuleId,
  type ModuleState,
  type Obstacle,
  type ObstacleKind,
  type Solution,
  type ZoneState,
} from "./types";

const ZONE_CELL_OFFSETS: readonly Cell[] = [
  { row: 0, col: 0 },
  { row: 0, col: 1 },
  { row: 1, col: 0 },
  { row: 1, col: 1 },
];

class Rng {
  private state: RngState;

  constructor(seed: string) {
    this.state = { seed, counter: 0 };
  }

  int(min: number, max: number): number {
    const step = nextInt(this.state, min, max);
    this.state = step.next;
    return step.value;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const result = [...items];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const swapIndex = this.int(0, index);
      const current = result[index];
      const other = result[swapIndex];
      if (current === undefined || other === undefined) continue;
      result[index] = other;
      result[swapIndex] = current;
    }
    return result;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error("cannot pick from an empty array");
    return items[this.int(0, items.length - 1)]!;
  }
}

function zoneCells(topLeft: Cell): Cell[] {
  return ZONE_CELL_OFFSETS.map((offset) => ({
    row: topLeft.row + offset.row,
    col: topLeft.col + offset.col,
  }));
}

function overlaps(left: Cell, right: Cell): boolean {
  return (
    Math.abs(left.row - right.row) < 2 && Math.abs(left.col - right.col) < 2
  );
}

function chooseZoneOrigins(rng: Rng): Cell[] {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const all: Cell[] = [];
    for (let row = 0; row <= COOP_BOARD_SIZE - 2; row += 1) {
      for (let col = 0; col <= COOP_BOARD_SIZE - 2; col += 1) {
        all.push({ row, col });
      }
    }
    const selected: Cell[] = [];
    for (const origin of rng.shuffle(all)) {
      if (selected.some((picked) => overlaps(picked, origin))) continue;
      selected.push(origin);
      if (selected.length === COOP_ZONE_COUNT) return selected;
    }
  }
  throw new Error("unable to place three non-overlapping zones");
}

function cellKey(cell: Cell): string {
  return `${cell.row}:${cell.col}`;
}

function chooseObstacles(rng: Rng, zones: readonly ZoneState[]): Obstacle[] {
  const obstacles: Obstacle[] = [];
  const used = new Set<string>();
  const obstacleKind = (): ObstacleKind =>
    rng.int(0, 1) === 0 ? "rubble" : "leak";

  for (const zone of zones) {
    // 每区最多 1 个障碍，保证至少 3 个自由格。
    if (rng.int(0, 1) === 0) continue;
    const index = rng.int(0, zone.cells.length - 1);
    const cell = zone.cells[index];
    if (!cell) continue;
    const key = cellKey(cell);
    if (used.has(key)) continue;
    used.add(key);
    obstacles.push({ ...cell, kind: obstacleKind() });
  }

  const zoneCellKeys = new Set(
    zones.flatMap((zone) => zone.cells.map((cell) => cellKey(cell))),
  );
  const outside: Cell[] = [];
  for (let row = 0; row < COOP_BOARD_SIZE; row += 1) {
    for (let col = 0; col < COOP_BOARD_SIZE; col += 1) {
      const cell = { row, col };
      if (!zoneCellKeys.has(cellKey(cell))) outside.push(cell);
    }
  }

  const outsideCount = Math.min(rng.int(3, 4), outside.length);
  for (const cell of rng.shuffle(outside).slice(0, outsideCount)) {
    obstacles.push({ ...cell, kind: obstacleKind() });
  }

  return obstacles;
}

function freeCellIndices(zone: ZoneState, obstacles: readonly Obstacle[]): number[] {
  const keys = new Set(obstacles.map((obstacle) => cellKey(obstacle)));
  const indices: number[] = [];
  zone.cells.forEach((cell, index) => {
    if (!keys.has(cellKey(cell))) indices.push(index);
  });
  return indices;
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  const result: T[][] = [];
  items.forEach((item, index) => {
    const rest = [...items.slice(0, index), ...items.slice(index + 1)];
    for (const tail of permutations(rest)) result.push([item, ...tail]);
  });
  return result;
}

export function enumerateCandidates(
  zones: readonly ZoneState[],
  obstacles: readonly Obstacle[],
): Candidate[] {
  const choices = zones.map((zone) => freeCellIndices(zone, obstacles));
  const candidates: Candidate[] = [];
  for (const modules of permutations(MODULE_IDS)) {
    const walk = (zone: number, cells: number[]) => {
      if (zone === zones.length) {
        candidates.push({ zoneModule: [...modules], zoneCell: [...cells] });
        return;
      }
      for (const cell of choices[zone] ?? []) {
        walk(zone + 1, [...cells, cell]);
      }
    };
    walk(0, []);
  }
  return candidates;
}

function sameCandidate(left: Candidate, right: Candidate): boolean {
  return (
    left.zoneModule.every((module, index) => right.zoneModule[index] === module) &&
    left.zoneCell.every((cell, index) => right.zoneCell[index] === cell)
  );
}

function assignAuthorities(
  rng: Rng,
  seatOrder: readonly number[],
): { seat: number; modules: ModuleId[] }[] {
  const modules = rng.shuffle(MODULE_IDS);
  const seats = rng.shuffle(seatOrder);
  const firstSeat = seats[0]!;
  const firstModules = modules.slice(0, 2);
  const secondModules = modules.slice(2);

  return seatOrder
    .map((seat) => ({
      seat,
      modules: seat === firstSeat ? firstModules : secondModules,
    }))
    .sort((left, right) => left.seat - right.seat);
}

function fallbackClues(
  solution: Solution,
  zones: readonly ZoneState[],
  candidates: readonly Candidate[],
): ClueCandidate[] {
  return fallbackClueSpecs(solution).map((spec) => ({
    ...clueFromSpec(spec.kind, spec.args),
    mask: candidates.map((candidate) =>
      clueTrue(spec.kind, spec.args, candidate, zones),
    ),
  }));
}

function fillToTarget(
  selected: ClueCandidate[],
  pool: readonly ClueCandidate[],
  target: number,
): ClueCandidate[] {
  if (selected.length >= target) return selected;
  const chosen = new Set(selected.map((clue) => `${clue.kind}:${JSON.stringify(clue.args)}`));
  const result = [...selected];
  for (const clue of pool) {
    if (result.length >= target) break;
    const key = `${clue.kind}:${JSON.stringify(clue.args)}`;
    if (chosen.has(key)) continue;
    // 避免加入与已选线索几乎重复的 mask。
    if (result.some((item) => item.mask.every((value, index) => value === clue.mask[index]))) {
      continue;
    }
    chosen.add(key);
    result.push(clue);
  }
  return result;
}

function distributeClues(
  rng: Rng,
  clues: readonly ClueCandidate[],
  seatOrder: readonly number[],
  candidateCount: number,
): { clue: ClueCandidate; ownerSeat: number }[] | null {
  if (clues.length === 0) return null;

  for (let attempt = 0; attempt < 200; attempt += 1) {
    const shuffled = rng.shuffle(clues);
    const buckets: ClueCandidate[][] = seatOrder.map(() => []);
    shuffled.forEach((clue, index) => {
      buckets[index % seatOrder.length]!.push(clue);
    });
    if (buckets.some((bucket) => bucket.length > COOP_CLUES_MAX)) continue;
    if (
      buckets.every(
        (bucket) => candidateCountWithClues(bucket, candidateCount) > 1,
      )
    ) {
      return shuffled.map((clue, index) => ({
        clue,
        ownerSeat: seatOrder[index % seatOrder.length]!,
      }));
    }
  }

  return null;
}

function toClueStates(
  assigned: readonly { clue: ClueCandidate; ownerSeat: number }[],
): ClueState[] {
  const sorted = [...assigned].sort(
    (left, right) => left.ownerSeat - right.ownerSeat,
  );
  return sorted.map((item, index) => ({
    id: `c${index}`,
    ownerSeat: item.ownerSeat,
    kind: item.clue.kind,
    args: item.clue.args,
    text: item.clue.text,
    shared: false,
  }));
}

export interface GeneratedPuzzle {
  zones: ZoneState[];
  obstacles: Obstacle[];
  modules: ModuleState[];
  authorities: { seat: number; modules: ModuleId[] }[];
  clues: ClueState[];
  solution: Solution;
}

function buildPuzzle(
  seed: string,
  seatOrder: readonly number[],
): GeneratedPuzzle {
  const rng = new Rng(seed);
  const origins = chooseZoneOrigins(rng);
  const zones: ZoneState[] = origins.map((origin, index) => ({
    id: index,
    name: ZONE_NAMES[index] ?? `区 ${index + 1}`,
    cells: zoneCells(origin),
    requirement: rng.int(0, 3),
    mark: null,
  }));
  const obstacles = chooseObstacles(rng, zones);
  const candidates = enumerateCandidates(zones, obstacles);

  const moduleOrder = rng.shuffle(MODULE_IDS);
  const solution: Solution = {
    zoneModule: zones.map((_, index) => moduleOrder[index]!),
    zoneCell: zones.map((zone) => {
      const free = freeCellIndices(zone, obstacles);
      return rng.pick(free);
    }),
  };
  const trueIndex = candidates.findIndex((candidate) =>
    sameCandidate(candidate, solution),
  );
  if (trueIndex < 0) throw new Error("generated solution is not a candidate");

  const pool = buildCluePool(solution, zones, candidates, trueIndex);
  let selected = selectUniqueClues(pool, candidates.length, trueIndex);

  if (
    selected.length === 0 ||
    candidateCountWithClues(selected, candidates.length) !== 1 ||
    selected.length > COOP_CLUES_MAX * 2
  ) {
    selected = fallbackClues(solution, zones, candidates);
  } else {
    selected = fillToTarget(
      selected,
      pool,
      Math.min(COOP_CLUES_PER_PLAYER * seatOrder.length, COOP_CLUES_MAX * 2),
    );
  }

  let assigned = distributeClues(rng, selected, seatOrder, candidates.length);
  if (!assigned) {
    const fallback = fallbackClues(solution, zones, candidates);
    assigned = distributeClues(rng, fallback, seatOrder, candidates.length);
    if (!assigned) {
      // 固定回退的 3 条模块-区 + 3 条区-格精确线索天然满足：
      // 并集唯一，但任一玩家都缺少另一半信息。这里按 3/3 确定性分配。
      assigned = fallback.map((clue, index) => ({
        clue,
        ownerSeat: seatOrder[index < COOP_ZONE_COUNT ? 0 : 1]!,
      }));
    }
  }
  if (!assigned) {
    throw new Error("unable to distribute clues without a solo solve");
  }

  const modules: ModuleState[] = MODULE_IDS.map((id) => ({
    id,
    orientation: rng.int(0, 3),
    zone: null,
    cell: null,
  }));

  return {
    zones,
    obstacles,
    modules,
    authorities: assignAuthorities(rng, seatOrder),
    clues: toClueStates(assigned),
    solution,
  };
}

/**
 * 确定性生成：同一 seed + 座位顺序必得同一棋盘/解/线索。
 * 先尝试信息效率更高的贪心线索；分配失败时回退到固定模板。
 */
export function generatePuzzle(
  seed: string,
  seatOrder: readonly number[],
): GeneratedPuzzle {
  if (seatOrder.length !== 2) {
    throw new Error("coop-station vertical slice requires exactly two players");
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      return buildPuzzle(`${seed}:gen:${attempt}`, seatOrder);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("unable to generate coop-station puzzle");
}
