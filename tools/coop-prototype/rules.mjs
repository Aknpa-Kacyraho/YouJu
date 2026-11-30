/**
 * 《共谋》2p 本地原型规则。
 * 完全自包含：不 import 项目源码，不依赖浏览器/Node API。
 * 生成与故障均由 seed 确定性派生；不使用 Math.random / Date.now。
 */

export const PLAYER_COUNT = 2;
export const ROUNDS_TOTAL = 8;
export const PRESSURE_MAX = 3;
export const CLUES_PER_PLAYER = 3;
export const FAULT_ROUNDS = [2, 4, 6];
export const ZONE_NAMES = ["α", "β", "γ"];
export const MODULE_IDS = ["O2", "PWR", "ESC"];
export const ORIENTATION_ARROWS = ["↑", "→", "↓", "←"];

const BOARD_SIZE = 6;
const ZONE_SIZE = 2;

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function hashSeed(input) {
  let h = 1779033703 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    h = Math.imul(h ^ input.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

function createRng(seedText) {
  let a = hashSeed(String(seedText));
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int(max) {
      return Math.floor(next() * max);
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    shuffle(list) {
      const copy = [...list];
      for (let i = copy.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
  };
}

export function cellName(row, col) {
  return `${String.fromCharCode(65 + col)}${row + 1}`;
}

export function zoneName(zoneId) {
  return ZONE_NAMES[zoneId] ?? "?";
}

function cellKey(row, col) {
  return `${row}:${col}`;
}

function zoneCells(row, col) {
  return [
    { row, col },
    { row, col: col + 1 },
    { row: row + 1, col },
    { row: row + 1, col: col + 1 },
  ];
}

function rectOverlaps(a, b) {
  return (
    a.row < b.row + ZONE_SIZE &&
    a.row + ZONE_SIZE > b.row &&
    a.col < b.col + ZONE_SIZE &&
    a.col + ZONE_SIZE > b.col
  );
}

function buildZones(rng) {
  const candidates = [];
  for (let row = 0; row <= BOARD_SIZE - ZONE_SIZE; row += 1) {
    for (let col = 0; col <= BOARD_SIZE - ZONE_SIZE; col += 1) {
      candidates.push({ row, col });
    }
  }
  const shuffled = rng.shuffle(candidates);
  const zones = [];
  for (const candidate of shuffled) {
    if (zones.some((zone) => rectOverlaps(candidate, zone.position))) continue;
    zones.push({ position: candidate, cells: zoneCells(candidate.row, candidate.col) });
    if (zones.length === 3) break;
  }
  if (zones.length !== 3) {
    throw new Error("无法生成 3 个不重叠目标区");
  }
  return zones;
}

function generateClues(rng, zones, solution) {
  const moduleOwner = rng.int(2);
  const clues = [];
  // 2p 固定模板：每人 3 条。模块线索与格子线索交叉分配，
  // 保证并集唯一、任何单人都不足以独解，同时避免“一人全模块 / 一人全格”。
  zones.forEach((zone, zoneIndex) => {
    const moduleId = solution.zoneModule[zoneIndex];
    clues.push({
      id: `c${clues.length}`,
      ownerSeat: zoneIndex === 2 ? 1 - moduleOwner : moduleOwner,
      kind: "module-in-zone",
      args: { module: moduleId, zone: zoneIndex },
      text: `${moduleId} 的接口在 ${zoneName(zoneIndex)} 区。`,
      shared: false,
    });
  });
  zones.forEach((zone, zoneIndex) => {
    const cellIndex = solution.zoneCell[zoneIndex];
    const cell = zone.cells[cellIndex];
    clues.push({
      id: `c${clues.length}`,
      ownerSeat: zoneIndex === 2 ? moduleOwner : 1 - moduleOwner,
      kind: "zone-cell-exact",
      args: { zone: zoneIndex, cell: cellIndex },
      text: `${zoneName(zoneIndex)} 区的接口在 ${cellName(cell.row, cell.col)}。`,
      shared: false,
    });
  });
  return clues;
}

function generateState(seed) {
  const rng = createRng(`${seed}:generation`);
  const zoneBases = buildZones(rng);

  const obstacles = [];
  const obstacleKeys = new Set();
  const zoneKeys = new Set(
    zoneBases.flatMap((zone) => zone.cells.map((cell) => cellKey(cell.row, cell.col))),
  );
  const outside = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      const key = cellKey(row, col);
      if (!zoneKeys.has(key)) outside.push({ row, col });
    }
  }
  const shuffledOutside = rng.shuffle(outside);
  const outsideCount = 3 + rng.int(2);
  for (let i = 0; i < outsideCount; i += 1) {
    const cell = shuffledOutside[i];
    obstacles.push({ ...cell, kind: rng.next() < 0.5 ? "rubble" : "leak" });
    obstacleKeys.add(cellKey(cell.row, cell.col));
  }

  for (const zone of zoneBases) {
    if (rng.next() < 0.55) {
      const cell = rng.pick(zone.cells);
      if (!obstacleKeys.has(cellKey(cell.row, cell.col))) {
        obstacles.push({ ...cell, kind: rng.next() < 0.5 ? "rubble" : "leak" });
        obstacleKeys.add(cellKey(cell.row, cell.col));
      }
    }
  }

  const zones = zoneBases.map((zone, index) => ({
    id: index,
    name: zoneName(index),
    cells: zone.cells,
    requirement: rng.int(4),
    mark: null,
    module: null,
  }));

  const freeCellsByZone = zones.map((zone) =>
    zone.cells
      .map((cell, index) => ({ ...cell, index }))
      .filter((cell) => !obstacleKeys.has(cellKey(cell.row, cell.col))),
  );

  const moduleOrder = rng.shuffle(MODULE_IDS);
  const zoneModule = moduleOrder;
  const zoneCell = freeCellsByZone.map((cells) => rng.pick(cells).index);

  const modules = MODULE_IDS.map((id) => ({
    id,
    orientation: rng.int(4),
  }));

  const shuffledForAuth = rng.shuffle(MODULE_IDS);
  const twoModuleSeat = rng.int(2);
  const authorities = [
    { seat: twoModuleSeat, modules: shuffledForAuth.slice(0, 2) },
    { seat: 1 - twoModuleSeat, modules: [shuffledForAuth[2]] },
  ].sort((left, right) => left.seat - right.seat);

  const clues = generateClues(rng, zones, {
    zoneModule,
    zoneCell,
  });

  return {
    version: 1,
    seed,
    playerCount: PLAYER_COUNT,
    phase: "comm",
    round: 1,
    roundsTotal: ROUNDS_TOTAL,
    roundStartSeat: 0,
    commSeat: 0,
    turnSeat: null,
    turnIndex: 0,
    pressure: 0,
    faults: 0,
    board: {
      size: BOARD_SIZE,
      zones,
      obstacles,
      leaks: [],
    },
    modules,
    cargo: [...MODULE_IDS],
    authorities,
    clues,
    solution: {
      zoneModule,
      zoneCell,
    },
    actionLog: [],
    outcome: null,
  };
}

export function createGame(seed, playerCount = PLAYER_COUNT) {
  if (playerCount !== PLAYER_COUNT) {
    throw new Error("本地原型只实现 2 人模式");
  }
  const normalized = String(seed || "").trim() || "playtest-01";
  return generateState(normalized);
}

export function currentPrivateSeat(state) {
  if (!state || state.phase === "finished") return null;
  return state.phase === "comm" ? state.commSeat : state.turnSeat;
}

function authorityFor(state, seat, moduleId) {
  const entry = state.authorities.find((item) => item.seat === seat);
  return Boolean(entry && entry.modules.includes(moduleId));
}

function moduleById(state, moduleId) {
  return state.modules.find((item) => item.id === moduleId);
}

function zoneIndexForModule(state, moduleId) {
  return state.board.zones.findIndex((zone) => zone.module === moduleId);
}

function findZoneCell(zone, cellIndex) {
  return zone?.cells[cellIndex] ?? null;
}

function hasObstacle(state, row, col) {
  return state.board.obstacles.some(
    (cell) => cell.row === row && cell.col === col,
  );
}

function hasLeak(state, row, col) {
  return state.board.leaks.some(
    (cell) => cell.row === row && cell.col === col,
  );
}

function isCellFree(state, row, col) {
  if (hasObstacle(state, row, col) || hasLeak(state, row, col)) return false;
  return !state.board.zones.some(
    (zone) => zone.mark !== null && zone.cells[zone.mark].row === row && zone.cells[zone.mark].col === col,
  );
}

function log(state, seat, type, text) {
  state.actionLog.push({
    round: state.round,
    seat,
    type,
    text,
  });
}

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

function advanceComm(state) {
  const nextSeat = (state.commSeat + 1) % state.playerCount;
  if (nextSeat === state.roundStartSeat) {
    state.phase = "action";
    state.commSeat = null;
    state.turnIndex = 0;
    state.turnSeat = state.roundStartSeat;
    return;
  }
  state.commSeat = nextSeat;
}

function freeCells(state) {
  const cells = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (isCellFree(state, row, col)) cells.push({ row, col });
    }
  }
  return cells;
}

