import type {
  ActionContext,
  GameAction,
  GameContext,
  GameResult,
  GameRuleError,
  RoundAction,
  StateChange,
} from "../../contract";
import {
  EXITS,
  MAX_FAKES,
  OBSTACLES,
  TOTAL_ROUNDS,
  type CatMouseState,
  type Direction,
} from "./types";

const DIRECTIONS: Record<Direction, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
  stay: [0, 0],
};

function isDirection(value: unknown): value is Direction {
  return (
    value === "up" ||
    value === "down" ||
    value === "left" ||
    value === "right" ||
    value === "stay"
  );
}

function cellKey(row: number, col: number): string {
  return String.fromCharCode(65 + col) + (row + 1);
}

function parseCell(cell: string): [number, number] {
  return [Number(cell.slice(1)) - 1, cell.charCodeAt(0) - 65];
}

function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < 5 && col >= 0 && col < 5;
}

function isObstacle(cell: string): boolean {
  return (OBSTACLES as readonly string[]).includes(cell);
}

function isCell(value: unknown): value is string {
  return typeof value === "string" && /^[A-E][1-5]$/.test(value);
}

function moveCell(cell: string, direction: Direction): string {
  const [dr, dc] = DIRECTIONS[direction];
  const [row, col] = parseCell(cell);
  const nextRow = row + dr;
  const nextCol = col + dc;
  if (!inBounds(nextRow, nextCol)) return cell;
  const next = cellKey(nextRow, nextCol);
  return isObstacle(next) ? cell : next;
}

function distance(a: string, b: string): number {
  const [ar, ac] = parseCell(a);
  const [br, bc] = parseCell(b);
  return Math.abs(ar - br) + Math.abs(ac - bc);
}

function error(code: string, message: string) {
  return {
    ok: false as const,
    error: { code, message },
  };
}

function finish(
  state: CatMouseState,
  winnerSeat: number,
  reason: string,
): CatMouseState {
  return {
    ...state,
    phase: "finished",
    outcome: { winnerSeats: [winnerSeat], reason },
    log: [...state.log, `对局结束：${reason}`],
  };
}

/** 提交前校验：逃跑者/追捕者的单行动非法条件直接拒绝。 */
export function validateCatMouseAction(
  state: CatMouseState,
  action: GameAction,
  ctx: ActionContext,
): GameRuleError | null {
  if (state.phase === "finished") {
    return { code: "FINISHED", message: "对局已结束" };
  }
  if (ctx.actor.seat === state.mouseSeat) {
    if (action.type !== "mouse-move") {
      return { code: "INVALID_ACTION_TYPE", message: "逃跑者只能选择移动" };
    }
    if (!isDirection(action.payload.dir)) {
      return { code: "INVALID_PAYLOAD", message: "逃跑者移动方向不合法" };
    }
    if (action.payload.fake === true && state.mouse.fakes <= 0) {
      return { code: "NO_FAKES", message: "没有假痕迹次数" };
    }
    return null;
  }
  if (ctx.actor.seat !== state.catSeat) {
    return { code: "INVALID_SEAT", message: "座位不存在" };
  }
  if (action.type === "cat-move") {
    if (!isDirection(action.payload.dir)) {
      return { code: "INVALID_PAYLOAD", message: "追捕者移动方向不合法" };
    }
    return null;
  }
  if (action.type === "cat-search") {
    if (!isCell(action.payload.target)) {
      return { code: "INVALID_PAYLOAD", message: "搜查目标不合法" };
    }
    if (state.cat.searches <= 0) {
      return { code: "NO_SEARCHES", message: "没有搜查次数" };
    }
    return null;
  }
  return { code: "INVALID_ACTION_TYPE", message: "追捕者只能移动或搜查" };
}

