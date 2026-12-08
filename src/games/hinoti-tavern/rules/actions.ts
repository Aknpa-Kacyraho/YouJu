import type {
  GameContext,
  GameResult,
  RoundAction,
  StateChange,
} from "../../contract";
import type { JsonObject } from "../../shared/json";
import { DAY_EVENTS } from "./state";
import { goalDone } from "./goals";
import {
  getCharacterScene,
  privateScene,
  type SceneCharacter,
} from "./scenes";
import {
  ACTIONS,
  TOTAL_DAYS,
  type ActionType,
  type PlayerState,
  type TavernState,
  type Vote,
} from "./types";

type DayAction = {
  action: ActionType;
  vote: Vote;
  choice?: string;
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
  const choice = payload["choice"];
  if (
    typeof action !== "string" ||
    !ACTIONS.includes(action as ActionType) ||
    (vote !== "go" && vote !== "stay")
  ) {
    return null;
  }
  return {
    action: action as ActionType,
    vote,
    ...(typeof choice === "string" && choice.length > 0 && choice.length <= 32
      ? { choice }
      : {}),
  };
}

const CHARACTER_LABELS: Record<SceneCharacter, string> = {
  mira: "美禄",
  mizuori: "水织",
  shiel: "希耶儿",
};

function applyCharacterScene(
  player: PlayerState,
  character: SceneCharacter,
  day: number,
  choice: string | undefined,
  state: TavernState,
  lines: string[],
): string {
  const scene = getCharacterScene(character, day, player.sceneChoices);
  const option =
    scene.options.find((entry) => entry.id === choice) ?? scene.options[0]!;
  player.sceneChoices.push({ day, character, choice: option.id });
  const before = player.relationships[character];
  player.relationships[character] = clamp(before + option.effects.rel, 0, 5);
  state.resources.intel += option.effects.intel ?? 0;
  state.resources.clues += option.effects.clues ?? 0;
  state.resources.stamina = clamp(
    state.resources.stamina + (option.effects.stamina ?? 0),
    0,
    7,
  );
  state.resources.funds += option.effects.funds ?? 0;

  let bonus = "";
  if (before < 3 && player.relationships[character] >= 3) {
    if (character === "mira") {
      state.resources.funds += 2000;
      bonus = " 美禄把一份学生会委托交给你，报酬 2000 日元。";
    } else if (character === "mizuori") {
      state.resources.clues += 1;
      bonus = " 水织带你发现了一处被忽略的痕迹。";
    } else {
      state.resources.intel += 1;
      bonus = " 希耶儿把一段旧式演算的波形发给了你。";
    }
  }

  lines.push(
    `座位 ${player.seat + 1} 与${CHARACTER_LABELS[character]}：${option.label}。`,
  );
  return `${option.text}${bonus}`;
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
        privateLine = applyCharacterScene(
          player,
          "mira",
          day,
          choice.choice,
          next,
          lines,
        );
        break;
      case "ask-mizuori":
        privateLine = applyCharacterScene(
          player,
          "mizuori",
          day,
          choice.choice,
          next,
          lines,
        );
        break;
      case "ask-shiel":
        privateLine = applyCharacterScene(
          player,
          "shiel",
          day,
          choice.choice,
          next,
          lines,
        );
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
    const ending =
      team === "truth"
        ? allDone
          ? "truth-all"
          : "truth-partial"
        : next.party.teamwork >= 4
          ? "mist-team"
          : "mist-broken";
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
      ending,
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
