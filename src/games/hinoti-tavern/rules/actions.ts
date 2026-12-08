import type {
  GameContext,
  GameResult,
  RoundAction,
  StateChange,
} from "../../contract";
import type { JsonObject } from "../../shared/json";
import { DAY_EVENTS } from "./state";
import { privateScene } from "./scenes";
import {
  ACTIONS,
  TOTAL_DAYS,
  type ActionType,
  type SecretGoal,
  type TavernState,
  type Vote,
} from "./types";

type DayAction = {
  action: ActionType;
  vote: Vote;
};

function error(code: string, message: string) {
  return { ok: false as const, error: { code, message } };
}

function clamp(value: number, min: number, max = Number.MAX_SAFE_INTEGER) {
  return Math.max(min, Math.min(max, value));
}

function parseDayAction(payload: JsonObject): DayAction | null {
  const action = payload["action"];
  const vote = payload["vote"];
  if (
    typeof action !== "string" ||
    !ACTIONS.includes(action as ActionType) ||
    (vote !== "go" && vote !== "stay")
  ) {
    return null;
  }
  return { action: action as ActionType, vote };
}

function goalDone(goal: SecretGoal, state: TavernState): boolean {
  switch (goal) {
    case "explorer":
      return state.resources.clues >= 3;
    case "investigator":
      return state.resources.clues >= 5;
    case "guardian":
      return state.resources.stamina >= 4;
    case "broker":
      return state.resources.funds >= 20000 || state.resources.intel >= 4;
  }
}

