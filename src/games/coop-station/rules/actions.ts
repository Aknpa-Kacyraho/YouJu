import { z } from "zod";
import type {
  ActionContext,
  GameAction,
  GameOutcome,
  GameResult,
  StateChange,
} from "../../contract";
import { nextInt, type RngState } from "../../shared/rng";
import {
  COOP_MAX_PRESSURE,
  MODULE_IDS,
  cellKey,
  cellLabel,
  findModuleAt,
  isLeakAt,
  isObstacleAt,
  moduleById,
  sameCell,
  turnSeatOf,
  zoneById,
  zoneCellAt,
  type Cell,
  type CoopStationState,
  type ModuleId,
  type ModuleState,
  type Obstacle,
  type SeatStats,
  type ZoneState,
} from "./types";

const moduleSchema = z.enum(MODULE_IDS);

const revealSchema = z.object({
  clueId: z.string().min(1).max(32),
});

const markSchema = z.object({
  zone: z.number().int().min(0).max(2),
  cell: z.number().int().min(0).max(3),
});

const placeSchema = z.object({
  module: moduleSchema,
  zone: z.number().int().min(0).max(2),
});

const rotateSchema = z.object({
  module: moduleSchema,
});

const swapSchema = z.object({
  a: moduleSchema,
  b: moduleSchema,
});

const repairSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("pressure") }),
  z.object({
    target: z.literal("leak"),
    cell: z.object({
      row: z.number().int().min(0).max(5),
      col: z.number().int().min(0).max(5),
    }),
  }),
]);

const passSchema = z.object({});

function error(code: string, message: string) {
  return {
    ok: false as const,
    error: { code, message },
  };
}

function appendLog(log: readonly string[], line: string): string[] {
  return [...log, line].slice(-120);
}

function updateStats(
  stats: readonly SeatStats[],
  seat: number,
  change: { actions?: number; reveals?: number },
): SeatStats[] {
  return stats.map((entry) =>
    entry.seat === seat
      ? {
          ...entry,
          actions: entry.actions + (change.actions ?? 0),
          reveals: entry.reveals + (change.reveals ?? 0),
        }
      : entry,
  );
}

function isAuthorized(
  state: CoopStationState,
  seat: number,
  module: ModuleId,
): boolean {
  return state.authorities.some(
    (authority) =>
      authority.seat === seat && authority.modules.includes(module),
  );
}

function moduleCell(
  modules: readonly ModuleState[],
  zones: readonly ZoneState[],
  id: ModuleId,
): Cell | null {
  const moduleState = modules.find((item) => item.id === id);
  if (!moduleState || moduleState.zone === null || moduleState.cell === null) {
    return null;
  }
  const zone = zones[moduleState.zone];
  if (!zone) return null;
  return zoneCellAt(zone, moduleState.cell);
}

function countCorrectZones(state: CoopStationState): number {
  return state.board.zones.filter((zone) => {
    const moduleState = state.modules.find((item) => item.zone === zone.id);
    const solutionCell = state.solution.zoneCell[zone.id];
    return (
      moduleState !== undefined &&
      solutionCell !== undefined &&
      moduleState.id === state.solution.zoneModule[zone.id] &&
      moduleState.cell === solutionCell &&
      zone.mark === solutionCell &&
      moduleState.orientation === zone.requirement
    );
  }).length;
}

export function zoneResults(state: CoopStationState) {
  return state.board.zones.map((zone) => {
    const moduleState = state.modules.find((item) => item.zone === zone.id);
    const solutionCell = state.solution.zoneCell[zone.id];
    const moduleCorrect =
      moduleState !== undefined &&
      moduleState.id === state.solution.zoneModule[zone.id];
    const cellCorrect =
      solutionCell !== undefined &&
      moduleState?.cell === solutionCell &&
      zone.mark === solutionCell;
    const orientationCorrect =
      moduleState !== undefined &&
      moduleState.orientation === zone.requirement;
    return {
      zone: zone.id,
      name: zone.name,
      module: moduleCorrect,
      cell: cellCorrect,
      orientation: orientationCorrect,
      correct: moduleCorrect && cellCorrect && orientationCorrect,
    };
  });
}

