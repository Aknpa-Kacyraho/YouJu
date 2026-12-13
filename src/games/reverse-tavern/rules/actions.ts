import type {
  ActionContext,
  GameAction,
  GameContext,
  GameResult,
  GameRuleError,
  RoundAction,
  StateChange,
} from "../../contract";
import type { JsonObject } from "../../shared/json";
import { CHAPTERS } from "./chapters";
import {
  CHARACTER_IDS,
  TOTAL_CHAPTERS,
  type CharacterId,
} from "./characters";
import type {
  PlayerChoice,
  PublicChoiceId,
  ReverseState,
} from "./types";

type ChapterAction = {
  focus: CharacterId;
  response: string;
  vote: PublicChoiceId;
};

function error(code: string, message: string) {
  return { ok: false as const, error: { code, message } };
}

function parseAction(payload: JsonObject): ChapterAction | null {
  const focus = payload["focus"];
  const response = payload["response"];
  const vote = payload["vote"];
  if (
    typeof focus !== "string" ||
    !CHARACTER_IDS.includes(focus as CharacterId) ||
    typeof response !== "string" ||
    response.length < 1 ||
    response.length > 40 ||
    typeof vote !== "string" ||
    vote.length < 1 ||
    vote.length > 40
  ) {
    return null;
  }
  return { focus: focus as CharacterId, response, vote };
}

function clamp(value: number) {
  return Math.max(0, Math.min(5, value));
}

const FINAL_EPILOGUES: Record<string, string[]> = {
  anchor: [
    "三年前的雨宫澄确实死了；现在的雨宫澄也确实活着。",
    "逆页酒馆被承认为归档工程的见证人，而不是归档对象。",
    "门外多了一条地图上没有名字的街。",
  ],
  publish: [
    "城市地图重新出现逆页酒馆，旁边多了四个名字：久世凛、雨宫澄、白石千景、早乙女律。",
    "但屏幕下方出现一行新提示：部分市民对上述记录提出异议。",
    "凛拿起抹布：「至少这次，他们得先承认自己看见了。」",
  ],
  hide: [
    "酒馆从城市地图上消失，只留下门后那条走廊。",
    "澄的状况稳定下来，但她的名字只留在你们自己的登记簿上。",
    "愿意记住的人，仍然能找到那扇门。",
  ],
};

/** 提交前校验：单行动即可判定的非法内容不进入提交表。 */
export function validateReverseAction(
  state: ReverseState,
  action: GameAction,
  ctx: ActionContext,
): GameRuleError | null {
  if (state.phase === "finished") {
    return { code: "FINISHED", message: "故事已经结束" };
  }
  if (action.type !== "chapter") {
    return { code: "INVALID_ACTION_TYPE", message: "只接受章节行动" };
  }
  if (!state.players.some((player) => player.seat === ctx.actor.seat)) {
    return { code: "INVALID_SEAT", message: "座位不存在" };
  }
  if (!parseAction(action.payload)) {
    return { code: "INVALID_PAYLOAD", message: "行动内容不完整" };
  }
  return null;
}

function biggerVote(
  votes: PublicChoiceId[],
  tieBreak: readonly string[],
): PublicChoiceId {
  const counts = new Map<PublicChoiceId, number>();
  for (const vote of votes) counts.set(vote, (counts.get(vote) ?? 0) + 1);
  const max = Math.max(...counts.values());
  const tied = [...counts.entries()]
    .filter(([, count]) => count === max)
    .map(([id]) => id);
  return tieBreak.find((id) => tied.includes(id)) ?? tied[0]!;
}

export function resolveReverseChapter(
  state: ReverseState,
  actions: readonly RoundAction[],
  _ctx: GameContext,
): GameResult<StateChange<ReverseState>> {
  void _ctx;
  if (state.phase === "finished") return error("FINISHED", "故事已经结束");
  if (actions.length !== state.players.length) {
    return error("MISSING_ACTIONS", "需要所有玩家提交");
  }

  const bySeat = new Map<number, ChapterAction>();
  for (const item of actions) {
    if (item.action.type !== "chapter") {
      return error("INVALID_ACTION_TYPE", "只接受章节行动");
    }
    if (bySeat.has(item.seat)) {
      return error("DUPLICATE_SEAT", "同一座位提交了多次");
    }
    const parsed = parseAction(item.action.payload);
    if (!parsed) return error("INVALID_PAYLOAD", "行动内容不完整");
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

  const chapter = CHAPTERS[state.chapter];
  const next = structuredClone(state);
  const votes: string[] = [];

  for (const player of next.players) {
    const action = bySeat.get(player.seat)!;
    const scene = chapter.privateScenes[action.focus];
    const option =
      scene.options.find((entry) => entry.id === action.response) ??
      scene.options[0]!;
    player.relationships[action.focus] = clamp(
      player.relationships[action.focus] + option.rel,
    );
    player.memories.push(option.memory);
    if (option.clue && !player.clues.includes(option.clue)) {
      player.clues.push(option.clue);
    }
    const choice: PlayerChoice = {
      chapter: state.chapter,
      focus: action.focus,
      response: option.id,
      vote: action.vote,
    };
    player.choices.push(choice);
    votes.push(action.vote);
  }

  const winner = biggerVote(votes, chapter.publicChoice.tieBreak);
  const winnerOption =
    chapter.publicChoice.options.find((entry) => entry.id === winner) ??
    chapter.publicChoice.options[0]!;

  // 多数决定路线，但少数派的声音留在公共记录里；不改变胜负，
  // 只让玩家看到自己的立场没有被系统当成“没发生过”。
  const minorityLabels = [
    ...new Set(
      votes
        .filter((vote) => vote !== winner)
        .map(
          (vote) =>
            chapter.publicChoice.options.find((entry) => entry.id === vote)
              ?.label ?? vote,
        ),
    ),
  ];
  const minorityLine =
    minorityLabels.length > 0
      ? `票数没有让所有人改变主意。有人仍然主张「${minorityLabels.join("」「")}」。`
      : null;

  next.shared.publicLog.push({
    chapter: state.chapter,
    title: chapter.title,
    result: minorityLine
      ? `${winnerOption.result}\n${minorityLine}`
      : winnerOption.result,
  });
  next.shared.lastResult = minorityLine
    ? [winnerOption.result, minorityLine]
    : [winnerOption.result];
  next.shared.lastWinner = winner;

  for (const player of next.players) {
    const action = bySeat.get(player.seat)!;
    if (action.vote !== winner) {
      const own =
        chapter.publicChoice.options.find((entry) => entry.id === action.vote) ??
        chapter.publicChoice.options[0]!;
      player.memories.push(
        `你当时主张「${own.label}」，最后大家选择了「${winnerOption.label}」。`,
      );
    }
  }

  if (state.chapter >= TOTAL_CHAPTERS) {
    next.phase = "finished";
    next.outcome = {
      title: "第一卷 · 地图上没有的房间",
      summary: [
        winnerOption.result,
        ...(FINAL_EPILOGUES[winner] ?? FINAL_EPILOGUES.anchor!),
      ],
    };
  } else {
    next.chapter = (state.chapter + 1) as 1 | 2 | 3 | 4 | 5 | 6;
  }

  return { ok: true, value: { state: next } };
}
