import {
  COLUMN_LABELS,
  MODULE_IDS,
  ZONE_CELL_LABELS,
  ZONE_NAMES,
  manhattan,
  type Cell,
  type ClueArgs,
  type ClueKind,
  type ModuleId,
  type Solution,
  type ZoneState,
} from "./types";

export interface Candidate {
  zoneModule: ModuleId[];
  zoneCell: number[];
}

export interface ClueCandidate {
  kind: ClueKind;
  args: ClueArgs;
  text: string;
  /** 与 candidates 数组一一对应：该候选是否满足此线索。 */
  mask: boolean[];
}

function moduleLabel(module: ModuleId): string {
  return module;
}

function zoneLabel(zone: number): string {
  return ZONE_NAMES[zone] ?? `区 ${zone + 1}`;
}

function moduleCellOf(
  candidate: Candidate,
  zones: readonly ZoneState[],
  module: ModuleId,
): Cell {
  for (let zone = 0; zone < candidate.zoneModule.length; zone += 1) {
    if (candidate.zoneModule[zone] !== module) continue;
    const cellIndex = candidate.zoneCell[zone];
    const zoneState = zones[zone];
    if (cellIndex === undefined || !zoneState) {
      throw new Error("candidate references an invalid zone cell");
    }
    const cell = zoneState.cells[cellIndex];
    if (!cell) throw new Error("candidate references a missing board cell");
    return cell;
  }
  throw new Error(`candidate is missing module ${module}`);
}

function argsNumber(args: ClueArgs, key: string): number {
  const value = args[key];
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw new Error(`clue arg ${key} must be an integer`);
  }
  return value;
}

function argsModule(args: ClueArgs, key: string): ModuleId {
  const value = args[key];
  if (
    typeof value !== "string" ||
    !(MODULE_IDS as readonly string[]).includes(value)
  ) {
    throw new Error(`clue arg ${key} must be a module id`);
  }
  return value as ModuleId;
}

/**
 * 判断一条线索对候选解是否为真。线索只描述真实解，不存在假线索；
 * 这里的“候选”用于生成与唯一性检查，不进入对局状态。
 */
export function clueTrue(
  kind: ClueKind,
  args: ClueArgs,
  candidate: Candidate,
  zones: readonly ZoneState[],
): boolean {
  switch (kind) {
    case "module-in-zone": {
      const moduleId = argsModule(args, "module");
      const zone = argsNumber(args, "zone");
      return candidate.zoneModule[zone] === moduleId;
    }
    case "module-not-in-zone": {
      const moduleId = argsModule(args, "module");
      const zone = argsNumber(args, "zone");
      return candidate.zoneModule[zone] !== moduleId;
    }
    case "zone-cell-row": {
      const zone = argsNumber(args, "zone");
      const row = argsNumber(args, "row");
      const cellIndex = candidate.zoneCell[zone];
      return cellIndex !== undefined && Math.floor(cellIndex / 2) === row;
    }
    case "zone-cell-col": {
      const zone = argsNumber(args, "zone");
      const col = argsNumber(args, "col");
      const cellIndex = candidate.zoneCell[zone];
      return cellIndex !== undefined && cellIndex % 2 === col;
    }
    case "zone-cell-exact": {
      const zone = argsNumber(args, "zone");
      const cell = argsNumber(args, "cell");
      return candidate.zoneCell[zone] === cell;
    }
    case "module-global-row": {
      const moduleId = argsModule(args, "module");
      const row = argsNumber(args, "row");
      return moduleCellOf(candidate, zones, moduleId).row === row;
    }
    case "module-global-col": {
      const moduleId = argsModule(args, "module");
      const col = argsNumber(args, "col");
      return moduleCellOf(candidate, zones, moduleId).col === col;
    }
    case "module-not-global-row": {
      const moduleId = argsModule(args, "module");
      const row = argsNumber(args, "row");
      return moduleCellOf(candidate, zones, moduleId).row !== row;
    }
    case "module-distance": {
      const a = argsModule(args, "a");
      const b = argsModule(args, "b");
      const min = argsNumber(args, "min");
      return (
        manhattan(
          moduleCellOf(candidate, zones, a),
          moduleCellOf(candidate, zones, b),
        ) >= min
      );
    }
    case "modules-same-row": {
      const a = argsModule(args, "a");
      const b = argsModule(args, "b");
      return (
        moduleCellOf(candidate, zones, a).row ===
        moduleCellOf(candidate, zones, b).row
      );
    }
    case "modules-different-col": {
      const a = argsModule(args, "a");
      const b = argsModule(args, "b");
      return (
        moduleCellOf(candidate, zones, a).col !==
        moduleCellOf(candidate, zones, b).col
      );
    }
  }
}