function finishGame(
  state: CoopStationState,
  failureReason: string | null,
): StateChange<CoopStationState> {
  const completion = countCorrectZones(state);
  const won = failureReason === null && completion === state.board.zones.length;
  const reason =
    failureReason ??
    (won ? "全部目标完成" : "回合耗尽，未完成全部目标");
  const results = zoneResults(state);
  const log = appendLog(
    state.log,
    won ? "对局结束：全队修复空间站，获胜。" : `对局结束：任务失败（${reason}）。`,
  );

  const outcome: GameOutcome = {
    winnerSeats: won ? [...state.seatOrder] : [],
    reason,
    summary: {
      completion,
      correctZones: completion,
      failureReason,
      solution: {
        zoneModule: [...state.solution.zoneModule],
        zoneCell: [...state.solution.zoneCell],
      },
      zoneResults: results,
      stats: state.stats.map((entry) => ({ ...entry })),
    },
  };

  return {
    state: {
      ...state,
      phase: "finished",
      completion,
      failureReason,
      log,
    },
    outcome,
  };
}

function freeCells(state: CoopStationState): {
  zoneCells: Cell[];
  outsideCells: Cell[];
  allCells: Cell[];
} {
  const occupied = new Set<string>();
  for (const obstacle of state.board.obstacles) occupied.add(cellKey(obstacle));
  for (const leak of state.board.leaks) occupied.add(cellKey(leak));
  for (const moduleState of state.modules) {
    if (moduleState.zone === null || moduleState.cell === null) continue;
    const zone = state.board.zones[moduleState.zone];
    const cell = zone ? zoneCellAt(zone, moduleState.cell) : null;
    if (cell) occupied.add(cellKey(cell));
  }
  for (const zone of state.board.zones) {
    if (zone.mark === null) continue;
    const cell = zoneCellAt(zone, zone.mark);
    if (cell) occupied.add(cellKey(cell));
  }

  const allCells: Cell[] = [];
  for (let row = 0; row < 6; row += 1) {
    for (let col = 0; col < 6; col += 1) {
      if (!occupied.has(cellKey({ row, col }))) allCells.push({ row, col });
    }
  }

  const zoneKeys = new Set(
    state.board.zones.flatMap((zone) =>
      zone.cells.map((cell) => cellKey(cell)),
    ),
  );
  const zoneCells = allCells.filter((cell) => zoneKeys.has(cellKey(cell)));
  const outsideCells = allCells.filter((cell) => !zoneKeys.has(cellKey(cell)));
  return { zoneCells, outsideCells, allCells };
}

function applyFault(state: CoopStationState): CoopStationState {
  const faultNumber = state.faults + 1;
  let rng: RngState = {
    seed: `${state.seed}:fault:${faultNumber}`,
    counter: 0,
  };
  const int = (min: number, max: number): number => {
    const step = nextInt(rng, min, max);
    rng = step.next;
    return step.value;
  };

  const free = freeCells(state);
  let leakCell: Cell | null = null;
  const preferZone = int(0, 1) === 0 && free.zoneCells.length > 0;
  const pool = preferZone
    ? free.zoneCells
    : free.outsideCells.length > 0
      ? free.outsideCells
      : free.allCells;
  if (pool.length > 0) {
    leakCell = pool[int(0, pool.length - 1)] ?? null;
  }

  const installed = state.modules.filter(
    (module) => module.zone !== null && module.cell !== null,
  );
  const rotated =
    installed.length > 0 ? installed[int(0, installed.length - 1)] ?? null : null;

  const nextModules = rotated
    ? state.modules.map((module) =>
        module.id === rotated.id
          ? { ...module, orientation: (module.orientation + 1) % 4 }
          : module,
      )
    : state.modules;

  const notes: string[] = ["压力 +1"];
  if (leakCell) notes.push(`临时泄漏 ${cellLabel(leakCell)}`);
  if (rotated) notes.push(`${rotated.id} 朝向偏移`);

  return {
    ...state,
    pressure: state.pressure + 1,
    faults: faultNumber,
    board: {
      ...state.board,
      leaks: leakCell ? [...state.board.leaks, leakCell] : state.board.leaks,
    },
    modules: nextModules,
    log: appendLog(state.log, `第 ${state.round} 回合故障：${notes.join("；")}。`),
  };
}