function applyFault(state) {
  state.pressure += 1;
  state.faults += 1;
  const rng = createRng(`${state.seed}:fault:${state.faults}`);

  const available = freeCells(state);
  if (available.length > 0) {
    const zoneAvailable = state.board.zones.flatMap((zone) =>
      zone.cells.filter((cell) => isCellFree(state, cell.row, cell.col)),
    );
    const pool = rng.next() < 0.5 && zoneAvailable.length > 0
      ? zoneAvailable
      : available;
    const cell = rng.pick(pool);
    state.board.leaks.push({ row: cell.row, col: cell.col });
    log(state, null, "fault.leak", `临时泄漏出现在 ${cellName(cell.row, cell.col)}。`);
  }

  const installed = state.board.zones.filter((zone) => zone.module);
  if (installed.length > 0) {
    const zone = rng.pick(installed);
    const installedModule = moduleById(state, zone.module);
    if (installedModule) {
      installedModule.orientation = (installedModule.orientation + 1) % 4;
      log(
        state,
        null,
        "fault.rotate",
        `${zone.name} 区的 ${installedModule.id} 被旋转到 ${ORIENTATION_ARROWS[installedModule.orientation]}。`,
      );
    }
  }
  log(state, null, "fault.pressure", `压力升至 ${state.pressure}/${PRESSURE_MAX}。`);
}

