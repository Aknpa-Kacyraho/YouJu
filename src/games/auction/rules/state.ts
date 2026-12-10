import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  CATEGORIES,
  MAX_PLAYERS,
  MIN_PLAYERS,
  START_CASH,
  TOTAL_ROUNDS,
  type AuctionLot,
  type AuctionState,
  type Contract,
  type ContractId,
} from "./types";
import { auctionItemForRound } from "../catalog";

const categorySchema = z.enum(CATEGORIES);
const contractIdSchema = z.enum([
  "two-artifacts",
  "one-painting",
  "cash-60",
  "three-categories",
  "no-jewelry",
]);

const stateSchema = z.object({
  version: z.literal(2),
  seed: z.string().min(1),
  phase: z.enum(["playing", "finished"]),
  round: z.number().int().min(1).max(TOTAL_ROUNDS),
  seatOrder: z
    .array(z.number().int().min(0).max(MAX_PLAYERS - 1))
    .min(MIN_PLAYERS)
    .max(MAX_PLAYERS),
  players: z.array(
    z.object({
      seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
      cash: z.number().int().min(0),
      items: z.array(
        z.object({
          itemId: z.string().min(1),
          category: categorySchema,
          value: z.number().int().min(1),
        }),
      ),
      contract: z.object({
        id: contractIdSchema,
        text: z.string().min(1),
        reward: z.number().int().min(0),
      }),
    }),
  ),
  lot: z
    .object({
      itemId: z.string().min(1),
      category: categorySchema,
      low: z.number().int().min(1),
      high: z.number().int().min(1),
      actual: z.number().int().min(1),
      infos: z.record(z.string(), z.string()),
    })
    .nullable(),
  lastResult: z
    .object({
      round: z.number().int().min(1),
      itemId: z.string().min(1),
      winner: z.number().int().nullable(),
      price: z.number().int().min(0),
      actual: z.number().int().min(1),
      category: categorySchema,
    })
    .nullable(),
  log: z.array(z.string()).max(120),
  outcome: z
    .object({
      ranking: z.array(
        z.object({
          seat: z.number().int(),
          cash: z.number().int(),
          itemsValue: z.number().int(),
          itemCount: z.number().int(),
          contractDone: z.boolean(),
          contractReward: z.number().int(),
          netWorth: z.number().int(),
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

const CONTRACTS: Contract[] = [
  { id: "two-artifacts", text: "收集 2 件器物", reward: 15 },
  { id: "one-painting", text: "拥有至少 1 件画作", reward: 12 },
  { id: "cash-60", text: "最终现金 ≥ 60", reward: 10 },
  { id: "three-categories", text: "拥有 3 件不同类别藏品", reward: 20 },
  { id: "no-jewelry", text: "没有任何珠宝", reward: 8 },
];

function contractById(id: ContractId): Contract {
  return CONTRACTS.find((contract) => contract.id === id) ?? CONTRACTS[0]!;
}

export function buildInfo(seed: string, round: number, seat: number, actual: number, low: number, high: number): string {
  const rng = makeRng(`${seed}:lot:${round}:info:${seat}`);
  const type = Math.floor(rng() * 5);
  if (type === 0) {
    const x = low + Math.floor(rng() * (actual - low + 1));
    return `实际价值 ≥ ${x}`;
  }
  if (type === 1) {
    const x = actual + Math.floor(rng() * (high - actual + 1));
    return `实际价值 ≤ ${x}`;
  }
  if (type === 2) {
    return actual % 5 === 0 ? "实际价值是 5 的倍数" : "实际价值不是 5 的倍数";
  }
  if (type === 3) {
    const mid = Math.floor((low + high) / 2);
    return actual > mid ? "实际价值在区间上半段" : "实际价值在区间下半段";
  }
  const candidates = new Set<number>([actual]);
  while (candidates.size < 3) {
    const value = low + Math.floor(rng() * (high - low + 1));
    candidates.add(value);
  }
  return `实际价值是 ${[...candidates].sort((a, b) => a - b).join("、")} 之一`;
}

export function generateLot(seed: string, round: number, seats: readonly number[]): AuctionLot {
  const rng = makeRng(`${seed}:lot:${round}`);
  const item = auctionItemForRound(seed, round);
  const low = item.low;
  const high = item.high;
  const actual = low + Math.floor(rng() * (high - low + 1));
  const infos: Record<number, string> = {};
  for (const seat of seats) {
    infos[seat] = buildInfo(seed, round, seat, actual, low, high);
  }
  return {
    itemId: item.id,
    category: item.category,
    low,
    high,
    actual,
    infos,
  };
}

export function createAuctionState(
  players: readonly PlayerRef[],
  seed: string,
): AuctionState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`auction requires ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  }
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  if (seats.some((seat, index) => seat !== index)) {
    throw new Error("auction seats must be contiguous from 0");
  }

  const rng = makeRng(`${seed}:contracts`);
  return {
    version: 2,
    seed,
    phase: "playing",
    round: 1,
    seatOrder: seats,
    players: seats.map((seat) => ({
      seat,
      cash: START_CASH,
      items: [],
      contract: { ...contractById(CONTRACTS[Math.floor(rng() * CONTRACTS.length)]!.id) },
    })),
    lot: generateLot(seed, 1, seats),
    lastResult: null,
    log: ["对局开始：每轮暗标拍卖 1 件藏品，共 5 轮"],
    outcome: null,
  };
}

export function parseAuctionState(input: unknown): AuctionState {
  return stateSchema.parse(input);
}

/**
 * v1 没有拍品身份，只有类别与估值。迁移时补一个不会出现在目录里的
 * legacy id；投影会显示“未命名拍品”，不会凭空改变旧对局的价值。
 */
export function migrateAuctionState(input: unknown): AuctionState {
  const raw = input as Record<string, unknown>;
  if (raw.version !== 1) {
    throw new Error(`unsupported auction state version ${String(raw.version)}`);
  }

  const legacyItems = (value: unknown): unknown[] => {
    if (!Array.isArray(value)) return [];
    return value.map((entry) => ({
      ...(entry as Record<string, unknown>),
      itemId: "legacy-untitled",
    }));
  };

  const players = Array.isArray(raw.players)
    ? raw.players.map((entry) => {
        const record = entry as Record<string, unknown>;
        return {
          ...record,
          items: legacyItems(record.items),
        };
      })
    : [];

  const lot =
    raw.lot && typeof raw.lot === "object"
      ? { ...(raw.lot as Record<string, unknown>), itemId: "legacy-untitled" }
      : null;
  const lastResult =
    raw.lastResult && typeof raw.lastResult === "object"
      ? {
          ...(raw.lastResult as Record<string, unknown>),
          itemId: "legacy-untitled",
        }
      : null;

  return parseAuctionState({
    ...raw,
    version: 2,
    players,
    lot,
    lastResult,
  });
}

export function runtimeAuctionStatus(state: AuctionState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