function advanceAfterAction(
  state: CoopStationState,
): StateChange<CoopStationState> {
  const playerCount = state.seatOrder.length;
  const nextTurnIndex = state.turnIndex + 1;
  if (nextTurnIndex < playerCount) {
    return { state: { ...state, turnIndex: nextTurnIndex } };
  }

  if (state.round >= state.totalRounds) {
    return finishGame({ ...state, turnIndex: 0 }, null);
  }

  let ended: CoopStationState = {
    ...state,
    turnIndex: 0,
    revealedThisRound: [],
  };

  // 第 2/4/6 回合结束触发故障；最后一回合已在上面直接结算。
  if (state.round % 2 === 0) {
    ended = applyFault(ended);
    if (ended.pressure >= COOP_MAX_PRESSURE) {
      return finishGame(ended, "压力过高，空间站失效");
    }
  }

  return { state: { ...ended, round: state.round + 1 } };
}

function boardActionResult(
  state: CoopStationState,
  seat: number,
  next: CoopStationState,
  logLine: string,
): GameResult<StateChange<CoopStationState>> {
  const withStats: CoopStationState = {
    ...next,
    stats: updateStats(next.stats, seat, { actions: 1 }),
    log: appendLog(next.log, logLine),
  };
  return { ok: true, value: advanceAfterAction(withStats) };
}

function requireTurn(
  state: CoopStationState,
  ctx: ActionContext,
): GameResult<never> | null {
  if (state.phase === "finished") return error("FINISHED", "对局已结束");
  if (turnSeatOf(state) !== ctx.actor.seat) {
    return error("NOT_YOUR_TURN", "还没有轮到你行动");
  }
  return null;
}

function updateZoneMark(
  zones: readonly ZoneState[],
  zoneId: number,
  mark: number,
): ZoneState[] {
  return zones.map((zone) =>
    zone.id === zoneId ? { ...zone, mark } : zone,
  );
}

function updateModuleCell(
  modules: readonly ModuleState[],
  moduleId: ModuleId,
  cell: number,
): ModuleState[] {
  return modules.map((module) =>
    module.id === moduleId ? { ...module, cell } : module,
  );
}