export function resolveCatMouseRound(
  state: CatMouseState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<CatMouseState>> {
  void _ctx;
  if (state.phase === "finished") return error("FINISHED", "对局已结束");
  if (actions.length !== 2) {
    return error("MISSING_ACTIONS", "需要两名玩家的行动");
  }

  const mouseAction = actions.find((item) => item.seat === state.mouseSeat);
  const catAction = actions.find((item) => item.seat === state.catSeat);
  if (!mouseAction || !catAction) {
    return error("MISSING_ACTIONS", "缺少逃跑者或追捕者的行动");
  }

  if (mouseAction.action.type !== "mouse-move") {
    return error("INVALID_ACTION_TYPE", "逃跑者只能选择移动");
  }
  const mouseDir = mouseAction.action.payload.dir;
  if (!isDirection(mouseDir)) {
    return error("INVALID_PAYLOAD", "逃跑者移动方向不合法");
  }
  const fakeRequested = mouseAction.action.payload.fake === true;
  if (fakeRequested && state.mouse.fakes <= 0) {
    return error("NO_FAKES", "没有假痕迹次数");
  }
  const traceRaw = mouseAction.action.payload.trace;
  const trace = isDirection(traceRaw) ? traceRaw : mouseDir;

  let catDir: Direction | null = null;
  let searchTarget: string | null = null;
  if (catAction.action.type === "cat-move") {
    const dir = catAction.action.payload.dir;
    if (!isDirection(dir)) {
      return error("INVALID_PAYLOAD", "追捕者移动方向不合法");
    }
    catDir = dir;
  } else if (catAction.action.type === "cat-search") {
    const target = catAction.action.payload.target;
    if (!isCell(target)) {
      return error("INVALID_PAYLOAD", "搜查目标不合法");
    }
    if (state.cat.searches <= 0) {
      return error("NO_SEARCHES", "没有搜查次数");
    }
    searchTarget = target;
  } else {
    return error("INVALID_ACTION_TYPE", "追捕者只能移动或搜查");
  }

  const mouseBefore = state.mouse.cell;
  const catBefore = state.cat.cell;
  const nextMouse = moveCell(mouseBefore, mouseDir);
  const nextCat = catDir ? moveCell(catBefore, catDir) : catBefore;

  let searches = state.cat.searches;
  let searchHistory = state.cat.searchHistory;
  const log = [...state.log];
  if (searchTarget) {
    searches -= 1;
    const result = distance(searchTarget, mouseBefore) <= 1 ? "hot" : "cold";
    searchHistory = [
      ...searchHistory,
      { round: state.round, target: searchTarget, result },
    ];
    log.push(`追捕者使用了一次搜查（剩余 ${searches} 次）`);
  }

  const fakes = state.mouse.fakes - (fakeRequested ? 1 : 0);
  const nextState: CatMouseState = {
    ...state,
    mouse: { ...state.mouse, cell: nextMouse, fakes },
    cat: { ...state.cat, cell: nextCat, searches, searchHistory },
    lastTrace: trace,
    lastTraceFake: fakeRequested,
    mouseTrack: [...state.mouseTrack, nextMouse],
    fakeRounds: fakeRequested
      ? [...state.fakeRounds, state.round]
      : state.fakeRounds,
    log,
  };

  // 同格/交换优先于出口。
  if (nextCat === nextMouse || (nextCat === mouseBefore && nextMouse === catBefore)) {
    return {
      ok: true,
      value: {
        state: finish(nextState, state.catSeat, "追捕者抓住了逃跑者"),
        outcome: {
          winnerSeats: [state.catSeat],
          reason: "追捕者抓住了逃跑者",
          summary: { rounds: state.round },
        },
      },
    };
  }

  if (nextMouse === state.mouseExit) {
    return {
      ok: true,
      value: {
        state: finish(nextState, state.mouseSeat, "逃跑者抵达出口"),
        outcome: {
          winnerSeats: [state.mouseSeat],
          reason: "逃跑者抵达出口",
          summary: { rounds: state.round },
        },
      },
    };
  }

  if (state.round >= TOTAL_ROUNDS) {
    return {
      ok: true,
      value: {
        state: finish(nextState, state.catSeat, "回合耗尽，追捕者获胜"),
        outcome: {
          winnerSeats: [state.catSeat],
          reason: "回合耗尽，追捕者获胜",
          summary: { rounds: state.round },
        },
      },
    };
  }

  return {
    ok: true,
    value: {
      state: { ...nextState, round: state.round + 1 },
    },
  };
}

export { EXITS, MAX_FAKES };
