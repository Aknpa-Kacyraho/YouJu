export const TAVERN_ID = "hinoti-tavern";
export const TOTAL_DAYS = 5;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export const SECRET_GOALS = [
  "explorer",
  "investigator",
  "guardian",
  "broker",
] as const;

export type SecretGoal = (typeof SECRET_GOALS)[number];

export const GOAL_TEXT: Record<SecretGoal, string> = {
  explorer: "找到至少 3 条关于东区异常的线索",
  investigator: "揭开 DemonsGear 相关真相（线索 ≥ 5）",
  guardian: "结束时队伍体力不低于 4",
  broker: "结束时资金 ≥ 20000，或情报 ≥ 4",
};

export const ACTIONS = [
  "investigate",
  "ask-mira",
  "ask-mizuori",
  "ask-shiel",
  "rest",
  "work",
  "share",
] as const;

export type ActionType = (typeof ACTIONS)[number];

export const ACTION_TEXT: Record<ActionType, { label: string; hint: string }> = {
  investigate: { label: "调查东区", hint: "体力 -1 · 线索 +1" },
  "ask-mira": { label: "向美禄打听", hint: "进入美禄的私人场景" },
  "ask-mizuori": { label: "找水织训练", hint: "进入水织的私人场景" },
  "ask-shiel": { label: "找希耶儿分析", hint: "进入希耶儿的私人场景" },
  rest: { label: "在酒馆休息", hint: "体力 +2" },
  work: { label: "接短期打工", hint: "资金 +3000" },
  share: { label: "分享情报", hint: "情报 +1 · 团队协作 +1" },
};

export type Vote = "go" | "stay";

export interface DayEvent {
  day: number;
  headline: string;
  body: string;
  rumor: string;
}

export interface SceneChoice {
  day: number;
  character: "mira" | "mizuori" | "shiel";
  choice: string;
}

export interface PlayerState {
  seat: number;
  goal: SecretGoal;
  relationships: {
    mira: number;
    mizuori: number;
    shiel: number;
  };
  privateLog: string[];
  sceneChoices: SceneChoice[];
}

export interface DayLog {
  day: number;
  headline: string;
  lines: string[];
  votes: { go: number; stay: number };
}

export interface TavernOutcome {
  team: "truth" | "mist";
  ending: "truth-all" | "truth-partial" | "mist-team" | "mist-broken";
  winners: number[];
  goals: Array<{ seat: number; goal: SecretGoal; done: boolean }>;
  epilogue: string[];
  reason: string;
}

export interface TavernState {
  version: 2;
  phase: "playing" | "finished";
  day: number;
  seed: string;
  resources: {
    funds: number;
    stamina: number;
    intel: number;
    reputation: number;
    clues: number;
  };
  party: {
    teamwork: number;
    suspicion: number;
  };
  players: PlayerState[];
  event: DayEvent;
  history: DayLog[];
  outcome: TavernOutcome | null;
}

export interface TavernView {
  day: number;
  totalDays: number;
  phase: "playing" | "finished";
  selfSeat: number;
  resources: TavernState["resources"];
  party: TavernState["party"];
  event: DayEvent;
  history: DayLog[];
  you: {
    goal: SecretGoal;
    goalText: string;
    relationships: PlayerState["relationships"];
    privateLog: string[];
    sceneChoices: SceneChoice[];
    personalEpilogue: string[];
  };
  outcome: TavernOutcome | null;
}
