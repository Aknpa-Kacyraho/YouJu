import { z } from "zod";
import type { PlayerRef } from "../../contract";
import {
  MAX_PLAYERS,
  MIN_PLAYERS,
  SECRET_GOALS,
  TOTAL_DAYS,
  type DayEvent,
  type PlayerState,
  type SecretGoal,
  type TavernState,
} from "./types";

const goalSchema = z.enum(SECRET_GOALS);

const dayEventSchema = z.object({
  day: z.number().int().min(1).max(TOTAL_DAYS),
  headline: z.string().min(1),
  body: z.string().min(1),
  rumor: z.string().min(1),
});

const sceneChoiceSchema = z.object({
  day: z.number().int().min(1).max(TOTAL_DAYS),
  character: z.enum(["mira", "mizuori", "shiel"]),
  choice: z.string().min(1).max(32),
});

const playerSchema = z.object({
  seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
  goal: goalSchema,
  relationships: z.object({
    mira: z.number().int().min(0).max(5),
    mizuori: z.number().int().min(0).max(5),
    shiel: z.number().int().min(0).max(5),
  }),
  privateLog: z.array(z.string()).max(60),
  sceneChoices: z.array(sceneChoiceSchema).max(TOTAL_DAYS * 3),
});

const legacyPlayerSchema = z.object({
  seat: z.number().int().min(0).max(MAX_PLAYERS - 1),
  goal: goalSchema,
  relationships: z.object({
    mira: z.number().int().min(0).max(5),
    mizuori: z.number().int().min(0).max(5),
    shiel: z.number().int().min(0).max(5),
  }),
  privateLog: z.array(z.string()).max(60),
});

const stateSchema = z.object({
  version: z.literal(2),
  phase: z.enum(["playing", "finished"]),
  day: z.number().int().min(1).max(TOTAL_DAYS),
  seed: z.string().min(1),
  resources: z.object({
    funds: z.number().int().min(0),
    stamina: z.number().int().min(0).max(7),
    intel: z.number().int().min(0),
    reputation: z.number().int().min(0),
    clues: z.number().int().min(0),
  }),
  party: z.object({
    teamwork: z.number().int().min(0),
    suspicion: z.number().int().min(0),
  }),
  players: z.array(playerSchema).min(MIN_PLAYERS).max(MAX_PLAYERS),
  event: dayEventSchema,
  history: z
    .array(
      z.object({
        day: z.number().int().min(1).max(TOTAL_DAYS),
        headline: z.string().min(1),
        lines: z.array(z.string()).max(20),
        votes: z.object({
          go: z.number().int().min(0),
          stay: z.number().int().min(0),
        }),
      }),
    )
    .max(TOTAL_DAYS),
  outcome: z
    .object({
      team: z.enum(["truth", "mist"]),
      ending: z.enum(["truth-all", "truth-partial", "mist-team", "mist-broken"]),
      winners: z.array(z.number().int()),
      goals: z.array(
        z.object({
          seat: z.number().int(),
          goal: goalSchema,
          done: z.boolean(),
        }),
      ),
      epilogue: z.array(z.string()).max(6),
      reason: z.string(),
    })
    .nullable(),
});

const legacyStateSchema = stateSchema
  .omit({ version: true, players: true })
  .extend({
    version: z.literal(1),
    players: z.array(legacyPlayerSchema).min(MIN_PLAYERS).max(MAX_PLAYERS),
  });

export const DAY_EVENTS: DayEvent[] = [
  {
    day: 1,
    headline: "新来的探索者",
    body: "菲克托姆综合学园的新学期才刚刚开始，酒馆里已经挤满了带着 DiveGear 的学生。有人在公告板前停留了很久。",
    rumor: "东区旧校舍的钥匙失踪了；匿名委托只留下一个酒馆座位号。",
  },
  {
    day: 2,
    headline: "东区的异常魔力",
    body: "学生会封锁了东区旧校舍附近。夜里有学生看见蓝色的魔力光从废弃设施里透出来。",
    rumor: "探索者协会发布调查委托；水织说那不像普通迷宫的反应。",
  },
  {
    day: 3,
    headline: "旧设施入口",
    body: "旧校舍地下出现了一道不应存在的门。门上的纹路与二十年前的 DemonsGear 实验记录相似。",
    rumor: "美禄压下了公开消息；希耶儿在跑一段旧式演算。",
  },
  {
    day: 4,
    headline: "迷宫装置",
    body: "你们在旧设施深处找到一台仍在运转的装置。它没有连接任何现有的 DiveGear 体系。",
    rumor: "如果现在撤退，真相可能永远被埋回去；如果继续，体力会撑不住。",
  },
  {
    day: 5,
    headline: "真相之夜",
    body: "所有线索都指向同一个方向。酒馆的灯比平时暗，所有人都在等一个决定。",
    rumor: "公开真相，还是把秘密留在东区？今晚之后，日之地会记住你们的选择。",
  },
];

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

function shuffledGoals(seed: string, count: number): SecretGoal[] {
  const rng = makeRng(`${seed}:goals`);
  const pool = [...SECRET_GOALS];
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1));
    [pool[index], pool[swap]] = [pool[swap]!, pool[index]!];
  }
  return pool.slice(0, count);
}

export function createTavernState(
  players: readonly PlayerRef[],
  seed: string,
): TavernState {
  if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`hinoti-tavern requires ${MIN_PLAYERS}-${MAX_PLAYERS} players`);
  }
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  if (seats.some((seat, index) => seat !== index)) {
    throw new Error("hinoti-tavern seats must be contiguous from 0");
  }

  const goals = shuffledGoals(seed, seats.length);
  const playerStates: PlayerState[] = seats.map((seat, index) => ({
    seat,
    goal: goals[index]!,
    relationships: { mira: 0, mizuori: 0, shiel: 0 },
    privateLog: ["你在酒馆里坐下，决定先听听今晚的传闻。"],
    sceneChoices: [],
  }));

  return {
    version: 2,
    phase: "playing",
    day: 1,
    seed,
    resources: {
      funds: 12000,
      stamina: 5,
      intel: 1,
      reputation: 1,
      clues: 0,
    },
    party: { teamwork: 2, suspicion: 0 },
    players: playerStates,
    event: DAY_EVENTS[0]!,
    history: [],
    outcome: null,
  };
}

export function parseTavernState(input: unknown): TavernState {
  if (
    typeof input === "object" &&
    input !== null &&
    (input as { version?: unknown }).version === 1
  ) {
    return migrateTavernState(input, 1);
  }
  return stateSchema.parse(input);
}

export function migrateTavernState(
  input: unknown,
  fromVersion: number,
): TavernState {
  if (fromVersion === 1) {
    const legacy = legacyStateSchema.parse(input);
    return stateSchema.parse({
      ...legacy,
      version: 2,
      players: legacy.players.map((player) => ({
        ...player,
        sceneChoices: [],
      })),
    });
  }
  if (fromVersion === 2) {
    return stateSchema.parse(input);
  }
  throw new Error(`unsupported hinoti-tavern state version ${fromVersion}`);
}

export function runtimeTavernStatus(state: TavernState) {
  return {
    phase: state.phase,
    deadlineAt: null,
    finished: state.phase === "finished",
  };
}
