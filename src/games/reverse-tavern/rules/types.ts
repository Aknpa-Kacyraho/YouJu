import type { CharacterId } from "./characters";

export type PublicChoiceId = string;

export interface SceneOption {
  id: string;
  label: string;
  hint: string;
  text: string;
  rel: number;
  memory: string;
  clue?: string;
}

export interface PrivateScene {
  title: string;
  intro: string;
  options: [SceneOption, SceneOption];
}

export interface PublicChoiceOption {
  id: string;
  label: string;
  hint: string;
  result: string;
}

export interface PublicChoice {
  question: string;
  options: [PublicChoiceOption, PublicChoiceOption, PublicChoiceOption];
  tieBreak: [string, string, string];
}

export interface ChapterDefinition {
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  title: string;
  eyebrow: string;
  /** 章节场景插图；与拍品图一样直出 WebP，不参与规则。 */
  image: string;
  recap: string[];
  publicText: string[];
  /** 上一章公共选择对应的条件化开场；键是上一章选项 id。 */
  variants?: Record<string, string[]>;
  privateScenes: Record<CharacterId, PrivateScene>;
  publicChoice: PublicChoice;
  hook: string[];
}

export interface PlayerChoice {
  chapter: number;
  focus: CharacterId;
  response: string;
  vote: PublicChoiceId;
}

export interface PlayerState {
  seat: number;
  ocName: string;
  relationships: Record<CharacterId, number>;
  memories: string[];
  clues: string[];
  choices: PlayerChoice[];
}

export interface DailyNote {
  chapter: number;
  seat: number;
  author: string;
  body: string;
}

export interface SharedState {
  publicLog: Array<{
    chapter: number;
    title: string;
    result: string;
  }>;
  lastResult: string[] | null;
  lastWinner: string | null;
  notes: DailyNote[];
}

export interface TavernOutcome {
  title: string;
  summary: string[];
}

export interface ReverseState {
  version: 2;
  phase: "playing" | "finished";
  chapter: 1 | 2 | 3 | 4 | 5 | 6;
  players: PlayerState[];
  shared: SharedState;
  outcome: TavernOutcome | null;
}

export interface ReverseView {
  chapter: number;
  totalChapters: number;
  phase: "playing" | "finished";
  selfSeat: number;
  ocName: string;
  chapterContent: {
    chapter: number;
    title: string;
    eyebrow: string;
    image: string;
    recap: string[];
    publicText: string[];
    hook: string[];
    publicChoice: {
      question: string;
      options: Array<{ id: string; label: string; hint: string }>;
    };
    privateScenes: Record<CharacterId, { title: string; intro: string; callback?: string; options: Array<{ id: string; label: string; hint: string }> }>;
  };
  characters: Array<{
    id: CharacterId;
    name: string;
    role: string;
    short: string;
    portrait: string;
    fullBody: string;
    accent: string;
    quote: string;
    relationship: number;
  }>;
  shared: {
    publicLog: Array<{ chapter: number; title: string; result: string }>;
    lastResult: string[] | null;
    lastWinner: string | null;
    lastWinnerLabel: string | null;
    notes: DailyNote[];
  };
  you: {
    relationships: Record<CharacterId, number>;
    memories: string[];
    clues: string[];
    choices: PlayerChoice[];
    memoryEcho: string | null;
    characterMemories: Record<
      CharacterId,
      Array<{ chapter: number; scene: string; choice: string; memory: string }>
    >;
  };
  outcome: {
    title: string;
    summary: string[];
    personal: string[];
  } | null;
}