export function resolveTavernDay(
  state: TavernState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<TavernState>> {
  void _ctx;
  if (state.phase === "finished") return error("FINISHED", "对局已结束");
  if (actions.length !== state.players.length) {
    return error("MISSING_ACTIONS", "需要所有玩家提交行动");
  }

  const bySeat = new Map<number, DayAction>();
  for (const item of actions) {
    if (item.action.type !== "day") {
      return error("INVALID_ACTION_TYPE", "只接受每日行动");
    }
    if (bySeat.has(item.seat)) {
      return error("DUPLICATE_SEAT", "同一座位提交了多次");
    }
    const parsed = parseDayAction(item.action.payload);
    if (!parsed) return error("INVALID_PAYLOAD", "行动或投票不合法");
    if (!state.players.some((player) => player.seat === item.seat)) {
      return error("INVALID_SEAT", "座位不存在");
    }
    bySeat.set(item.seat, parsed);
  }
  for (const player of state.players) {
    if (!bySeat.has(player.seat)) {
      return error("MISSING_ACTIONS", "缺少玩家行动");
    }
  }

  const next = structuredClone(state);
  const votes = { go: 0, stay: 0 };
  for (const value of bySeat.values()) votes[value.vote] += 1;
  const go = votes.go > votes.stay;
  const unanimous = votes.go === 0 || votes.stay === 0;
  next.party.teamwork = clamp(next.party.teamwork + (unanimous ? 1 : 0), 0);
  next.party.suspicion = clamp(next.party.suspicion + (unanimous ? 0 : 1), 0);

  const day = next.day;
  if (day === 2) {
    if (go) next.resources.clues += 1;
    else next.resources.intel += 1;
  } else if (day === 3) {
    if (go) {
      next.resources.stamina = clamp(next.resources.stamina - 1, 0, 7);
      next.resources.clues += 1;
    } else {
      next.resources.funds += 1000;
    }
  } else if (day === 4) {
    if (go) {
      next.resources.stamina = clamp(next.resources.stamina - 1, 0, 7);
      next.resources.clues += 2;
    } else {
      next.resources.intel += 1;
    }
  }

  const lines: string[] = [
    `第 ${day} 日：${next.event.headline}`,
    `团队投票：${votes.go} 支持 / ${votes.stay} 反对 → ${go ? "前往东区" : "留在酒馆"}`,
  ];

  for (const player of next.players) {
    const choice = bySeat.get(player.seat)!;
    const beforeMira = player.relationships.mira;
    const beforeMizuori = player.relationships.mizuori;
    const beforeShiel = player.relationships.shiel;
    let privateLine = "";

    switch (choice.action) {
      case "investigate":
        if (next.resources.stamina > 0) {
          next.resources.stamina -= 1;
          next.resources.clues += 1;
          privateLine = privateScene("investigate", day);
          lines.push(`座位 ${player.seat + 1} 调查了东区，找到 1 条线索。`);
        } else {
          privateLine = "你太累了，没能走到东区。先休息吧。";
          lines.push(`座位 ${player.seat + 1} 想调查东区，但体力不足。`);
        }
        break;
      case "ask-mira":
        player.relationships.mira = clamp(beforeMira + 1, 0, 5);
        next.resources.intel += 1;
        if (beforeMira < 3 && player.relationships.mira >= 3) {
          next.resources.funds += 2000;
          privateLine = `${privateScene("ask-mira", day)} 她把一份学生会委托交给你，报酬 2000 日元。`;
        } else {
          privateLine = privateScene("ask-mira", day);
        }
        lines.push(`座位 ${player.seat + 1} 与美禄交谈，获得 1 点情报。`);
        break;
      case "ask-mizuori":
        player.relationships.mizuori = clamp(beforeMizuori + 1, 0, 5);
        next.resources.stamina = clamp(next.resources.stamina + 1, 0, 7);
        if (beforeMizuori < 3 && player.relationships.mizuori >= 3) {
          next.resources.clues += 1;
          privateLine = `${privateScene("ask-mizuori", day)} 你注意到一处被忽略的痕迹。`;
        } else {
          privateLine = privateScene("ask-mizuori", day);
        }
        lines.push(`座位 ${player.seat + 1} 和水织训练，体力恢复。`);
        break;
      case "ask-shiel":
        player.relationships.shiel = clamp(beforeShiel + 1, 0, 5);
        next.resources.intel += 1;
        if (beforeShiel < 3 && player.relationships.shiel >= 3) {
          privateLine = `${privateScene("ask-shiel", day)} 她把旧式演算的波形调了出来：这不是现有 DiveGear 的东西。`;
        } else {
          privateLine = privateScene("ask-shiel", day);
        }
        lines.push(`座位 ${player.seat + 1} 找希耶儿分析数据，获得 1 点情报。`);
        break;
      case "rest":
        next.resources.stamina = clamp(next.resources.stamina + 2, 0, 7);
        privateLine = privateScene("rest", day);
        lines.push(`座位 ${player.seat + 1} 在酒馆休息。`);
        break;
      case "work":
        next.resources.funds += 3000;
        privateLine = privateScene("work", day);
        lines.push(`座位 ${player.seat + 1} 去打工，赚到 3000 日元。`);
        break;
      case "share":
        next.resources.intel += 1;
        next.party.teamwork = clamp(next.party.teamwork + 1, 0);
        privateLine = privateScene("share", day);
        lines.push(`座位 ${player.seat + 1} 分享了情报，团队协作 +1。`);
        break;
    }

    if (privateLine) player.privateLog.push(`第 ${day} 日：${privateLine}`);
    if (player.privateLog.length > 30) {
      player.privateLog = player.privateLog.slice(-30);
    }
  }

  next.resources.funds = clamp(next.resources.funds, 0);
  next.resources.intel = clamp(next.resources.intel, 0);
  next.resources.clues = clamp(next.resources.clues, 0);
  next.resources.stamina = clamp(next.resources.stamina, 0, 7);

  next.history.push({
    day,
    headline: next.event.headline,
    lines,
    votes,
  });

  if (day >= TOTAL_DAYS) {
    const team = next.resources.clues >= 5 ? "truth" : "mist";
    const goals = next.players.map((player) => ({
      seat: player.seat,
      goal: player.goal,
      done: goalDone(player.goal, next),
    }));
    const winners = goals.filter((entry) => entry.done).map((entry) => entry.seat);
    const allDone = goals.length > 0 && goals.every((entry) => entry.done);
    const epilogue =
      team === "truth"
        ? [
            "东区的旧设施被重新封锁，但这次你们带回了完整的记录。",
            allDone
              ? "每个人都得到了想要的答案。"
              : "真相公开了，但有人没能完成自己的目标。",
            next.party.suspicion > next.party.teamwork
              ? "酒馆里的猜疑没有完全散去。"
              : "至少今晚，大家还愿意坐在同一张桌子旁。",
          ]
        : [
            "你们把东区的门重新封上，带着各自的秘密回到酒馆。",
            next.party.teamwork >= 4
              ? "团队没有散，但真相留在了黑暗里。"
              : "有人开始怀疑，那扇门是不是应该被打开。",
          ];
    next.phase = "finished";
    next.outcome = {
      team,
      winners,
      goals,
      epilogue,
      reason:
        team === "truth"
          ? "你们揭开了东区异常背后的 DemonsGear 线索。"
          : "线索不足，东区的真相再次被掩埋。",
    };
    return {
      ok: true,
      value: {
        state: next,
        outcome: {
          winnerSeats: winners,
          reason: next.outcome.reason,
          summary: {
            team,
            goals,
            clues: next.resources.clues,
            funds: next.resources.funds,
            stamina: next.resources.stamina,
            intel: next.resources.intel,
          } as unknown as JsonObject,
        },
      },
    };
  }

  next.day = day + 1;
  next.event = DAY_EVENTS[next.day - 1]!;
  return { ok: true, value: { state: next } };
}