export function clueText(kind: ClueKind, args: ClueArgs): string {
  switch (kind) {
    case "module-in-zone":
      return `${moduleLabel(argsModule(args, "module"))} 的接口在 ${zoneLabel(
        argsNumber(args, "zone"),
      )} 区。`;
    case "module-not-in-zone":
      return `${moduleLabel(argsModule(args, "module"))} 的接口不在 ${zoneLabel(
        argsNumber(args, "zone"),
      )} 区。`;
    case "zone-cell-row": {
      const row = argsNumber(args, "row");
      return `${zoneLabel(argsNumber(args, "zone"))} 区的接口在${
        row === 0 ? "上排" : "下排"
      }。`;
    }
    case "zone-cell-col": {
      const col = argsNumber(args, "col");
      return `${zoneLabel(argsNumber(args, "zone"))} 区的接口在${
        col === 0 ? "左列" : "右列"
      }。`;
    }
    case "zone-cell-exact": {
      const cell = argsNumber(args, "cell");
      return `${zoneLabel(argsNumber(args, "zone"))} 区的接口在${
        ZONE_CELL_LABELS[cell] ?? "未知格"
      }。`;
    }
    case "module-global-row":
      return `${moduleLabel(argsModule(args, "module"))} 的接口在第 ${
        argsNumber(args, "row") + 1
      } 行。`;
    case "module-global-col":
      return `${moduleLabel(argsModule(args, "module"))} 的接口在 ${
        COLUMN_LABELS[argsNumber(args, "col")] ?? "?"
      } 列。`;
    case "module-not-global-row":
      return `${moduleLabel(argsModule(args, "module"))} 的接口不在第 ${
        argsNumber(args, "row") + 1
      } 行。`;
    case "module-distance":
      return `${moduleLabel(argsModule(args, "a"))} 与 ${moduleLabel(
        argsModule(args, "b"),
      )} 的接口曼哈顿距离 ≥ ${argsNumber(args, "min")}。`;
    case "modules-same-row":
      return `${moduleLabel(argsModule(args, "a"))} 与 ${moduleLabel(
        argsModule(args, "b"),
      )} 的接口在同一行。`;
    case "modules-different-col":
      return `${moduleLabel(argsModule(args, "a"))} 与 ${moduleLabel(
        argsModule(args, "b"),
      )} 的接口不在同一列。`;
  }
}

function enumerateClueSpecs(
  solution: Solution,
  zones: readonly ZoneState[],
): { kind: ClueKind; args: ClueArgs }[] {
  const specs: { kind: ClueKind; args: ClueArgs }[] = [];
  const push = (kind: ClueKind, args: ClueArgs) => specs.push({ kind, args });

  for (let zone = 0; zone < solution.zoneModule.length; zone += 1) {
    const moduleId = solution.zoneModule[zone];
    if (!moduleId) continue;
    push("module-in-zone", { module: moduleId, zone });
    for (const other of MODULE_IDS) {
      if (other !== moduleId) {
        push("module-not-in-zone", { module: other, zone });
      }
    }
    const cellIndex = solution.zoneCell[zone];
    if (cellIndex === undefined) continue;
    push("zone-cell-row", { zone, row: Math.floor(cellIndex / 2) });
    push("zone-cell-col", { zone, col: cellIndex % 2 });
    push("zone-cell-exact", { zone, cell: cellIndex });
  }

  for (const moduleId of MODULE_IDS) {
    let cell: Cell | null = null;
    for (let zone = 0; zone < solution.zoneModule.length; zone += 1) {
      if (solution.zoneModule[zone] !== moduleId) continue;
      const cellIndex = solution.zoneCell[zone];
      const zoneState = zones[zone];
      if (cellIndex !== undefined && zoneState) {
        cell = zoneState.cells[cellIndex] ?? null;
      }
    }
    if (!cell) continue;
    push("module-global-row", { module: moduleId, row: cell.row });
    push("module-global-col", { module: moduleId, col: cell.col });
    for (let row = 0; row < 6; row += 1) {
      if (row !== cell.row) {
        push("module-not-global-row", { module: moduleId, row });
      }
    }
  }

  for (let aIndex = 0; aIndex < MODULE_IDS.length; aIndex += 1) {
    for (let bIndex = aIndex + 1; bIndex < MODULE_IDS.length; bIndex += 1) {
      const a = MODULE_IDS[aIndex];
      const b = MODULE_IDS[bIndex];
      if (!a || !b) continue;
      let aCell: Cell | null = null;
      let bCell: Cell | null = null;
      for (let zone = 0; zone < solution.zoneModule.length; zone += 1) {
        const cellIndex = solution.zoneCell[zone];
        const zoneState = zones[zone];
        if (cellIndex === undefined || !zoneState) continue;
        const cell = zoneState.cells[cellIndex] ?? null;
        if (solution.zoneModule[zone] === a) aCell = cell;
        if (solution.zoneModule[zone] === b) bCell = cell;
      }
      if (!aCell || !bCell) continue;
      const distance = manhattan(aCell, bCell);
      push("module-distance", { a, b, min: distance });
      if (aCell.row === bCell.row) push("modules-same-row", { a, b });
      if (aCell.col !== bCell.col) push("modules-different-col", { a, b });
    }
  }

  return specs;
}