function targetResults(state) {
  return state.board.zones.map((zone, index) => {
    const installedModule = zone.module ? moduleById(state, zone.module) : null;
    const moduleCorrect = zone.module === state.solution.zoneModule[index];
    const cellCorrect = zone.mark === state.solution.zoneCell[index];
    const orientationCorrect = Boolean(
      installedModule && installedModule.orientation === zone.requirement,
    );
    return {
      zone: index,
      module: zone.module,
      mark: zone.mark,
      moduleCorrect,
      cellCorrect,
      orientationCorrect,
      correct: moduleCorrect && cellCorrect && orientationCorrect,
    };
  });
}

function statsFromLog(state) {
  const actionsByType = {};
  const actionsBySeat = Array.from({ length: state.playerCount }, () => 0);
  let shares = 0;
  for (const entry of state.actionLog) {
    if (entry.type.startsWith("fault.")) continue;
    if (entry.type === "reveal") {
      shares += 1;
      continue;
    }
    if (entry.type === "skipComm") continue;
    actionsByType[entry.type] = (actionsByType[entry.type] ?? 0) + 1;
    if (entry.seat !== null) actionsBySeat[entry.seat] += 1;
  }
  return { actionsByType, actionsBySeat, shares, faults: state.faults };
}

function finish(state, reason, options = {}) {
  const results = targetResults(state);
  const completion = results.filter((result) => result.correct).length;
  const win = !options.forcedLoss && completion === 3;
  state.phase = "finished";
  state.commSeat = null;
  state.turnSeat = null;
  state.outcome = {
    win,
    winnerSeats: win ? [0, 1] : [],
    reason: win ? "全部目标完成，全队获胜" : reason,
    completion,
    targetResults: results,
    solution: state.solution,
    clues: state.clues,
    stats: statsFromLog(state),
  };
}

