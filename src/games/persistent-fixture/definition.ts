import { z } from "zod";
import { definePersistentGame } from "../persistent-contract";
import type {
  GameRuntimeStatus,
  PlayerRef,
} from "../contract";
import type { JsonObject } from "../shared/json";
import type {
  PersistentSettleResult,
  SettleInput,
} from "../persistent-contract";

/**
 * 仅用于 P3-1 契约/Schema 验收的内部夹具，不是产品游戏。
 * 1 个 day、4 名玩家；每人提交一个数字，缺席者默认无行动。
 */
const submissionSchema = z.object({
  value: z.number().int().min(1).max(9),
});

const configSchema = z.object({
  finishAfterDay: z.number().int().min(1).max(365).default(1),
  failSettle: z.boolean().default(false),
});

type FixtureConfig = z.infer<typeof configSchema>;

interface FixtureState {
  seatOrder: number[];
  dayNumber: number;
  finishAfterDay: number;
  failSettle: boolean;
  lastValues: Record<string, number>;
  scores: Record<string, number>;
  finished: boolean;
}

interface FixtureView {
  yourSeat: number;
  dayNumber: number;
  yourLastValue: number | null;
  scores: Record<string, number>;
  finished: boolean;
}

const stateSchema = z.object({
  seatOrder: z.array(z.number().int().nonnegative()).min(4).max(6),
  dayNumber: z.number().int().min(1).max(365),
  finishAfterDay: z.number().int().min(1).max(365),
  failSettle: z.boolean(),
  lastValues: z.record(z.string(), z.number().int()),
  scores: z.record(z.string(), z.number().int().nonnegative()),
  finished: z.boolean(),
});

function createFixtureState(
  players: readonly PlayerRef[],
  config: FixtureConfig,
): FixtureState {
  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);
  if (seatOrder.length < 4 || seatOrder.length > 6) {
    throw new Error("persistent-fixture requires 4-6 players");
  }
  if (new Set(seatOrder).size !== seatOrder.length) {
    throw new Error("persistent-fixture seats must be unique");
  }

  const scores: Record<string, number> = {};
  for (const seat of seatOrder) scores[String(seat)] = 0;

  return {
    seatOrder,
    dayNumber: 1,
    finishAfterDay: config.finishAfterDay,
    failSettle: config.failSettle,
    lastValues: {},
    scores,
    finished: false,
  };
}

function settleFixture(
  state: FixtureState,
  input: SettleInput<z.infer<typeof submissionSchema>>,
  nextDayNumber: number,
  finished: boolean,
): PersistentSettleResult<FixtureState> {
  const sorted = [...input.submissions].sort((left, right) => {
    if (left.seat !== right.seat) return left.seat - right.seat;
    return left.userId.localeCompare(right.userId);
  });
  const lastValues: Record<string, number> = {};
  const scores: Record<string, number> = {};
  for (const player of input.players) {
    scores[String(player.seat)] = 0;
  }
  for (const submission of sorted) {
    lastValues[String(submission.seat)] = submission.payload.value;
    scores[String(submission.seat)] = submission.payload.value;
  }

  const maxScore = Math.max(...Object.values(scores));
  const winnerSeats = Object.entries(scores)
    .filter(([, score]) => score === maxScore)
    .map(([seat]) => Number(seat))
    .sort((left, right) => left - right);

  const report: JsonObject = {
    dayNumber: input.dayNumber,
    submittedCount: input.submissions.length,
    participantCount: input.players.length,
    total: Object.values(scores).reduce((sum, value) => sum + value, 0),
  };

  return {
    state: {
      ...state,
      dayNumber: nextDayNumber,
      lastValues,
      scores,
      finished,
    },
    report,
    ...(finished
      ? {
          outcome: {
            winnerSeats,
            reason: "最高分",
            summary: { scores },
          },
        }
      : {}),
  };
}

export const persistentFixture = definePersistentGame<
  FixtureState,
  FixtureView,
  z.infer<typeof submissionSchema>
>({
  meta: {
    id: "persistent-fixture",
    name: "长期引擎验收桩",
    description: "仅用于 P3-1 契约与 Schema 测试，不是产品游戏。",
    modes: ["persistent"],
    players: { min: 4, max: 6 },
    estimatedMinutes: 1,
    tags: ["internal", "persistent"],
  },
  stateVersion: 1,
  rulesVersion: 1,
  configSchema,
  submissionSchema,
  cycleDefaults: {
    totalDays: 1,
    submissionDurationMs: 60 * 60 * 1000,
    timezone: "Asia/Shanghai",
  },
  parseState: (input) => stateSchema.parse(input),
  create: (input) =>
    createFixtureState(input.players, configSchema.parse(input.config ?? {})),
  settle: (state, input) => {
    if (state.failSettle) {
      return {
        ok: false,
        error: {
          code: "FIXTURE_SETTLE_FAILED",
          message: "fixture settle failure",
        },
      };
    }
    const nextDayNumber = state.dayNumber + 1;
    const finished = state.dayNumber >= state.finishAfterDay;
    return {
      ok: true,
      value: settleFixture(state, input, nextDayNumber, finished),
    };
  },
  project: (state, viewer): FixtureView => ({
    yourSeat: viewer.seat,
    dayNumber: state.dayNumber,
    yourLastValue: state.lastValues[String(viewer.seat)] ?? null,
    scores: { ...state.scores },
    finished: state.finished,
  }),
  projectDayReport: (_state, _dayNumber, report) => report,
  runtimeStatus: (state): GameRuntimeStatus => ({
    phase: state.finished ? "finished" : "open",
    deadlineAt: null,
    finished: state.finished,
  }),
});
