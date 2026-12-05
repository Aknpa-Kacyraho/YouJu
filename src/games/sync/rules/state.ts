import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  RESOURCES_PER_ROUND,
  START_CELLS,
  TOTAL_ROUNDS,
  type SyncGoal,
  type SyncResource,
  type SyncState,
} from "./types";

const cellSchema = z.string().regex(/^[A-E][1-5]$/);
const goalSchema = z.object({
  id: z.enum(["score6", "interfere2", "center"]),
  text: z.string().min(1),
  done: z.boolean(),
});

const stateSchema = z.object({
  version: z.literal(1),
  seed: z.string().min(1),
  phase: z.enum(["playing", "finished"]),
  round: z.number().int().min(1).max(TOTAL_ROUNDS),
  seatOrder: z.array(z.number().int().min(0).max(MAX_PLAYERS - 1)).min(MIN_PLAYERS).max(MAX_PLAYERS),
  players: z
    .array(
      z.object({
        seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
        cell: cellSchema,
        score: z.number().int().min(0),
        goal: goalSchema,
        interferenceHits: z.number().int().min(0),
        centerCollects: z.number().int().min(0),
      }),
    )
    .min(MIN_PLAYERS)
    .max(MAX_PLAYERS),
  resources: z
    .array(
      z.object({
        cell: cellSchema,
        value: z.number().int().min(1).max(3),
      }),
    )
    .max(RESOURCES_PER_ROUND),
  log: z.array(z.string()).max(120),
  outcome: z
    .object({
      ranking: z.array(
        z.object({
          seat: z.number().int(),
          score: z.number().int(),
          goalDone: z.boolean(),
          total: z.number().int(),
        }),
      ),
      winners: z.array(z.number().int()),
      reason: z.string(),
    })
    .nullable(),
});

function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mix32(input: number): number {
  let value = input >>> 0;
  value ^= value >>> 16;
  value = Math.imul(value, 0x7feb352d);
  value ^= value >>> 15;
  value = Math.imul(value, 0x846ca68b);
  value ^= value >>> 16;
  return value >>> 0;
}

function makeRng(seedText: string): () => number {
  let state = mix32(fnv1a(seedText));
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const ALL_CELLS: string[] = (() => {
  const cells: string[] = [];
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      cells.push(String.fromCharCode(65 + col) + (row + 1));
    }
  }
  return cells;
})();

const GOAL_POOL: SyncGoal[] = [
  { id: "score6", text: "最终资源分 ≥ 6", done: false },
  { id: "interfere2", text: "成功干扰 2 次", done: false },
  { id: "center", text: "在中心格 C3 完成 1 次收集", done: false },
];

export function generateResources(seed: string, round: number): SyncResource[] {
  const rng = makeRng(`${seed}:resources:${round}`);
  const pool = [...ALL_CELLS];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap]!, pool[index]!];
  }
  return pool.slice(0, RESOURCES_PER_ROUND).map((cell) => ({
    cell,
    value: 1 + Math.floor(rng() * 3),
  }));
}

export function createSyncState(
  players: readonly PlayerRef[],
  seed: string,
): SyncState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`sync requires ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  }
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  if (seats.some((seat, index) => seat !== index)) {
    throw new Error("sync seats must be contiguous from 0");
  }

  const rng = makeRng(`${seed}:goals`);
  return {
    version: 1,
    seed,
    phase: "playing",
    round: 1,
    seatOrder: seats,
    players: seats.map((seat, index) => ({
      seat,
      cell: START_CELLS[index]!,
      score: 0,
      goal: { ...GOAL_POOL[Math.floor(rng() * GOAL_POOL.length)]! },
      interferenceHits: 0,
      centerCollects: 0,
    })),
    resources: generateResources(seed, 1),
    log: ["对局开始：每轮 3 个行动，5 轮"],
    outcome: null,
  };
}

export function parseSyncState(input: unknown): SyncState {
  return stateSchema.parse(input);
}

export function runtimeSyncStatus(state: SyncState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
