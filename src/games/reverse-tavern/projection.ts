import type { Viewer } from "../contract";
import { CHAPTERS } from "./rules/chapters";
import {
  CHARACTER_IDS,
  CHARACTER_META,
  TOTAL_CHAPTERS,
  type CharacterId,
} from "./rules/characters";
import type { ReverseState, ReverseView } from "./rules/types";

const PERSONAL_ENDINGS: Record<CharacterId, string> = {
  rin: "凛把柜台的备用钥匙推给你：“下次别一个人走。”",
  sumi: "澄把一张折好的地图塞进你手里，背面写着：下次一起确认坐标。",
  chikage: "千景把旧地图的一角撕下来给你：“这是你今晚的凭证。”",
  ritsu: "律在监察记录上停笔，最后写下：同行者，未登记。",
};

export function projectReverseTavern(
  state: ReverseState,
  viewer: Viewer,
): ReverseView {
  const you = state.players.find((player) => player.seat === viewer.seat);
  if (!you) throw new Error("viewer is not a player");
  const chapter = CHAPTERS[state.chapter];
  const variant =
    state.shared.lastWinner && chapter.variants?.[state.shared.lastWinner]
      ? chapter.variants[state.shared.lastWinner]!
      : [];
  const previousChapter =
    state.chapter > 1
      ? CHAPTERS[(state.chapter - 1) as 1 | 2 | 3 | 4 | 5]
      : null;
  const lastWinnerLabel =
    previousChapter?.publicChoice.options.find(
      (option) => option.id === state.shared.lastWinner,
    )?.label ?? null;
  const characterMemories = Object.fromEntries(
    CHARACTER_IDS.map((id) => [
      id,
      you.choices
        .filter((choice) => choice.focus === id)
        .map((choice) => {
          const source = CHAPTERS[choice.chapter as 1 | 2 | 3 | 4 | 5 | 6];
          const scene = source.privateScenes[id];
          const option = scene.options.find((entry) => entry.id === choice.response);
          return {
            chapter: choice.chapter,
            scene: scene.title,
            choice: option?.label ?? "未记录的选择",
            memory: option?.memory ?? "",
          };
        }),
    ]),
  ) as ReverseView["you"]["characterMemories"];

  const personal: string[] = [];
  if (state.outcome) {
    const top = [...CHARACTER_IDS].sort(
      (left, right) => you.relationships[right] - you.relationships[left],
    )[0]!;
    personal.push(
      you.relationships[top] > 0
        ? PERSONAL_ENDINGS[top]
        : "你回到自己的房间。门牌仍然是十二号，但钥匙上多了一道划痕。",
    );
    if (you.clues.length > 0) {
      personal.push(`你带回了 ${you.clues.length} 条私人线索。`);
    }
  }

  return {
    chapter: state.chapter,
    totalChapters: TOTAL_CHAPTERS,
    phase: state.phase,
    selfSeat: viewer.seat,
    ocName: you.ocName,
    chapterContent: {
      chapter: chapter.chapter,
      title: chapter.title,
      eyebrow: chapter.eyebrow,
      recap: [...chapter.recap],
      publicText: [...variant, ...chapter.publicText],
      hook: [...chapter.hook],
      publicChoice: {
        question: chapter.publicChoice.question,
        options: chapter.publicChoice.options.map((option) => ({
          id: option.id,
          label: option.label,
          hint: option.hint,
        })),
      },
      privateScenes: Object.fromEntries(
        CHARACTER_IDS.map((id) => [
          id,
          {
            title: chapter.privateScenes[id].title,
            intro: chapter.privateScenes[id].intro,
            options: chapter.privateScenes[id].options.map((option) => ({
              id: option.id,
              label: option.label,
              hint: option.hint,
            })),
          },
        ]),
      ) as ReverseView["chapterContent"]["privateScenes"],
    },
    characters: CHARACTER_IDS.map((id) => ({
      id,
      name: CHARACTER_META[id].name,
      role: CHARACTER_META[id].role,
      short: CHARACTER_META[id].short,
      portrait: CHARACTER_META[id].portrait,
      accent: CHARACTER_META[id].accent,
      quote: CHARACTER_META[id].quote,
      relationship: you.relationships[id],
    })),
    shared: {
      publicLog: state.shared.publicLog.map((entry) => ({ ...entry })),
      lastResult: state.shared.lastResult ? [...state.shared.lastResult] : null,
      lastWinner: state.shared.lastWinner,
      lastWinnerLabel,
      notes: state.shared.notes.map((note) => ({ ...note })),
    },
    you: {
      relationships: { ...you.relationships },
      memories: [...you.memories],
      clues: [...you.clues],
      choices: you.choices.map((choice) => ({ ...choice })),
      memoryEcho: you.memories.at(-1) ?? null,
      characterMemories,
    },
    outcome: state.outcome
      ? {
          title: state.outcome.title,
          summary: [...state.outcome.summary],
          personal,
        }
      : null,
  };
}