function advanceAction(state) {
  state.turnIndex += 1;
  if (state.turnIndex >= state.playerCount) {
    if (state.round >= state.roundsTotal) {
      finish(state, "回合耗尽，未完成全部目标");
      return;
    }
    if (FAULT_ROUNDS.includes(state.round)) {
      applyFault(state);
      if (state.pressure >= PRESSURE_MAX) {
        finish(state, "压力过高，空间站失效", { forcedLoss: true });
        return;
      }
    }
    state.round += 1;
    state.roundStartSeat = (state.round - 1) % state.playerCount;
    state.phase = "comm";
    state.commSeat = state.roundStartSeat;
    state.turnSeat = null;
    state.turnIndex = 0;
    return;
  }
  state.turnSeat =
    (state.roundStartSeat + state.turnIndex) % state.playerCount;
}

function applyComm(state, seat, action) {
  if (seat !== state.commSeat) {
    return fail("NOT_YOUR_TURN", "现在不是你的通讯阶段");
  }
  if (action.type === "reveal") {
    const clue = state.clues.find((item) => item.id === action.payload?.clueId);
    if (!clue) return fail("CLUE_NOT_FOUND", "线索不存在");
    if (clue.ownerSeat !== seat) return fail("CLUE_NOT_YOURS", "这不是你的线索");
    if (clue.shared) return fail("CLUE_ALREADY_SHARED", "这条线索已经公开");
    clue.shared = true;
    log(state, seat, "reveal", `玩家 ${seat + 1} 公开了一条线索。`);
    advanceComm(state);
    return { ok: true, state };
  }
  if (action.type === "skipComm") {
    log(state, seat, "skipComm", `玩家 ${seat + 1} 跳过公开。`);
    advanceComm(state);
    return { ok: true, state };
  }
  return fail("UNKNOWN_ACTION", "通讯阶段只能公开线索或跳过");
}

