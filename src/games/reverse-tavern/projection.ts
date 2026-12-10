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
  sumi: "澄把两张身份记录叠在一起，分给你一张副本：“下次见面，用这个确认我。”",
  chikage: "千景把父亲地图的一角撕下来给你：“这是你今晚的凭证。”",
  ritsu: "律在监察记录上停笔，最后写下：同行者，未登记。",
};

interface SceneCallback {
  chapter: number;
  character: CharacterId;
  previousChapter: number;
  response: string;
  line: string;
}

export const SCENE_CALLBACKS: SceneCallback[] = [
  {
    chapter: 2,
    character: "rin",
    previousChapter: 1,
    response: "ask-partner",
    line: "「你还记得第三条规矩吧？」凛把抹布搭在吧台上。「今晚不管听见什么，都别替空房开门。」",
  },
  {
    chapter: 2,
    character: "sumi",
    previousChapter: 1,
    response: "point-mismatch",
    line: "「你昨天问我相不相信自己死了。」澄把地图摊开。「我想了一夜。还是不相信。但我知道记录是真的。」",
  },
  {
    chapter: 3,
    character: "sumi",
    previousChapter: 2,
    response: "ask-fear",
    line: "「你昨天问我在害怕什么。」澄把袖子拉好。「今天我可以告诉你一半。」",
  },
  {
    chapter: 3,
    character: "rin",
    previousChapter: 2,
    response: "trust-her",
    line: "「你昨天问墙会不会记住声音。」凛把手电照向站台。「现在你知道了。它记得。」",
  },
  {
    chapter: 4,
    character: "chikage",
    previousChapter: 3,
    response: "ask-father",
    line: "「你昨天问我父亲的事。」千景把拓印纸按在桌上。「今天可能会见到他留下的东西。」",
  },
  {
    chapter: 4,
    character: "ritsu",
    previousChapter: 3,
    response: "cover-for-him",
    line: "「上次你替我关掉了定位。」律说。「这次我不问你为什么帮我。」",
  },
  {
    chapter: 5,
    character: "ritsu",
    previousChapter: 4,
    response: "listen-first",
    line: "「你上次说先听她说完。」律把档案推过来。「这次轮到我们听档案说完。」",
  },
  {
    chapter: 6,
    character: "rin",
    previousChapter: 1,
    response: "ask-partner",
    line: "「你第一天问我第三条规矩。」凛把钥匙推过来。「今晚可能要破例了。」",
  },
  {
    chapter: 6,
    character: "ritsu",
    previousChapter: 3,
    response: "cover-for-him",
    line: "「上次你替我关掉了定位。」律把笔放在你面前。「这次，我不替你决定怎么写。」",
  },
];

function sceneCallback(
  chapter: number,
  character: CharacterId,
  choices: ReverseState["players"][number]["choices"],
): string | undefined {
  return SCENE_CALLBACKS.find(
    (callback) =>
      callback.chapter === chapter &&
      callback.character === character &&
      choices.some(
        (choice) =>
          choice.chapter === callback.previousChapter &&
          choice.focus === character &&
          choice.response === callback.response,
      ),
  )?.line;
}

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
      image: chapter.image,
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
        CHARACTER_IDS.map((id) => {
          const scene = chapter.privateScenes[id];
          const callback = sceneCallback(chapter.chapter, id, you.choices);
          return [
            id,
            {
              title: scene.title,
              intro: scene.intro,
              ...(callback ? { callback } : {}),
              options: scene.options.map((option) => ({
                id: option.id,
                label: option.label,
                hint: option.hint,
              })),
            },
          ];
        }),
      ) as ReverseView["chapterContent"]["privateScenes"],
    },
    characters: CHARACTER_IDS.map((id) => ({
      id,
      name: CHARACTER_META[id].name,
      role: CHARACTER_META[id].role,
      short: CHARACTER_META[id].short,
      portrait: CHARACTER_META[id].portrait,
      fullBody: CHARACTER_META[id].fullBody,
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
