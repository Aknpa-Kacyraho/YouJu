import { z } from "zod";
import {
  type ActionContext,
  type GameAction,
  type GameResult,
  type GameRuntimeStatus,
  type PlayerRef,
  type StateChange,
} from "../../contract";
import { nextInt, type RngState } from "../../shared/rng";

export const DEMO_QUICK_ROUNDS = 3;
export const DEMO_QUICK_HAND_SIZE = 3;

export interface DemoQuickPlay {
  seat: number;
  card: number;
}

export interface DemoQuickRound {
  round: number;
  plays: DemoQuickPlay[];
  winnerSeat: number;
  winningCard: number;
}

export interface DemoQuickState {
  seatOrder: number[];
  rounds: number;
  round: number;
  turnIndex: number;
  hands: Record<string, number[]>;
  pending: DemoQuickPlay[];
  scores: Record<string, number>;
  revealed: DemoQuickRound[];
  log: string[];
  finished: boolean;
}

export interface DemoQuickView {
  round: number;
  totalRounds: number;
  yourSeat: number;
  yourHand: number[];
  yourPendingCard: number | null;
  turnSeat: number | null;
  scores: Record<string, number>;
  playedSeats: number[];
  revealed: DemoQuickRound[];
  log: string[];
  finished: boolean;
}

const playSchema = z.object({
  seat: z.number().int().nonnegative(),
  card: z.number().int().positive(),
});

const roundSchema = z.object({
  round: z.number().int().min(1).max(DEMO_QUICK_ROUNDS),
  plays: z.array(playSchema).min(2).max(6),
  winnerSeat: z.number().int().nonnegative(),
  winningCard: z.number().int().positive(),
});

const stateSchema = z.object({
  seatOrder: z.array(z.number().int().nonnegative()).min(4).max(6),
  rounds: z.literal(DEMO_QUICK_ROUNDS),
  round: z.number().int().min(1).max(DEMO_QUICK_ROUNDS),
  turnIndex: z.number().int().nonnegative().max(5),
  hands: z.record(z.string(), z.array(z.number().int().positive())),
  pending: z.array(playSchema).max(6),
  scores: z.record(z.string(), z.number().int().nonnegative()),
  revealed: z.array(roundSchema).max(DEMO_QUICK_ROUNDS),
  log: z.array(z.string()),
  finished: z.boolean(),
});

const actionSchema = z.object({
  card: z.number().int().positive(),
});

function error(code: string, message: string) {
  return {
    ok: false as const,
    error: { code, message },
  };
}

/**
 * 只根据 seed 和玩家座位生成初始状态；不读取系统时间/随机数。
 * 牌堆值 1..(人数*3) 全局唯一，洗牌后轮流发牌。
 */
export function createDemoQuickState(
  players: readonly PlayerRef[],
  seed: string,
): DemoQuickState {
  const seatOrder = [...players]
    .map((player) => player.seat)
    .sort((left, right) => left - right);

  if (seatOrder.length < 4 || seatOrder.length > 6) {
    throw new Error("demo-quick requires 4-6 players");
  }
  if (new Set(seatOrder).size !== seatOrder.length) {
    throw new Error("demo-quick seats must be unique");
  }

  const deck = Array.from(
    { length: seatOrder.length * DEMO_QUICK_HAND_SIZE },
    (_, index) => index + 1,
  );

  let rng: RngState = { seed, counter: 0 };
  for (let index = deck.length - 1; index > 0; index -= 1) {
    const step = nextInt(rng, 0, index);
    const swap = deck[step.value]!;
    deck[step.value] = deck[index]!;
    deck[index] = swap;
    rng = step.next;
  }

  const hands: Record<string, number[]> = {};
  for (const seat of seatOrder) hands[String(seat)] = [];
  for (let index = 0; index < deck.length; index += 1) {
    const seat = seatOrder[index % seatOrder.length]!;
    hands[String(seat)]!.push(deck[index]!);
  }
  for (const seat of seatOrder) hands[String(seat)]!.sort((a, b) => a - b);

  const scores: Record<string, number> = {};
  for (const seat of seatOrder) scores[String(seat)] = 0;

  return {
    seatOrder,
    rounds: DEMO_QUICK_ROUNDS,
    round: 1,
    turnIndex: 0,
    hands,
    pending: [],
    scores,
    revealed: [],
    log: ["对局开始：3 轮暗牌竞速"],
    finished: false,
  };
}