function applyActionPhase(state, seat, action) {
  if (seat !== state.turnSeat) {
    return fail("NOT_YOUR_TURN", "现在不是你的行动回合");
  }
  const payload = action.payload ?? {};
  switch (action.type) {
    case "mark": {
      const zoneIndex = Number(payload.zone);
      const cellIndex = Number(payload.cell);
      const zone = state.board.zones[zoneIndex];
      if (!zone) return fail("ZONE_NOT_FOUND", "目标区不存在");
      const cell = findZoneCell(zone, cellIndex);
      if (!cell) return fail("CELL_NOT_IN_ZONE", "格不在目标区内");
      if (hasObstacle(state, cell.row, cell.col) || hasLeak(state, cell.row, cell.col)) {
        return fail("CELL_BLOCKED", "该格被障碍或泄漏阻挡");
      }
      if (zone.mark === cellIndex) {
        return fail("NO_CHANGE", "该区已经标记在这里");
      }
      const hadModule = Boolean(zone.module);
      zone.mark = cellIndex;
      log(
        state,
        seat,
        "mark",
        hadModule
          ? `玩家 ${seat + 1} 将 ${zone.module} 移动到 ${zoneName(zoneIndex)} 区 ${cellName(cell.row, cell.col)}。`
          : `玩家 ${seat + 1} 标记 ${zoneName(zoneIndex)} 区 ${cellName(cell.row, cell.col)}。`,
      );
      break;
    }
    case "place": {
      const moduleId = payload.module;
      const zoneIndex = Number(payload.zone);
      const zone = state.board.zones[zoneIndex];
      if (!zone) return fail("ZONE_NOT_FOUND", "目标区不存在");
      const targetModule = moduleById(state, moduleId);
      if (!targetModule) return fail("MODULE_NOT_FOUND", "模块不存在");
      if (zone.module === moduleId) {
        return fail("MODULE_ALREADY_THERE", "模块已经在该区");
      }
      if (zone.mark === null) return fail("ZONE_NO_MARK", "目标区还没有标记");
      if (zone.module) return fail("ZONE_HAS_MODULE", "目标区已经安装了模块");
      const cell = findZoneCell(zone, zone.mark);
      if (!cell || hasObstacle(state, cell.row, cell.col) || hasLeak(state, cell.row, cell.col)) {
        return fail("CELL_BLOCKED", "目标格不自由");
      }
      const fromCargo = state.cargo.includes(moduleId);
      if (fromCargo && !authorityFor(state, seat, moduleId)) {
        return fail("MODULE_NOT_AUTHORIZED", `你没有安装 ${moduleId} 的授权`);
      }
      const sourceZone = zoneIndexForModule(state, moduleId);
      if (fromCargo) {
        state.cargo = state.cargo.filter((id) => id !== moduleId);
      } else if (sourceZone >= 0) {
        state.board.zones[sourceZone].module = null;
      }
      zone.module = moduleId;
      log(
        state,
        seat,
        "place",
        `玩家 ${seat + 1} 将 ${moduleId} 放到 ${zoneName(zoneIndex)} 区。`,
      );
      break;
    }
    case "rotate": {
      const targetModule = moduleById(state, payload.module);
      if (!targetModule) return fail("MODULE_NOT_FOUND", "模块不存在");
      targetModule.orientation = (targetModule.orientation + 1) % 4;
      log(
        state,
        seat,
        "rotate",
        `玩家 ${seat + 1} 将 ${targetModule.id} 旋转到 ${ORIENTATION_ARROWS[targetModule.orientation]}。`,
      );
      break;
    }
    case "swap": {
      const a = payload.a;
      const b = payload.b;
      if (!a || !b || a === b) return fail("INVALID_PAYLOAD", "请选择两个不同模块");
      const moduleA = moduleById(state, a);
      const moduleB = moduleById(state, b);
      if (!moduleA || !moduleB) return fail("MODULE_NOT_FOUND", "模块不存在");
      const zoneA = zoneIndexForModule(state, a);
      const zoneB = zoneIndexForModule(state, b);
      const cargoA = state.cargo.includes(a);
      const cargoB = state.cargo.includes(b);
      if (cargoA && cargoB) {
        return fail("INVALID_PAYLOAD", "两个模块都在货舱，不能交换");
      }
      if (cargoA) {
        if (!authorityFor(state, seat, a)) {
          return fail("MODULE_NOT_AUTHORIZED", `你没有安装 ${a} 的授权`);
        }
        state.cargo = state.cargo.filter((id) => id !== a);
        state.cargo.push(b);
        state.board.zones[zoneB].module = a;
      } else if (cargoB) {
        if (!authorityFor(state, seat, b)) {
          return fail("MODULE_NOT_AUTHORIZED", `你没有安装 ${b} 的授权`);
        }
        state.cargo = state.cargo.filter((id) => id !== b);
        state.cargo.push(a);
        state.board.zones[zoneA].module = b;
      } else {
        state.board.zones[zoneA].module = b;
        state.board.zones[zoneB].module = a;
      }
      log(state, seat, "swap", `玩家 ${seat + 1} 交换了 ${a} 与 ${b} 的位置。`);
      break;
    }
    case "repair": {
      if (payload.target === "pressure") {
        if (state.pressure <= 0) return fail("NO_PRESSURE", "当前没有压力可修");
        state.pressure -= 1;
        log(state, seat, "repair", `玩家 ${seat + 1} 修复了压力。`);
      } else if (payload.target === "leak") {
        const row = Number(payload.row);
        const col = Number(payload.col);
        const index = state.board.leaks.findIndex(
          (cell) => cell.row === row && cell.col === col,
        );
        if (index < 0) return fail("NO_LEAK", "该格没有泄漏");
        state.board.leaks.splice(index, 1);
        log(state, seat, "repair", `玩家 ${seat + 1} 修复了 ${cellName(row, col)} 的泄漏。`);
      } else {
        return fail("INVALID_PAYLOAD", "请选择压力或泄漏");
      }
      break;
    }
    case "pass":
      log(state, seat, "pass", `玩家 ${seat + 1} 跳过行动。`);
      break;
    default:
      return fail("UNKNOWN_ACTION", "未知行动");
  }
  advanceAction(state);
  return { ok: true, state };
}

