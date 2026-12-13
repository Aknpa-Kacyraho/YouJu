import type { Rarity } from "./content";

export type ItemType = "facility" | "tool" | "relic";

export interface CharacterSave {
  owned: boolean;
  stars: number;
  shards: number;
  affection?: number;
}

export interface GachaState {
  totalPulls: number;
  ssrPity: number;
  srPity: number;
  urPity: number;
}

export interface BannerPity {
  pulls: number;
  ssrPity: number;
  srPity: number;
  urPity: number;
}

export interface ActiveExpedition {
  locationId: string;
  characterId: string;
  monsterIds: string[];
  startedAt: number;
  endsAt: number;
}

export interface ExpeditionState {
  active: ActiveExpedition | null;
  medals: number;
  materials: Record<string, number>;
  goldDay: string;
  goldToday: number;
  week: string;
  starlightThisWeek: number;
  exchangeWeek: string;
  exchangeContractThisWeek: number;
  exchangeStarlightThisWeek: number;
  shopDay: string;
  shopGoldToday: number;
  shopWeek: string;
  shopContractThisWeek: number;
  shopStarlightThisWeek: number;
}

export interface SaveStats {
  totalEarned: number;
  totalClicks: number;
  offlineClaims: number;
  playSeconds: number;
}

export interface DailyTaskState {
  id: string;
  progress: number;
  target: number;
  claimed: boolean;
}

export interface DailyTasksSave {
  date: string;
  tasks: DailyTaskState[];
}

export interface SaveState {
  version: 3;
  rulesVersion?: string;
  importedFrom?: "local" | "sync-code" | "account-cloud";
  importedAt?: number;
  leaderboardResetAt?: number;
  profileId?: string;
  gold: number;
  contracts: number;
  memoryShards: number;
  items: Record<string, number>;
  characters: Record<string, CharacterSave>;
  activeCharacter: string | null;
  gacha: GachaState;
  lastSettledAt: number;
  lastClickAt: number;
  lastDailyAt: number;
  createdAt: number;
  onboardingRewarded?: boolean;
  claimedMonsterMilestones?: number[];
  dailyTasks?: DailyTasksSave;
  starlightContracts?: number;
  banners?: Record<string, BannerPity>;
  expedition?: ExpeditionState;
  monsterEvolution?: Record<string, number>;
  affectionRewards?: Record<string, number[]>;
  explorePoints?: number;
  exploreWeek?: { week: string; score: number };
  weeklyGoal?: { week: string; claimed: string[] };
  viewedStories?: string[];
  eventStoriesViewed?: string[];
  eventStoryRewardsClaimed?: string[];
  playerName?: string;
  firstTenDone?: boolean;
  stats: SaveStats;
}

export interface OfflineReport {
  elapsedSeconds: number;
  effectiveSeconds: number;
  capped: boolean;
  gain: number;
  ratePerSecond: number;
  efficiency: number;
}

export type PullResult =
  | {
      kind: "character";
      characterId: string;
      rarity: Rarity;
      isNew: boolean;
      shards: number;
    }
  | {
      kind: "shards";
      amount: number;
    };

export interface PullOutcome {
  ok: true;
  save: SaveState;
  results: PullResult[];
  cost: number;
  pityAfter: number;
}

export interface PullFailure {
  ok: false;
  error: string;
}