export function parseDemoQuickState(input: unknown): DemoQuickState {
  return stateSchema.parse(input);
}

export function actDemoQuick(
  state: DemoQuickState,
  action: GameAction,
  ctx: ActionContext,
): GameResult<StateChange<DemoQuickState>> {
  if (state.finished) return error("FINISHED", "对局已结束");
  if (action.type !== "play") return error("UNKNOWN_ACTION", "未知行动");

  const parsed = actionSchema.safeParse(action.payload);
  if (!parsed.success) return error("INVALID_PAYLOAD", "出牌参数不合法");

  const turnSeat = state.seatOrder[state.turnIndex];
  if (turnSeat === undefined) return error("INVALID_STATE", "对局状态异常");
  if (ctx.actor.seat !== turnSeat) {
    return error("NOT_YOUR_TURN", "还没有轮到你出牌");
  }

  const seatKey = String(ctx.actor.seat);
  const hand = state.hands[seatKey] ?? [];
  const cardIndex = hand.indexOf(parsed.data.card);
  if (cardIndex < 0) {
    return error("CARD_NOT_IN_HAND", "这张牌不在你的手牌中");
  }

  const nextHand = [...hand];
  nextHand.splice(cardIndex, 1);
  const pending = [
    ...state.pending,
    { seat: ctx.actor.seat, card: parsed.data.card },
  ];
  const hands = { ...state.hands, [seatKey]: nextHand };
  const log = [...state.log, `座位 ${ctx.actor.seat + 1} 已出牌`];

  if (pending.length < state.seatOrder.length) {
    return {
      ok: true,
      value: {
        state: {
          ...state,
          hands,
          pending,
          turnIndex: state.turnIndex + 1,
          log,
        },
      },
    };
  }

  const winner = [...pending].sort((left, right) => {
    if (right.card !== left.card) return right.card - left.card;
    return left.seat - right.seat;
  })[0]!;
  const scores = {
    ...state.scores,
    [String(winner.seat)]: (state.scores[String(winner.seat)] ?? 0) + 1,
  };
  const roundRecord: DemoQuickRound = {
    round: state.round,
    plays: [...pending].sort((left, right) => left.seat - right.seat),
    winnerSeat: winner.seat,
    winningCard: winner.card,
  };
  const finished = state.round >= state.rounds;
  const nextLog = [
    ...log,
    `第 ${state.round} 轮：座位 ${winner.seat + 1} 以 ${winner.card} 点获胜`,
    ...(finished ? ["对局结束"] : []),
  ];

  let outcome: StateChange<DemoQuickState>["outcome"];
  if (finished) {
    const maxScore = Math.max(...Object.values(scores));
    outcome = {
      winnerSeats: Object.entries(scores)
        .filter(([, score]) => score === maxScore)
        .map(([seat]) => Number(seat))
        .sort((left, right) => left - right),
      reason: "胜局最多",
      summary: { scores },
    };
  }

  const nextState: DemoQuickState = {
    ...state,
    hands,
    pending: [],
    scores,
    revealed: [...state.revealed, roundRecord],
    round: finished ? state.round : state.round + 1,
    turnIndex: 0,
    log: nextLog,
    finished,
  };

  return {
    ok: true,
    value: {
      state: nextState,
      ...(outcome === undefined ? {} : { outcome }),
    },
  };
}

export function runtimeDemoQuick(state: DemoQuickState): GameRuntimeStatus {
  return {
    phase: state.finished ? "finished" : "playing",
    deadlineAt: null,
    finished: state.finished,
  };
}