export function applyAction(state, seat, action) {
  if (!state || state.phase === "finished") {
    return fail("FINISHED", "对局已经结束");
  }
  const next = clone(state);
  if (next.phase === "comm") return applyComm(next, seat, action);
  if (next.phase === "action") return applyActionPhase(next, seat, action);
  return fail("INVALID_STATE", "对局状态异常");
}

function stripClue(clue) {
  return {
    id: clue.id,
    ownerSeat: clue.ownerSeat,
    kind: clue.kind,
    args: clue.args,
    text: clue.text,
    shared: clue.shared,
  };
}

export function viewFor(state, seat) {
  const modules = state.modules.map((item) => ({ ...item }));
  const publicClues = state.clues.filter((clue) => clue.shared).map(stripClue);
  const privateClues = state.clues
    .filter((clue) => clue.ownerSeat === seat)
    .map(stripClue);
  const clueCounts = Array.from({ length: state.playerCount }, (_, index) =>
    state.clues.filter((clue) => clue.ownerSeat === index && !clue.shared).length,
  );
  const orientationMatches = state.board.zones.filter((zone) => {
    const installedModule = modules.find((item) => item.id === zone.module);
    return installedModule && installedModule.orientation === zone.requirement;
  }).length;
  return {
    playerCount: state.playerCount,
    phase: state.phase,
    round: state.round,
    roundsTotal: state.roundsTotal,
    commSeat: state.commSeat,
    turnSeat: state.turnSeat,
    pressure: state.pressure,
    faults: state.faults,
    board: {
      size: state.board.size,
      zones: state.board.zones.map((zone) => ({ ...zone, cells: [...zone.cells] })),
      obstacles: state.board.obstacles.map((cell) => ({ ...cell })),
      leaks: state.board.leaks.map((cell) => ({ ...cell })),
    },
    modules,
    cargo: [...state.cargo],
    authorities: state.authorities.map((entry) => ({ ...entry, modules: [...entry.modules] })),
    publicClues,
    privateClues,
    clueCounts,
    installedCount: state.board.zones.filter((zone) => zone.module).length,
    orientationMatches,
    actionLog: state.actionLog.map((entry) => ({ ...entry })),
    outcome: state.phase === "finished" ? clone(state.outcome) : null,
  };
}

function permutations(list) {
  if (list.length <= 1) return [list];
  const result = [];
  list.forEach((item, index) => {
    const rest = [...list.slice(0, index), ...list.slice(index + 1)];
    for (const perm of permutations(rest)) result.push([item, ...perm]);
  });
  return result;
}

/**
 * 测试辅助：枚举全部候选解（模块排列 × 每区自由格）。
 * UI 不使用；self-test 用于验证线索并集唯一、单人不足。
 */
export function listSolutionCandidates(state) {
  const freeByZone = state.board.zones.map((zone) =>
    zone.cells
      .map((cell, index) => ({ ...cell, index }))
      .filter(
        (cell) =>
          !state.board.obstacles.some(
            (obstacle) => obstacle.row === cell.row && obstacle.col === cell.col,
          ),
      )
      .map((cell) => cell.index),
  );
  const cellCombos = [];
  for (const a of freeByZone[0]) {
    for (const b of freeByZone[1]) {
      for (const c of freeByZone[2]) {
        cellCombos.push([a, b, c]);
      }
    }
  }
  return permutations(MODULE_IDS).flatMap((zoneModule) =>
    cellCombos.map((zoneCell) => ({
      zoneModule: [...zoneModule],
      zoneCell: [...zoneCell],
    })),
  );
}