/**
 * 生成对真实解为真的线索池，并为每个候选解计算 mask。
 * 过滤掉“所有候选都满足”（没有信息量）和“没有候选满足”（不可能）的线索。
 */
export function buildCluePool(
  solution: Solution,
  zones: readonly ZoneState[],
  candidates: readonly Candidate[],
  trueIndex: number,
): ClueCandidate[] {
  const specs = enumerateClueSpecs(solution, zones);
  const seen = new Set<string>();
  const pool: ClueCandidate[] = [];

  for (const spec of specs) {
    const key = `${spec.kind}:${JSON.stringify(spec.args)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const mask = candidates.map((candidate) =>
      clueTrue(spec.kind, spec.args, candidate, zones),
    );
    if (!mask[trueIndex]) continue;
    if (!mask.some((value) => !value)) continue;
    pool.push({
      kind: spec.kind,
      args: spec.args,
      text: clueText(spec.kind, spec.args),
      mask,
    });
  }

  return pool;
}

function intersectMasks(
  clues: readonly ClueCandidate[],
  total: number,
): number[] {
  const alive: number[] = [];
  for (let index = 0; index < total; index += 1) {
    if (clues.every((clue) => clue.mask[index])) alive.push(index);
  }
  return alive;
}

/**
 * 贪心选择一组能唯一确定真实解的线索。
 * 先每次选能最大压缩候选集的线索，再做一次剪枝。
 */
export function selectUniqueClues(
  pool: readonly ClueCandidate[],
  candidateCount: number,
  trueIndex: number,
): ClueCandidate[] {
  let alive = Array.from({ length: candidateCount }, (_, index) => index);
  const selected: ClueCandidate[] = [];
  const used = new Set<number>();

  while (alive.length > 1 && selected.length < 12) {
    let bestIndex = -1;
    let bestAlive: number[] | null = null;
    for (let index = 0; index < pool.length; index += 1) {
      if (used.has(index)) continue;
      const clue = pool[index];
      if (!clue) continue;
      const nextAlive = alive.filter((candidate) => clue.mask[candidate]);
      if (nextAlive.length === 0 || nextAlive.length >= alive.length) continue;
      if (bestAlive === null || nextAlive.length < bestAlive.length) {
        bestAlive = nextAlive;
        bestIndex = index;
      }
    }
    if (bestIndex < 0 || bestAlive === null) break;
    const clue = pool[bestIndex];
    if (!clue) break;
    selected.push(clue);
    used.add(bestIndex);
    alive = bestAlive;
  }

  if (alive.length !== 1 || alive[0] !== trueIndex) return selected;

  // 剪枝：移除任何仍能保持唯一解的线索。
  let pruned = [...selected];
  for (let index = pruned.length - 1; index >= 0; index -= 1) {
    const without = pruned.filter((_, current) => current !== index);
    const remaining = intersectMasks(without, candidateCount);
    if (remaining.length === 1 && remaining[0] === trueIndex) {
      pruned = without;
    }
  }
  return pruned;
}

export function candidateCountWithClues(
  clues: readonly ClueCandidate[],
  candidateCount: number,
): number {
  return intersectMasks(clues, candidateCount).length;
}

/** 固定回退：3 条模块-区 + 3 条区-格精确线索；并集唯一，任一玩家都不独解。 */
export function fallbackClueSpecs(
  solution: Solution,
): { kind: ClueKind; args: ClueArgs }[] {
  const specs: { kind: ClueKind; args: ClueArgs }[] = [];
  for (let zone = 0; zone < solution.zoneModule.length; zone += 1) {
    const moduleId = solution.zoneModule[zone];
    const cell = solution.zoneCell[zone];
    if (!moduleId || cell === undefined) continue;
    specs.push({ kind: "module-in-zone", args: { module: moduleId, zone } });
  }
  for (let zone = 0; zone < solution.zoneCell.length; zone += 1) {
    const cell = solution.zoneCell[zone];
    if (cell === undefined) continue;
    specs.push({ kind: "zone-cell-exact", args: { zone, cell } });
  }
  return specs;
}

export function clueFromSpec(
  kind: ClueKind,
  args: ClueArgs,
): { kind: ClueKind; args: ClueArgs; text: string } {
  return { kind, args, text: clueText(kind, args) };
}
