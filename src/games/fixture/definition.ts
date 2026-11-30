import { z } from "zod";
import {
  defineGame,
  type ActionContext,
  type GameAction,
  type GameResult,
  type GameRuntimeStatus,
  type PlayerRef,
  type StateChange,
} from "@/games/contract";

/**
 * 仅用于 P2-A 引擎验收的极小规则桩，不是产品游戏，也没有 UI。
 * 只在 ENABLE_ENGINE_FIXTURE=true 时注册。
 */
const configSchema = z.object({
  roundsPerPlayer: z.number().int().min(1).max(5).default(2),
});

const actionSchema = z.object({
  amount: z.number().int().min(1).max(3),
});

interface FixtureState {
  seatOrder: number[];
  turnSeat: number;
  turns: number;
  roundsPerPlayer: number;
  scores: Record<string, number>;
  secrets: Record<string, string>;
  log: string[];
  finished: boolean;
}

interface FixtureView {
  selfSeat: number;
  selfSecret: string;
  turnSeat: number;
  turns: number;
  scores: Record<string, number>;
  log: string[];
  finished: boolean;
}

function buildInitialState(
  players: readonly PlayerRef[],
  config: z.infer<typeof configSchema>,
  seed: string,
): FixtureState {
  const seats = players.map((player) => player.seat).sort((a, b) => a - b);
  const scores: Record<string, number> = {};
  const secrets: Record<string, string> = {};

  for (const seat of seats) {
    scores[String(seat)] = 0;
    secrets[String(seat)] = `secret-${seed}-${seat}`;
  }

  return {
    seatOrder: seats,
    turnSeat: seats[0] ?? 0,
    turns: 0,
    roundsPerPlayer: config.roundsPerPlayer,
    scores,
    secrets,
    log: ["对局开始"],
    finished: false,
  };
}

function ruleError(code: string, message: string) {
  return {
    ok: false as const,
    error: { code, message },
  };
}

function act(
  state: FixtureState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<FixtureState>> {
  if (state.finished) return ruleError("FINISHED", "对局已结束");
  if (action.type !== "add") return ruleError("UNKNOWN_ACTION", "未知行动");
  if (ctx.actor.seat !== state.turnSeat) {
    return ruleError("NOT_YOUR_TURN", "还没有轮到你");
  }

  const parsed = actionSchema.safeParse(action.payload);
  if (!parsed.success) {
    return ruleError("INVALID_PAYLOAD", "行动参数不合法");
  }

  const seatKey = String(ctx.actor.seat);
  const scores = {
    ...state.scores,
    [seatKey]: (state.scores[seatKey] ?? 0) + parsed.data.amount,
  };
  const turns = state.turns + 1;
  const currentIndex = state.seatOrder.indexOf(ctx.actor.seat);
  const nextSeat =
    state.seatOrder[(currentIndex + 1) % state.seatOrder.length] ??
    state.turnSeat;
  const finished =
    turns >= state.seatOrder.length * state.roundsPerPlayer;

  let outcome: StateChange<FixtureState>["outcome"];
  if (finished) {
    const maxScore = Math.max(...Object.values(scores));
    outcome = {
      winnerSeats: Object.entries(scores)
        .filter(([, score]) => score === maxScore)
        .map(([seat]) => Number(seat)),
      reason: "分数最高",
      summary: { scores },
    };
  }

  return {
    ok: true,
    value: {
      state: {
        ...state,
        scores,
        turns,
        turnSeat: finished ? state.turnSeat : nextSeat,
        finished,
        log: [...state.log, `座位 ${ctx.actor.seat} +${parsed.data.amount}`],
      },
      outcome,
    },
  };
}

export const engineFixture = defineGame<FixtureState, FixtureView>({
  meta: {
    id: "engine-fixture",
    name: "引擎验收桩",
    description: "仅用于 P2-A 引擎测试，不是产品游戏。",
    modes: ["quick"],
    players: { min: 2, max: 4 },
    estimatedMinutes: 1,
    tags: ["internal"],
  },
  stateVersion: 1,
  configSchema,
  parseState: (input) => {
    const parsed = z
      .object({
        seatOrder: z.array(z.number().int()).min(1),
        turnSeat: z.number().int(),
        turns: z.number().int().nonnegative(),
        roundsPerPlayer: z.number().int().min(1),
        scores: z.record(z.string(), z.number()),
        secrets: z.record(z.string(), z.string()),
        log: z.array(z.string()),
        finished: z.boolean(),
      })
      .parse(input);
    return parsed;
  },
  create: (input) => {
    const players = [...input.players].sort((a, b) => a.seat - b.seat);
    if (players.length < 2 || players.length > 4) {
      throw new Error("engine-fixture requires 2-4 players");
    }
    return buildInitialState(players, configSchema.parse(input.config ?? {}), input.seed);
  },
  act,
  project: (state, viewer) => ({
    selfSeat: viewer.seat,
    selfSecret: state.secrets[String(viewer.seat)] ?? "",
    turnSeat: state.turnSeat,
    turns: state.turns,
    scores: state.scores,
    log: state.log,
    finished: state.finished,
  }),
  runtimeStatus: (state): GameRuntimeStatus => ({
    phase: state.finished ? "finished" : "playing",
    deadlineAt: null,
    finished: state.finished,
  }),
});