export function actCoopStation(
  state: CoopStationState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<CoopStationState>> {
  const turnError = requireTurn(state, ctx);
  if (turnError) return turnError;

  switch (action.type) {
    case "reveal": {
      const parsed = revealSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "线索参数不合法");
      const clue = state.clues.find((item) => item.id === parsed.data.clueId);
      if (!clue) return error("CLUE_NOT_FOUND", "线索不存在");
      if (clue.ownerSeat !== ctx.actor.seat) {
        return error("CLUE_NOT_YOURS", "这不是你的线索");
      }
      if (clue.shared) return error("CLUE_ALREADY_SHARED", "这条线索已经公开");
      if (state.revealedThisRound.includes(ctx.actor.seat)) {
        return error("REVEAL_LIMIT", "本回合你已经公开过一条线索");
      }

      return {
        ok: true,
        value: {
          state: {
            ...state,
            clues: state.clues.map((item) =>
              item.id === clue.id ? { ...item, shared: true } : item,
            ),
            revealedThisRound: [...state.revealedThisRound, ctx.actor.seat],
            stats: updateStats(state.stats, ctx.actor.seat, { reveals: 1 }),
            log: appendLog(
              state.log,
              `座位 ${ctx.actor.seat + 1} 公开线索：${clue.text}`,
            ),
          },
        },
      };
    }

    case "mark": {
      const parsed = markSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "标记参数不合法");
      const zone = zoneById(state, parsed.data.zone);
      if (!zone) return error("ZONE_NOT_FOUND", "目标区不存在");
      const cell = zoneCellAt(zone, parsed.data.cell);
      if (!cell) return error("CELL_NOT_IN_ZONE", "格子不在该目标区");
      if (isObstacleAt(state, cell) || isLeakAt(state, cell)) {
        return error("CELL_BLOCKED", "该格被障碍或泄漏阻挡");
      }

      const occupant = findModuleAt(state, zone.id, parsed.data.cell);
      const installed = state.modules.find((module) => module.zone === zone.id);
      if (installed) {
        if (installed.cell === parsed.data.cell) {
          return error("NO_CHANGE", "模块已经在这个格子");
        }
        if (occupant && occupant.id !== installed.id) {
          return error("CELL_BLOCKED", "该格已有其他模块");
        }
        return boardActionResult(
          state,
          ctx.actor.seat,
          {
            ...state,
            board: {
              ...state.board,
              zones: updateZoneMark(
                state.board.zones,
                zone.id,
                parsed.data.cell,
              ),
            },
            modules: updateModuleCell(
              state.modules,
              installed.id,
              parsed.data.cell,
            ),
          },
          `座位 ${ctx.actor.seat + 1} 把 ${installed.id} 移到 ${zone.name} 区 ${cellLabel(cell)}。`,
        );
      }

      if (zone.mark === parsed.data.cell) {
        return error("NO_CHANGE", "标记已经在这个格子");
      }
      if (occupant) return error("CELL_BLOCKED", "该格已有模块");
      return boardActionResult(
        state,
        ctx.actor.seat,
        {
          ...state,
          board: {
            ...state.board,
            zones: updateZoneMark(state.board.zones, zone.id, parsed.data.cell),
          },
        },
        `座位 ${ctx.actor.seat + 1} 标记 ${zone.name} 区 ${cellLabel(cell)}。`,
      );
    }

    case "place": {
      const parsed = placeSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "放置参数不合法");
      const moduleState = moduleById(state, parsed.data.module);
      if (!moduleState) return error("MODULE_NOT_FOUND", "模块不存在");
      const zone = zoneById(state, parsed.data.zone);
      if (!zone) return error("ZONE_NOT_FOUND", "目标区不存在");
      if (zone.mark === null) return error("ZONE_NO_MARK", "目标区还没有标记");
      if (moduleState.zone === zone.id) {
        return error("MODULE_ALREADY_THERE", "模块已经在该区");
      }
      const targetCell = zoneCellAt(zone, zone.mark);
      if (!targetCell) return error("INVALID_STATE", "目标格不存在");
      if (isObstacleAt(state, targetCell) || isLeakAt(state, targetCell)) {
        return error("CELL_BLOCKED", "目标格被障碍或泄漏阻挡");
      }
      if (findModuleAt(state, zone.id, zone.mark)) {
        return error("CELL_BLOCKED", "目标格已有模块");
      }
      if (
        !isAuthorized(state, ctx.actor.seat, moduleState.id) &&
        moduleState.zone === null
      ) {
        return error("MODULE_NOT_AUTHORIZED", "你没有该模块的安装授权");
      }

      const fromZone =
        moduleState.zone === null
          ? null
          : state.board.zones[moduleState.zone] ?? null;
      const modules = state.modules.map((item) =>
        item.id === moduleState.id
          ? { ...item, zone: zone.id, cell: zone.mark }
          : item,
      );
      return boardActionResult(
        state,
        ctx.actor.seat,
        { ...state, modules },
        `座位 ${ctx.actor.seat + 1} 把 ${moduleState.id} 放入 ${zone.name} 区 ${cellLabel(targetCell)}${fromZone ? `（从 ${fromZone.name} 区迁入）` : "（从货舱）"}。`,
      );
    }

    case "rotate": {
      const parsed = rotateSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "旋转参数不合法");
      const moduleState = moduleById(state, parsed.data.module);
      if (!moduleState) return error("MODULE_NOT_FOUND", "模块不存在");
      const modules = state.modules.map((item) =>
        item.id === moduleState.id
          ? { ...item, orientation: (item.orientation + 1) % 4 }
          : item,
      );
      return boardActionResult(
        state,
        ctx.actor.seat,
        { ...state, modules },
        `座位 ${ctx.actor.seat + 1} 把 ${moduleState.id} 旋转到朝向 ${(moduleState.orientation + 1) % 4}。`,
      );
    }

    case "swap": {
      const parsed = swapSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "交换参数不合法");
      if (parsed.data.a === parsed.data.b) {
        return error("INVALID_PAYLOAD", "不能交换同一个模块");
      }
      const a = moduleById(state, parsed.data.a);
      const b = moduleById(state, parsed.data.b);
      if (!a || !b) return error("MODULE_NOT_FOUND", "模块不存在");
      if (a.zone === null && b.zone === null) {
        return error("BOTH_IN_CARGO", "两个模块都在货舱，无法交换");
      }

      let modules: ModuleState[];
      let logLine: string;

      if (a.zone !== null && b.zone !== null) {
        const aZone = state.board.zones[a.zone];
        const bZone = state.board.zones[b.zone];
        if (
          !aZone ||
          !bZone ||
          a.cell === null ||
          b.cell === null ||
          aZone.mark !== a.cell ||
          bZone.mark !== b.cell
        ) {
          return error("INVALID_STATE", "模块位置与标记不一致");
        }
        modules = state.modules.map((item) => {
          if (item.id === a.id) return { ...item, zone: b.zone, cell: b.cell };
          if (item.id === b.id) return { ...item, zone: a.zone, cell: a.cell };
          return item;
        });
        logLine = `座位 ${ctx.actor.seat + 1} 交换了 ${a.id} 与 ${b.id}。`;
      } else {
        const cargo = a.zone === null ? a : b;
        const installed = a.zone === null ? b : a;
        if (!isAuthorized(state, ctx.actor.seat, cargo.id)) {
          return error("MODULE_NOT_AUTHORIZED", "你没有该模块的安装授权");
        }
        if (installed.zone === null || installed.cell === null) {
          return error("INVALID_STATE", "已安装模块位置缺失");
        }
        modules = state.modules.map((item) => {
          if (item.id === cargo.id) {
            return { ...item, zone: installed.zone, cell: installed.cell };
          }
          if (item.id === installed.id) {
            return { ...item, zone: null, cell: null };
          }
          return item;
        });
        logLine = `座位 ${ctx.actor.seat + 1} 用货舱的 ${cargo.id} 换下了 ${installed.id}。`;
      }

      return boardActionResult(
        state,
        ctx.actor.seat,
        { ...state, modules },
        logLine,
      );
    }

    case "repair": {
      const parsed = repairSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "维修参数不合法");
      const payload = parsed.data;
      if (payload.target === "pressure") {
        if (state.pressure <= 0) return error("NO_PRESSURE", "当前没有压力");
        return boardActionResult(
          state,
          ctx.actor.seat,
          { ...state, pressure: state.pressure - 1 },
          `座位 ${ctx.actor.seat + 1} 维修压力，当前 ${state.pressure - 1}/3。`,
        );
      }

      const index = state.board.leaks.findIndex((leak) =>
        sameCell(leak, payload.cell),
      );
      if (index < 0) return error("NO_LEAK", "该格没有临时泄漏");
      return boardActionResult(
        state,
        ctx.actor.seat,
        {
          ...state,
          board: {
            ...state.board,
            leaks: state.board.leaks.filter((_, current) => current !== index),
          },
        },
        `座位 ${ctx.actor.seat + 1} 维修了 ${cellLabel(payload.cell)} 的临时泄漏。`,
      );
    }

    case "pass": {
      const parsed = passSchema.safeParse(action.payload);
      if (!parsed.success) return error("INVALID_PAYLOAD", "跳过参数不合法");
      return boardActionResult(
        state,
        ctx.actor.seat,
        state,
        `座位 ${ctx.actor.seat + 1} 跳过行动。`,
      );
    }

    default:
      return error("UNKNOWN_ACTION", "未知行动");
  }
}

export function countCompletion(state: CoopStationState): number {
  return countCorrectZones(state);
}

export function moduleWorldCells(
  modules: readonly ModuleState[],
  zones: readonly ZoneState[],
): { id: ModuleId; cell: Cell | null }[] {
  return modules.map((module) => ({
    id: module.id,
    cell: moduleCell(modules, zones, module.id),
  }));
}

export function obstacleAt(
  obstacles: readonly Obstacle[],
  cell: Cell,
): Obstacle | undefined {
  return obstacles.find((obstacle) => sameCell(obstacle, cell));
}
