import type {
  GameContext,
  GameResult,
  RoundAction,
  StateChange,
} from "../../contract";
import { generateResources } from "./state";
import {
  ACTIONS_PER_ROUND,
  TOTAL_ROUNDS,
  type Direction,
  type SyncActionType,
  type SyncRankingEntry,
  type SyncState,
} from "./types";

function isDirection(value: unknown): value is Direction {
  return value === "up" || value === "down" || value === "left" || value === "right";
}

function isActionType(value: unknown): value is SyncActionType {
  return (
    value === "move" ||
    value === "collect" ||
    value === "interfere" ||
    value === "shield" ||
    value === "wait"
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

function moveCell(cell: string, direction: Direction): string {
  const delta: Record<Direction, [number, number]> = {
    up: [-1, 0],
    down: [1, 0],
    left: [0, -1],
    right: [0, 1],
  };
  const [dr, dc] = delta[direction];
  const [row, col] = parseCell(cell);
  const nextRow = row + dr;
  const nextCol = col + dc;
  return inBounds(nextRow, nextCol) ? cellKey(nextRow, nextCol) : cell;
}

function error(code: string, message: string) {
  return { ok: false as const, error: { code, message } };
}

function goalDone(state: SyncState, seat: number): boolean {
  const player = state.players.find((item) => item.seat === seat);
  if (!player) return false;
  if (player.goal.id === "score6") return player.score >= 6;
  if (player.goal.id === "interfere2") return player.interferenceHits >= 2;
  return player.centerCollects >= 1;
}

function finish(state: SyncState): SyncState {
  const ranking: SyncRankingEntry[] = state.players
    .map((player) => {
      const done = goalDone(state, player.seat);
      return {
        seat: player.seat,
        score: player.score,
        goalDone: done,
        total: player.score + (done ? 3 : 0),
      };
    })
    .sort((a, b) => b.total - a.total || b.score - a.score);
  const top = ranking[0]?.total ?? 0;
  const winners = ranking
    .filter((entry) => entry.total === top)
    .map((entry) => entry.seat);
  return {
    ...state,
    phase: "finished",
    outcome: {
      ranking,
      winners,
      reason: "5 轮结束，总分最高者获胜",
    },
    log: [...state.log, "对局结束"],
  };
}

export function resolveSyncRound(
  state: SyncState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<SyncState>> {
  void _ctx;
  if (state.phase === "finished") return error("FINISHED", "对局已结束");
  if (actions.length !== state.players.length) {
    return error("MISSING_ACTIONS", "需要所有玩家的行动");
  }

  const bySeat = new Map<number, RoundAction>();
  for (const item of actions) {
    if (bySeat.has(item.seat)) {
      return error("DUPLICATE_SEAT", "同一座位提交了多次");
    }
    bySeat.set(item.seat, item);
  }
  for (const player of state.players) {
    if (!bySeat.has(player.seat)) {
      return error("MISSING_ACTIONS", "缺少玩家行动");
    }
  }

  const parsed = new Map<
    number,
    Array<{ type: SyncActionType; dir?: Direction; target?: number }>
  >();

  for (const player of state.players) {
    const entry = bySeat.get(player.seat)!;
    const list = Array.isArray(entry.action.payload.items)
      ? entry.action.payload.items
      : null;
    if (!list || list.length !== ACTIONS_PER_ROUND) {
      return error("INVALID_PAYLOAD", "每轮必须提交 3 个行动");
    }
    let moveCount = 0;
    let collectCount = 0;
    let interfereCount = 0;
    let shieldCount = 0;
    const normalized: Array<{ type: SyncActionType; dir?: Direction; target?: number }> = [];
    for (const raw of list) {
      if (typeof raw !== "object" || raw === null) {
        return error("INVALID_PAYLOAD", "行动格式不合法");
      }
      const record = raw as Record<string, unknown>;
      const type = record.type;
      if (!isActionType(type)) {
        return error("INVALID_ACTION_TYPE", "未知行动类型");
      }
      if (type === "move") {
        moveCount += 1;
        if (moveCount > 2) return error("TOO_MANY_MOVES", "每轮最多移动 2 次");
        if (!isDirection(record.dir)) {
          return error("INVALID_PAYLOAD", "移动方向不合法");
        }
        normalized.push({ type, dir: record.dir });
        continue;
      }
      if (type === "collect") {
        collectCount += 1;
        if (collectCount > 1) return error("TOO_MANY_COLLECTS", "每轮最多收集 1 次");
        normalized.push({ type });
        continue;
      }
      if (type === "interfere") {
        interfereCount += 1;
        if (interfereCount > 1) return error("TOO_MANY_INTERFERE", "每轮最多干扰 1 次");
        const target = record.target;
        if (
          typeof target !== "number" ||
          !state.players.some((item) => item.seat === target) ||
          target === player.seat
        ) {
          return error("INVALID_PAYLOAD", "干扰目标不合法");
        }
        normalized.push({ type, target });
        continue;
      }
      if (type === "shield") {
        shieldCount += 1;
        if (shieldCount > 1) return error("TOO_MANY_SHIELDS", "每轮最多护盾 1 次");
        normalized.push({ type });
        continue;
      }
      normalized.push({ type });
    }
    parsed.set(player.seat, normalized);
  }

  const before = new Map(
    state.players.map((player) => [player.seat, player.cell]),
  );
  const after = new Map(before);

  for (const player of state.players) {
    let usedMoves = 0;
    for (const action of parsed.get(player.seat) ?? []) {
      if (action.type === "move" && action.dir && usedMoves < 2) {
        after.set(player.seat, moveCell(after.get(player.seat)!, action.dir));
        usedMoves += 1;
      }
    }
  }

  const groups = new Map<string, number[]>();
  for (const [seat, cell] of after) {
    const list = groups.get(cell) ?? [];
    list.push(seat);
    groups.set(cell, list);
  }
  const collided = new Set<number>();
  for (const list of groups.values()) {
    if (list.length > 1) for (const seat of list) collided.add(seat);
  }
  for (const seat of collided) after.set(seat, before.get(seat)!);

  const shields = new Set(
    state.players
      .filter((player) =>
        (parsed.get(player.seat) ?? []).some((action) => action.type === "shield"),
      )
      .map((player) => player.seat),
  );

  const blocked = new Set<number>();
  const interferenceGain = new Map<number, number>();
  for (const player of state.players) {
    for (const action of parsed.get(player.seat) ?? []) {
      if (action.type !== "interfere" || action.target === undefined) continue;
      if (shields.has(action.target)) continue;
      blocked.add(action.target);
      interferenceGain.set(
        player.seat,
        (interferenceGain.get(player.seat) ?? 0) + 1,
      );
    }
  }

  const logs = [...state.log];
  const collected = new Set<string>();
  const nextPlayers = state.players.map((player) => {
    let score = player.score;
    let centerCollects = player.centerCollects;
    const wantsCollect = (parsed.get(player.seat) ?? []).some(
      (action) => action.type === "collect",
    );
    if (
      wantsCollect &&
      !collided.has(player.seat) &&
      !blocked.has(player.seat)
    ) {
      const cell = after.get(player.seat)!;
      const resource = state.resources.find(
        (item) => item.cell === cell && !collected.has(item.cell),
      );
      if (resource) {
        collected.add(resource.cell);
        score += resource.value;
        if (resource.cell === "C3") centerCollects += 1;
        logs.push(`座位 ${player.seat + 1} 在 ${resource.cell} 收集 ${resource.value} 分`);
      }
    }
    return {
      ...player,
      cell: after.get(player.seat)!,
      score,
      centerCollects,
      interferenceHits:
        player.interferenceHits + (interferenceGain.get(player.seat) ?? 0),
    };
  });

  for (const seat of collided) {
    logs.push(`座位 ${seat + 1} 发生碰撞，回到原位`);
  }
  for (const seat of blocked) {
    logs.push(`座位 ${seat + 1} 被干扰，收集失效`);
  }

  const nextState: SyncState = {
    ...state,
    players: nextPlayers,
    resources: state.resources.filter((item) => !collected.has(item.cell)),
    log: logs,
  };

  if (state.round >= TOTAL_ROUNDS) {
    const finished = finish(nextState);
    return {
      ok: true,
      value: {
        state: finished,
        outcome: {
          winnerSeats: finished.outcome?.winners ?? [],
          reason: finished.outcome?.reason ?? "对局结束",
          summary: {
            ranking:
              finished.outcome?.ranking.map((entry) => ({
                seat: entry.seat,
                score: entry.score,
                goalDone: entry.goalDone,
                total: entry.total,
              })) ?? [],
          } as unknown as import("../../shared/json").JsonObject,
        },
      },
    };
  }

  return {
    ok: true,
    value: {
      state: {
        ...nextState,
        round: state.round + 1,
        resources: generateResources(state.seed, state.round + 1),
        log: [...nextState.log, `第 ${state.round + 1} 轮开始，资源刷新`],
      },
    },
  };
}
