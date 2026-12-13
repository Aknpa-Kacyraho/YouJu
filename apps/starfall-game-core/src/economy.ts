import {
  BANNER_BY_ID,
  CHARACTERS,
  CHARACTER_BY_ID,
  CHARACTER_STORY_ARC_BY_CHARACTER,
  DAILY_TASKS,
  EXPEDITION,
  EXPEDITION_CHARACTER_BONUS,
  EXPEDITION_LOCATIONS,
  EVENT_STORIES,
  GACHA,
  ITEMS,
  MONSTER_FAMILY,
  MONSTER_EVOLUTION,
  PAID_EXPEDITION,
  bannerCharacters,
  bannerIsEnded,
  isPaidExpeditionOpen,
  paidCollectiblesForVersion,
  paidExpeditionVersionAt,
  type BannerDef,
  type BannerId,
  type Rarity,
  type StoryAct,
  type WeeklyGoalTier,
} from "./content";
import type {
  ActiveExpedition,
  BannerPity,
  CharacterStoryProgress,
  ExpeditionState,
  OfflineReport,
  PaidExpeditionState,
  PullFailure,
  PullOutcome,
  PullResult,
  SaveState,
} from "./types";
import { RULES_VERSION } from "./version";

export const BASE_OFFLINE_CAP_SECONDS = 6 * 60 * 60;
export const BASE_OFFLINE_EFFICIENCY = 0.35;
export const MAX_OFFLINE_EFFICIENCY = 0.5;
export const CLICK_COOLDOWN_MS = 30_000;
export const CLICK_REWARD_SECONDS = 10 * 60;
export const NEW_PLAYER_GOLD = 1200;
export const NEW_PLAYER_CONTRACTS = 100;
export const STARLIGHT_GIFT = 320;
export const DAILY_CONTRACTS = 3;

export function createNewSave(now = Date.now()): SaveState {
  let profileId = `profile-${now}-${Math.random().toString(36).slice(2)}`;
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      profileId = crypto.randomUUID();
    }
  } catch {
    // 非安全上下文或旧浏览器回退到时间戳随机串
  }
  return {
    version: 3,
    rulesVersion: RULES_VERSION,
    profileId,
    gold: NEW_PLAYER_GOLD,
    contracts: NEW_PLAYER_CONTRACTS,
    starlightContracts: STARLIGHT_GIFT,
    memoryShards: 0,
    items: {},
    characters: { lysia: { owned: true, stars: 0, shards: 0 } },
    activeCharacter: "lysia",
    gacha: { totalPulls: 0, ssrPity: 0, srPity: 0, urPity: 0 },
    firstTenDone: false,
    lastSettledAt: now,
    lastClickAt: 0,
    lastDailyAt: 0,
    createdAt: now,
    expedition: defaultExpedition(todayKey(now), weekKey(now)),
    paidExpedition: defaultPaidExpedition(),
    stats: {
      totalEarned: 0,
      totalClicks: 0,
      offlineClaims: 0,
      playSeconds: 0,
    },
  };
}

export function itemOwned(save: SaveState, itemId: string): boolean {
  return itemId in save.items;
}

export function itemLevel(save: SaveState, itemId: string): number {
  return save.items[itemId] ?? -1;
}

export function facilityRatePerHour(
  itemId: string,
  level: number,
): number {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item?.baseRatePerHour) return 0;
  return item.baseRatePerHour * Math.pow(item.rateGrowthFactor ?? 1.25, level);
}

export function activeCharacterDef(save: SaveState) {
  if (!save.activeCharacter) return null;
  const def = CHARACTER_BY_ID.get(save.activeCharacter) ?? null;
  if (!def || !save.characters[def.id]?.owned) return null;
  return def;
}

export function globalBonusRate(save: SaveState): number {
  let bonus = 0;
  for (const item of ITEMS) {
    if (itemOwned(save, item.id) && item.globalBonus) bonus += item.globalBonus;
  }
  const active = activeCharacterDef(save);
  if (active) bonus += active.globalBonus;
  return bonus;
}

export function postBonusFor(save: SaveState, itemId: string): number {
  const active = activeCharacterDef(save);
  if (!active) return 0;
  if (!active.post.facilities.includes(itemId)) return 0;
  const evolution =
    active.rarity === "R"
      ? Math.min(3, save.monsterEvolution?.[active.id] ?? 0)
      : 0;
  return active.post.bonus + evolution * MONSTER_EVOLUTION.postBonusPerStage;
}

export function totalRatePerHour(save: SaveState): number {
  const global = globalBonusRate(save);
  let total = 0;
  for (const item of ITEMS) {
    if (item.type !== "facility") continue;
    const level = itemLevel(save, item.id);
    if (level < 0) continue;
    const base = facilityRatePerHour(item.id, level);
    total += base * (1 + global + postBonusFor(save, item.id));
  }
  return total;
}

export function ratePerSecond(save: SaveState): number {
  return totalRatePerHour(save) / 3600;
}

export function offlineCapSeconds(save: SaveState): number {
  let cap = BASE_OFFLINE_CAP_SECONDS;
  for (const item of ITEMS) {
    if (itemOwned(save, item.id) && item.offlineCapBonus) {
      cap += item.offlineCapBonus;
    }
  }
  return cap;
}

export function offlineEfficiency(save: SaveState): number {
  let efficiency = BASE_OFFLINE_EFFICIENCY;
  const active = activeCharacterDef(save);
  if (active?.id === "noelle") efficiency += 0.05;
  if (active?.id === "hoshiori") efficiency += 0.05;
  if (active?.id === "evelyn") efficiency += 0.03;
  return Math.min(MAX_OFFLINE_EFFICIENCY, efficiency);
}

export function upgradeCost(
  save: SaveState,
  itemId: string,
  level: number,
): number {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item) return 0;
  const base = item.price * Math.pow(item.upgradeCostFactor ?? 1.65, level);
  const discount = save.characters["noelle"]?.owned ? 0.95 : 1;
  return Math.ceil(base * discount);
}

export function canBuy(save: SaveState, itemId: string): boolean {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item) return false;
  if (itemOwned(save, itemId)) return false;
  if (save.stats.totalEarned < item.unlockAt) return false;
  return save.gold >= item.price;
}

export function canUpgrade(save: SaveState, itemId: string): boolean {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || item.type !== "facility") return false;
  const level = itemLevel(save, itemId);
  if (level < 0) return false;
  if (level >= (item.maxLevel ?? 0)) return false;
  return save.gold >= upgradeCost(save, itemId, level);
}

export function buyItem(
  save: SaveState,
  itemId: string,
  now = Date.now(),
): SaveState | null {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || !canBuy(save, itemId)) return null;
  return {
    ...save,
    gold: save.gold - item.price,
    items: { ...save.items, [itemId]: 0 },
    lastSettledAt: now,
  };
}

export function upgradeItem(
  save: SaveState,
  itemId: string,
  now = Date.now(),
): SaveState | null {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || item.type !== "facility" || !canUpgrade(save, itemId)) return null;
  const level = itemLevel(save, itemId);
  return {
    ...save,
    gold: save.gold - upgradeCost(save, itemId, level),
    items: { ...save.items, [itemId]: level + 1 },
    lastSettledAt: now,
  };
}

export function settleOffline(
  save: SaveState,
  now = Date.now(),
  efficiencyOverride?: number,
): { save: SaveState; report: OfflineReport } {
  const elapsedMs = Math.max(0, now - save.lastSettledAt);
  const capMs = offlineCapSeconds(save) * 1000;
  const effectiveMs = Math.min(elapsedMs, capMs);
  const efficiency = efficiencyOverride ?? offlineEfficiency(save);
  const rate = ratePerSecond(save);
  const gain = rate * (effectiveMs / 1000) * efficiency;
  return {
    save: {
      ...save,
      gold: save.gold + gain,
      lastSettledAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gain,
        offlineClaims:
          save.stats.offlineClaims + (effectiveMs > 1000 ? 1 : 0),
      },
    },
    report: {
      elapsedSeconds: elapsedMs / 1000,
      effectiveSeconds: effectiveMs / 1000,
      capped: elapsedMs > capMs,
      gain,
      ratePerSecond: rate,
      efficiency,
    },
  };
}

export function tick(save: SaveState, now = Date.now()): SaveState {
  const elapsedMs = Math.max(0, now - save.lastSettledAt);
  if (elapsedMs <= 0) return save;
  const gain = ratePerSecond(save) * (elapsedMs / 1000);
  return {
    ...save,
    gold: save.gold + gain,
    lastSettledAt: now,
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + gain,
      playSeconds: save.stats.playSeconds + elapsedMs / 1000,
    },
  };
}

export interface ClickResult {
  save: SaveState;
  gain: number;
  cooldownMs: number;
}

export function clickReward(
  save: SaveState,
  now = Date.now(),
): ClickResult | null {
  const remaining = save.lastClickAt + CLICK_COOLDOWN_MS - now;
  if (remaining > 0) return null;
  const active = activeCharacterDef(save);
  const clickBonus = active?.id === "coco" ? 1.1 : 1;
  const gain = Math.max(5, ratePerSecond(save) * CLICK_REWARD_SECONDS) * clickBonus;
  return {
    save: {
      ...save,
      gold: save.gold + gain,
      lastClickAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gain,
        totalClicks: save.stats.totalClicks + 1,
      },
    },
    gain,
    cooldownMs: CLICK_COOLDOWN_MS,
  };
}

export function dailyBonus(
  save: SaveState,
  now = Date.now(),
): { save: SaveState; claimed: boolean; contracts: number; gold: number } {
  const today = todayKey(now);
  const last = save.lastDailyAt ? todayKey(save.lastDailyAt) : "";
  if (today === last) {
    return { save, claimed: false, contracts: 0, gold: 0 };
  }
  const gold = Math.max(50, Math.round(ratePerSecond(save) * CLICK_REWARD_SECONDS));
  return {
    save: {
      ...save,
      gold: save.gold + gold,
      contracts: save.contracts + DAILY_CONTRACTS,
      lastDailyAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gold,
      },
    },
    claimed: true,
    contracts: DAILY_CONTRACTS,
    gold,
  };
}

export function todayKey(now = Date.now()): string {
  // 服务器权威统一 UTC 日界，避免客户端时区影响每日刷新。
  return new Date(now).toISOString().slice(0, 10);
}

export function ensureDailyTasks(
  save: SaveState,
  now = Date.now(),
): SaveState {
  const date = todayKey(now);
  if (save.dailyTasks?.date === date) return save;
  const hasCharacter = Object.values(save.characters).some(
    (character) => character.owned,
  );
  const dayIndex = Math.floor(now / 86_400_000);
  const rotated = ["buy", "equip", "pull"][dayIndex % 3];
  const third =
    (rotated === "equip" && !hasCharacter) ||
    (rotated === "pull" && save.contracts < 10)
      ? "buy"
      : rotated;
  const ids = ["click", "upgrade", third];
  return {
    ...save,
    dailyTasks: {
      date,
      tasks: ids.map((id) => {
        const def = DAILY_TASKS.find((entry) => entry.id === id) ?? DAILY_TASKS[0];
        return {
          id: def.id,
          progress: 0,
          target: def.target,
          claimed: false,
        };
      }),
    },
  };
}

export function markDailyTask(
  save: SaveState,
  id: string,
  now = Date.now(),
): SaveState {
  const current = ensureDailyTasks(save, now);
  const dailyTasks = current.dailyTasks;
  if (!dailyTasks) return current;
  return {
    ...current,
    dailyTasks: {
      ...dailyTasks,
      tasks: dailyTasks.tasks.map((task) =>
        task.id === id && !task.claimed
          ? { ...task, progress: Math.min(task.target, task.progress + 1) }
          : task,
      ),
    },
  };
}

export function claimDailyTask(
  save: SaveState,
  id: string,
  now = Date.now(),
): SaveState | null {
  const current = ensureDailyTasks(save, now);
  const dailyTasks = current.dailyTasks;
  if (!dailyTasks) return null;
  const task = dailyTasks.tasks.find((entry) => entry.id === id);
  const def = DAILY_TASKS.find((entry) => entry.id === id);
  if (!task || !def || task.claimed || task.progress < task.target) {
    return null;
  }
  return {
    ...current,
    gold: current.gold + def.rewardGold,
    contracts: current.contracts + def.rewardContracts,
    dailyTasks: {
      ...dailyTasks,
      tasks: dailyTasks.tasks.map((entry) =>
        entry.id === id ? { ...entry, claimed: true } : entry,
      ),
    },
    stats: {
      ...current.stats,
      totalEarned: current.stats.totalEarned + def.rewardGold,
    },
  };
}

export interface MonsterMilestone {
  count: number;
  gold: number;
  contracts: number;
}

export function claimWeeklyGoalReward(
  save: SaveState,
  tier: WeeklyGoalTier,
  week: string,
  progress: number,
): SaveState | null {
  if (progress < tier.threshold) return null;
  const claimed =
    save.weeklyGoal?.week === week ? (save.weeklyGoal.claimed ?? []) : [];
  if (claimed.includes(tier.id)) return null;
  return {
    ...save,
    gold: save.gold + tier.gold,
    contracts: save.contracts + tier.contracts,
    starlightContracts: (save.starlightContracts ?? 0) + tier.starlight,
    weeklyGoal: { week, claimed: [...claimed, tier.id] },
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + tier.gold,
    },
  };
}

export function claimMonsterMilestone(
  save: SaveState,
  milestone: MonsterMilestone,
): SaveState | null {
  const owned = CHARACTERS.filter(
    (character) =>
      character.rarity === "R" && save.characters[character.id]?.owned,
  ).length;
  if (owned < milestone.count) return null;
  if (save.claimedMonsterMilestones?.includes(milestone.count)) return null;
  return {
    ...save,
    gold: save.gold + milestone.gold,
    contracts: save.contracts + milestone.contracts,
    claimedMonsterMilestones: [
      ...(save.claimedMonsterMilestones ?? []),
      milestone.count,
    ],
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + milestone.gold,
    },
  };
}

function randomFloat(): number {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return array[0] / 2 ** 32;
}

export function starCostFor(characterId: string, stars: number): number {
  const def = CHARACTER_BY_ID.get(characterId);
  const base =
    def?.rarity === "UR"
      ? 100
      : def?.rarity === "SSR"
        ? 60
        : def?.rarity === "SR"
          ? 20
          : 10;
  return base * (stars + 1);
}

export function canStarUp(save: SaveState, characterId: string): boolean {
  const current = save.characters[characterId];
  if (!current?.owned) return false;
  if (current.stars >= 3) return false;
  return current.shards >= starCostFor(characterId, current.stars);
}

export function starUp(
  save: SaveState,
  characterId: string,
): SaveState | null {
  if (!canStarUp(save, characterId)) return null;
  const current = save.characters[characterId];
  return {
    ...save,
    characters: {
      ...save.characters,
      [characterId]: {
        ...current,
        stars: current.stars + 1,
        shards: current.shards - starCostFor(characterId, current.stars),
      },
    },
  };
}

export function equipCharacter(
  save: SaveState,
  characterId: string,
): SaveState | null {
  if (!save.characters[characterId]?.owned) return null;
  return { ...save, activeCharacter: characterId };
}

function shardsFor(rarity: Rarity): number {
  if (rarity === "UR") return GACHA.urShards;
  if (rarity === "SSR") return GACHA.ssrShards;
  if (rarity === "SR") return GACHA.srShards;
  return GACHA.rShards;
}

function grantBannerCharacter(
  characters: SaveState["characters"],
  rarity: Rarity,
  banner: BannerDef,
  forceUp: boolean,
): PullResult {
  const pool = bannerCharacters(banner, rarity);
  const upId =
    rarity === "UR"
      ? banner.up?.urId
      : rarity === "SSR"
        ? banner.up?.ssrId
        : undefined;
  let characterId: string;
  if (upId) {
    const others = pool.filter((id) => id !== upId);
    const shouldUp = forceUp || others.length === 0 || randomFloat() < 0.5;
    characterId = shouldUp
      ? upId
      : others[Math.floor(randomFloat() * others.length)];
  } else {
    const fallback = CHARACTERS.filter(
      (entry) => entry.rarity === rarity,
    ).map((entry) => entry.id);
    const candidates = pool.length > 0 ? pool : fallback;
    characterId = candidates[Math.floor(randomFloat() * candidates.length)];
  }
  const current = characters[characterId] ?? {
    owned: false,
    stars: 0,
    shards: 0,
  };
  if (!current.owned) {
    characters[characterId] = { ...current, owned: true };
    return {
      kind: "character",
      characterId,
      rarity,
      isNew: true,
      shards: 0,
    };
  }
  const add = shardsFor(rarity);
  characters[characterId] = {
    ...current,
    shards: current.shards + add,
  };
  return {
    kind: "character",
    characterId,
    rarity,
    isNew: false,
    shards: add,
  };
}

function emptyPity(): BannerPity {
  return {
    pulls: 0,
    ssrPity: 0,
    srPity: 0,
    urPity: 0,
  };
}

export function bannerPity(
  save: SaveState,
  bannerId: BannerId,
): BannerPity {
  if (bannerId === "standard") {
    return {
      pulls: save.gacha.totalPulls,
      ssrPity: save.gacha.ssrPity,
      srPity: save.gacha.srPity,
      urPity: save.gacha.urPity ?? 0,
    };
  }
  return save.banners?.[bannerId] ?? emptyPity();
}

export function bannerCurrency(
  save: SaveState,
  banner: BannerDef,
): number {
  return banner.currency === "starlight"
    ? (save.starlightContracts ?? 0)
    : save.contracts;
}

export function ensureBannerSave(save: SaveState): SaveState {
  let next = ensurePaidExpedition(save);
  const legacy = next.banners?.starlight;
  if (legacy) {
    const banners = { ...(next.banners ?? {}) };
    delete banners.starlight;
    next = {
      ...next,
      gacha: {
        ...next.gacha,
        totalPulls: next.gacha.totalPulls + legacy.pulls,
        ssrPity: Math.max(next.gacha.ssrPity, legacy.ssrPity),
        srPity: Math.max(next.gacha.srPity, legacy.srPity),
        urPity: Math.max(next.gacha.urPity ?? 0, legacy.urPity),
      },
      banners,
    };
  }
  if (typeof next.starlightContracts === "number") return next;
  return { ...next, starlightContracts: STARLIGHT_GIFT };
}

export function eventStoryViewedChapters(
  save: SaveState,
  storyId: string,
): string[] {
  if (!Object.hasOwn(EVENT_STORIES, storyId)) return [];
  const story = EVENT_STORIES[storyId];
  if (!story) return [];
  const viewed = Array.isArray(save.eventStoriesViewed)
    ? save.eventStoriesViewed
    : [];
  return story.chapters
    .map((chapter) => chapter.id)
    .filter((chapterId) => viewed.includes(chapterId));
}

export function completeEventStoryChapter(
  save: SaveState,
  storyId: string,
  chapterId: string,
): SaveState {
  if (!Object.hasOwn(EVENT_STORIES, storyId)) return save;
  const story = EVENT_STORIES[storyId];
  if (!story) return save;
  const index = story.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (index < 0) return save;
  const viewed = Array.isArray(save.eventStoriesViewed)
    ? save.eventStoriesViewed
    : [];
  if (viewed.includes(chapterId)) return save;
  if (index > 0 && !viewed.includes(story.chapters[index - 1].id)) return save;
  return {
    ...save,
    eventStoriesViewed: [...viewed, chapterId],
  };
}

export function claimEventStoryReward(
  save: SaveState,
  storyId: string,
): SaveState {
  if (!Object.hasOwn(EVENT_STORIES, storyId)) return save;
  const story = EVENT_STORIES[storyId];
  if (!story) return save;
  const viewed = Array.isArray(save.eventStoriesViewed)
    ? save.eventStoriesViewed
    : [];
  if (!story.chapters.every((chapter) => viewed.includes(chapter.id))) {
    return save;
  }
  const claimed = Array.isArray(save.eventStoryRewardsClaimed)
    ? save.eventStoryRewardsClaimed
    : [];
  if (claimed.includes(storyId)) return save;
  return {
    ...save,
    gold: save.gold + story.reward.gold,
    starlightContracts:
      (save.starlightContracts ?? 0) + (story.reward.starlight ?? 0),
    eventStoryRewardsClaimed: [...claimed, storyId],
  };
}

export function pull(
  save: SaveState,
  count: 1 | 10,
  bannerId: BannerId = "standard",
  now: number = Date.now(),
  random: () => number = randomFloat,
): PullOutcome | PullFailure {
  const banner = BANNER_BY_ID.get(bannerId);
  if (!banner) return { ok: false, error: "卡池不存在" };
  if (bannerIsEnded(banner, now)) {
    return { ok: false, error: "本期活动已结束" };
  }
  const cost = count === 10 ? banner.costTen : banner.costSingle;
  if (bannerCurrency(save, banner) < cost) {
    return {
      ok: false,
      error:
        banner.currency === "starlight" ? "星缘契约不足" : "招募契约不足",
    };
  }

  const pity = { ...bannerPity(save, bannerId) };
  const characters = { ...save.characters };
  const results: PullResult[] = [];

  const roll = (): { rarity: Rarity; fromPity: boolean } => {
    pity.pulls += 1;
    pity.ssrPity += 1;
    pity.srPity += 1;
    pity.urPity += 1;
    let rarity: Rarity;
    let fromPity = false;
    const allowUR = banner.allowUR === true;
    const urRate = allowUR ? GACHA.urRate : 0;
    if (allowUR && pity.urPity >= GACHA.urHardPity) {
      rarity = "UR";
      fromPity = true;
    } else if (pity.ssrPity >= GACHA.ssrHardPity) {
      rarity = "SSR";
      fromPity = true;
    } else {
      const baseSsrRate = GACHA.ssrRate + (allowUR ? 0 : GACHA.urRate);
      const ssrChance =
        pity.ssrPity >= GACHA.ssrSoftPity
          ? Math.min(
              1 - urRate,
              baseSsrRate +
                (pity.ssrPity - GACHA.ssrSoftPity + 1) * 0.02,
            )
          : baseSsrRate;
      const rollValue = random();
      if (rollValue < urRate) {
        rarity = "UR";
      } else if (rollValue < urRate + ssrChance) {
        rarity = "SSR";
      } else if (pity.srPity >= GACHA.srSoftPity) {
        rarity = "SR";
      } else if (rollValue < urRate + ssrChance + GACHA.srRate) {
        rarity = "SR";
      } else {
        rarity = "R";
      }
    }
    if (rarity === "UR") {
      pity.urPity = 0;
      pity.ssrPity = 0;
      pity.srPity = 0;
    } else if (rarity === "SSR") {
      pity.ssrPity = 0;
      pity.srPity = 0;
    } else if (rarity === "SR") {
      pity.srPity = 0;
    }
    return { rarity, fromPity };
  };

  for (let i = 0; i < count; i += 1) {
    const rolled = roll();
    results.push(
      grantBannerCharacter(
        characters,
        rolled.rarity,
        banner,
        rolled.fromPity,
      ),
    );
  }

  const firstTen =
    count === 10 && banner.id === "standard" && !save.firstTenDone;
  if (
    firstTen &&
    !results.some(
      (result) =>
        result.kind === "character" &&
        (result.rarity === "SSR" || result.rarity === "UR"),
    )
  ) {
    results.pop();
    results.push(grantBannerCharacter(characters, "SSR", banner, false));
  }

  if (
    count === 10 &&
    !results.some(
      (result) =>
        result.kind === "character" &&
        (result.rarity === "SR" ||
          result.rarity === "SSR" ||
          result.rarity === "UR"),
    )
  ) {
    results.pop();
    results.push(grantBannerCharacter(characters, "SR", banner, false));
  }

  const nextSave: SaveState = {
    ...save,
    contracts:
      banner.currency === "contract" ? save.contracts - cost : save.contracts,
    starlightContracts:
      banner.currency === "starlight"
        ? (save.starlightContracts ?? 0) - cost
        : save.starlightContracts,
    characters,
    lastSettledAt: Date.now(),
    ...(firstTen ? { firstTenDone: true } : {}),
    ...(banner.id === "standard"
      ? {
          gacha: {
            totalPulls: pity.pulls,
            ssrPity: pity.ssrPity,
            srPity: pity.srPity,
            urPity: pity.urPity,
          },
        }
      : {
          banners: {
            ...(save.banners ?? {}),
            [banner.id]: pity,
          },
        }),
  };

  return {
    ok: true,
    save: nextSave,
    results,
    cost,
    pityAfter: pity.ssrPity,
  };
}

export function weekKey(now = Date.now()): string {
  const date = new Date(now);
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}

function defaultExpedition(day: string, week: string): ExpeditionState {
  return {
    active: null,
    medals: 0,
    materials: {},
    goldDay: day,
    goldToday: 0,
    week,
    starlightThisWeek: 0,
    exchangeWeek: week,
    exchangeContractThisWeek: 0,
    exchangeStarlightThisWeek: 0,
    shopDay: day,
    shopGoldToday: 0,
    shopWeek: week,
    shopContractThisWeek: 0,
    shopStarlightThisWeek: 0,
  };
}

export function ensureExpeditionSave(
  save: SaveState,
  now = Date.now(),
): SaveState {
  const day = todayKey(now);
  const week = weekKey(now);
  const current = save.expedition ?? defaultExpedition(day, week);
  const sameDay = current.goldDay === day;
  const sameWeek = current.week === week;
  const sameExchangeWeek = current.exchangeWeek === week;
  const sameShopDay = current.shopDay === day;
  const sameShopWeek = current.shopWeek === week;
  return {
    ...save,
    expedition: {
      ...current,
      goldDay: day,
      goldToday: sameDay ? current.goldToday : 0,
      week,
      starlightThisWeek: sameWeek ? current.starlightThisWeek : 0,
      exchangeWeek: week,
      exchangeContractThisWeek: sameExchangeWeek
        ? current.exchangeContractThisWeek
        : 0,
      exchangeStarlightThisWeek: sameExchangeWeek
        ? current.exchangeStarlightThisWeek
        : 0,
      shopDay: day,
      shopGoldToday: sameShopDay ? current.shopGoldToday : 0,
      shopWeek: week,
      shopContractThisWeek: sameShopWeek
        ? current.shopContractThisWeek
        : 0,
      shopStarlightThisWeek: sameShopWeek
        ? current.shopStarlightThisWeek
        : 0,
    },
  };
}

export function defaultPaidExpedition(): PaidExpeditionState {
  return { active: null, tokens: 0, collectibles: [], totalRuns: 0 };
}

export function ensurePaidExpedition(save: SaveState): SaveState {
  const current = save.paidExpedition;
  if (!current) {
    return { ...save, paidExpedition: defaultPaidExpedition() };
  }
  const active =
    current.active &&
    Number.isFinite(current.active.startedAt) &&
    Number.isFinite(current.active.endsAt) &&
    current.active.endsAt > current.active.startedAt
      ? current.active
      : null;
  const tokens = Number.isFinite(current.tokens)
    ? Math.max(0, Math.floor(current.tokens))
    : 0;
  const collectibles = Array.isArray(current.collectibles)
    ? current.collectibles.filter((id) => typeof id === "string")
    : [];
  const totalRuns = Number.isFinite(current.totalRuns)
    ? Math.max(0, Math.floor(current.totalRuns))
    : 0;
  return {
    ...save,
    paidExpedition: { active, tokens, collectibles, totalRuns },
  };
}

export type PaidExpeditionStartResult =
  | { ok: true; save: SaveState }
  | { ok: false; error: string };

export function startPaidExpedition(
  save: SaveState,
  now = Date.now(),
): PaidExpeditionStartResult {
  const current = ensurePaidExpedition(save);
  const state = current.paidExpedition!;
  if (state.active) {
    return { ok: false, error: "星海委托正在进行中" };
  }
  if (!isPaidExpeditionOpen(now)) {
    return { ok: false, error: "星海委托已结束，无法开启新的远征" };
  }
  if (current.gold < PAID_EXPEDITION.costGold) {
    return { ok: false, error: "金币不足，无法支付委托费" };
  }
  return {
    ok: true,
    save: {
      ...current,
      gold: current.gold - PAID_EXPEDITION.costGold,
      paidExpedition: {
        ...state,
        active: {
          startedAt: now,
          endsAt: now + PAID_EXPEDITION.durationHours * 60 * 60 * 1000,
        },
      },
    },
  };
}

export type PaidExpeditionClaimResult =
  | {
      ok: true;
      save: SaveState;
      tokens: number;
      earlyCollectibleId?: string;
    }
  | { ok: false; error: string };

export function claimPaidExpedition(
  save: SaveState,
  now = Date.now(),
  random: () => number = Math.random,
): PaidExpeditionClaimResult {
  const current = ensurePaidExpedition(save);
  const state = current.paidExpedition!;
  if (!state.active) {
    return { ok: false, error: "没有进行中的星海委托" };
  }
  if (now < state.active.endsAt) {
    return { ok: false, error: "星海委托尚未归来" };
  }
  const version = paidExpeditionVersionAt(state.active.startedAt).version;
  const target = paidCollectiblesForVersion(version).find(
    (collectible) => !state.collectibles.includes(collectible.id),
  );
  // 1% 彩蛋只提前带回收藏品，不替代 12 徽记保底。
  const early = target && random() < 0.01 ? target : null;
  return {
    ok: true,
    tokens: PAID_EXPEDITION.tokensPerRun,
    ...(early ? { earlyCollectibleId: early.id } : {}),
    save: {
      ...current,
      paidExpedition: {
        ...state,
        active: null,
        tokens: state.tokens + PAID_EXPEDITION.tokensPerRun,
        collectibles: early
          ? [...state.collectibles, early.id]
          : state.collectibles,
        totalRuns: state.totalRuns + 1,
      },
    },
  };
}

export type PaidCollectibleExchangeResult =
  | { ok: true; save: SaveState; collectibleId: string }
  | { ok: false; error: string };

export function exchangePaidCollectible(
  save: SaveState,
  now = Date.now(),
): PaidCollectibleExchangeResult {
  const current = ensurePaidExpedition(save);
  const state = current.paidExpedition!;
  if (!isPaidExpeditionOpen(now)) {
    return { ok: false, error: "星海委托兑换期限已结束" };
  }
  const target = paidCollectiblesForVersion(PAID_EXPEDITION.version).find(
    (collectible) => !state.collectibles.includes(collectible.id),
  );
  if (!target) {
    return { ok: false, error: "本期收藏品已全部收集" };
  }
  if (state.tokens < PAID_EXPEDITION.exchangeCost) {
    return { ok: false, error: "星海徽记不足" };
  }
  return {
    ok: true,
    collectibleId: target.id,
    save: {
      ...current,
      paidExpedition: {
        ...state,
        tokens: state.tokens - PAID_EXPEDITION.exchangeCost,
        collectibles: [...state.collectibles, target.id],
      },
    },
  };
}

export type ExpeditionGrade = "C" | "B" | "A" | "S";export interface ExpeditionFit {
  score: number;
  grade: ExpeditionGrade;
  multiplier: number;
  roleMatched: boolean;
  familyMatches: number;
  sameFamily: boolean;
}

export function expeditionFit(
  save: SaveState,
  locationId: string,
  characterId: string,
  monsterIds: string[],
): ExpeditionFit | null {
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId,
  );
  const character = CHARACTER_BY_ID.get(characterId);
  if (!location || !character) return null;
  if (!save.characters[characterId]?.owned) return null;
  if (monsterIds.length !== 2) return null;
  if (monsterIds[0] === monsterIds[1]) return null;
  const validMonsters = monsterIds.every((id) => {
    const monster = CHARACTER_BY_ID.get(id);
    return (
      monster?.rarity === "R" && Boolean(save.characters[id]?.owned)
    );
  });
  if (!validMonsters) return null;

  let score: number = EXPEDITION.baseFit;
  const roleMatched = location.roleTargets.includes(character.post.target);
  if (roleMatched) score += EXPEDITION.roleMatchBonus;
  const families = monsterIds
    .map((id) => MONSTER_FAMILY[id])
    .filter((family) => Boolean(family));
  const familyMatches = families.filter((family) =>
    location.families.includes(family),
  ).length;
  score += familyMatches * EXPEDITION.familyMatchBonus;
  score += monsterIds.reduce(
    (sum, id) => sum + (save.monsterEvolution?.[id] ?? 0) * 2,
    0,
  );
  const sameFamily = families.length === 2 && families[0] === families[1];
  if (sameFamily) score += EXPEDITION.sameFamilyBonus;
  if (familyMatches === 2) score += EXPEDITION.bothMatchBonus;
  score += EXPEDITION_CHARACTER_BONUS[characterId] ?? 0;
  score = Math.min(EXPEDITION.maxFit, score);

  const grade: ExpeditionGrade =
    score >= 80 ? "S" : score >= 60 ? "A" : score >= 40 ? "B" : "C";
  const multiplier =
    grade === "S" ? 1.35 : grade === "A" ? 1.2 : grade === "B" ? 1.1 : 1.0;
  return {
    score,
    grade,
    multiplier,
    roleMatched,
    familyMatches,
    sameFamily,
  };
}

export interface ExpeditionTeam {
  characterId: string;
  monsterIds: [string, string];
  fit: ExpeditionFit;
}

/**
 * 在当前已拥有角色里，为指定地点找一套适配度最高的队伍。
 * 只做建议，不自动出发；玩家仍然可以手动换人。
 */
export function bestExpeditionTeam(
  save: SaveState,
  locationId: string,
): ExpeditionTeam | null {
  const girls = CHARACTERS.filter(
    (character) =>
      character.rarity !== "R" && save.characters[character.id]?.owned,
  );
  const monsters = CHARACTERS.filter(
    (character) =>
      character.rarity === "R" && save.characters[character.id]?.owned,
  );
  let best: ExpeditionTeam | null = null;
  for (const girl of girls) {
    for (let i = 0; i < monsters.length; i += 1) {
      for (let j = i + 1; j < monsters.length; j += 1) {
        const fit = expeditionFit(save, locationId, girl.id, [
          monsters[i].id,
          monsters[j].id,
        ]);
        if (!fit) continue;
        if (!best || fit.score > best.fit.score) {
          best = {
            characterId: girl.id,
            monsterIds: [monsters[i].id, monsters[j].id],
            fit,
          };
        }
      }
    }
  }
  return best;
}

export interface ExpeditionReward {
  gold: number;
  medals: number;
  materialId: string;
  materialName: string;
  materialAmount: number;
  starlight: number;
  explorePoints: number;
  grade: ExpeditionGrade;
}

export function startExpedition(
  save: SaveState,
  locationId: string,
  characterId: string,
  monsterIds: string[],
  now = Date.now(),
): { ok: true; save: SaveState } | { ok: false; error: string } {
  const state = ensureExpeditionSave(save, now);
  if (state.expedition?.active) {
    return { ok: false, error: "已有一支队伍在远征中" };
  }
  if (!Array.isArray(monsterIds)) {
    return { ok: false, error: "队伍配置无效" };
  }
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId,
  );
  if (!location) return { ok: false, error: "远征地点不存在" };
  if (!expeditionFit(state, locationId, characterId, monsterIds)) {
    return { ok: false, error: "队伍配置无效" };
  }
  const active: ActiveExpedition = {
    locationId,
    characterId,
    monsterIds,
    startedAt: now,
    endsAt: now + location.durationHours * 60 * 60 * 1000,
  };
  return {
    ok: true,
    save: {
      ...state,
      expedition: {
        ...state.expedition!,
        active,
      },
    },
  };
}

export function expeditionRewardPreview(
  save: SaveState,
  locationId: string,
  characterId: string,
  monsterIds: string[],
  now = Date.now(),
): ExpeditionReward | null {
  const state = ensureExpeditionSave(save, now);
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId,
  );
  const expedition = state.expedition;
  const fit = expeditionFit(state, locationId, characterId, monsterIds);
  if (!location || !expedition || !fit) return null;

  const rate = ratePerSecond(state);
  const goldCap = rate * EXPEDITION.goldDailyHours * 3600;
  const gold = Math.max(
    0,
    Math.min(
      rate * EXPEDITION.goldPerRunHours * 3600,
      goldCap - expedition.goldToday,
    ),
  );
  const medals = Math.round(location.medalBase * fit.multiplier);
  const materialAmount =
    fit.grade === "S" ? 4 : fit.grade === "A" ? 3 : fit.grade === "B" ? 2 : 1;
  const starlight =
    location.starlightBase > 0
      ? Math.max(
          0,
          Math.min(
            Math.round(location.starlightBase * fit.multiplier),
            EXPEDITION.starlightWeeklyCap - expedition.starlightThisWeek,
          ),
        )
      : 0;
  const explorePoints =
    fit.grade === "S" ? 120 : fit.grade === "A" ? 90 : fit.grade === "B" ? 70 : 50;

  return {
    gold: Math.floor(gold),
    medals,
    materialId: location.materialId,
    materialName: location.materialName,
    materialAmount,
    starlight,
    explorePoints,
    grade: fit.grade,
  };
}

export function claimExpedition(
  save: SaveState,
  now = Date.now(),
): { save: SaveState; reward: ExpeditionReward } | null {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition;
  const active = expedition?.active;
  if (!expedition || !active || now < active.endsAt) return null;
  const reward = expeditionRewardPreview(
    state,
    active.locationId,
    active.characterId,
    active.monsterIds,
    now,
  );
  if (!reward) return null;

  const week = weekKey(now);
  const weekExplore =
    state.exploreWeek?.week === week ? state.exploreWeek.score : 0;
  return {
    save: {
      ...state,
      gold: state.gold + reward.gold,
      starlightContracts:
        (state.starlightContracts ?? 0) + reward.starlight,
      explorePoints: (state.explorePoints ?? 0) + reward.explorePoints,
      exploreWeek: {
        week,
        score: weekExplore + reward.explorePoints,
      },
      expedition: {
        ...expedition,
        active: null,
        medals: expedition.medals + reward.medals,
        materials: {
          ...expedition.materials,
          [reward.materialId]:
            (expedition.materials[reward.materialId] ?? 0) +
            reward.materialAmount,
        },
        goldToday: expedition.goldToday + reward.gold,
        starlightThisWeek: expedition.starlightThisWeek + reward.starlight,
      },
      stats: {
        ...state.stats,
        totalEarned: state.stats.totalEarned + reward.gold,
      },
    },
    reward,
  };
}

export function exchangeExpedition(
  save: SaveState,
  kind: "contract" | "starlight",
  now = Date.now(),
): { ok: true; save: SaveState } | { ok: false; error: string } {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition!;
  if (kind !== "contract" && kind !== "starlight") {
    return { ok: false, error: "兑换类型无效" };
  }
  const isContract = kind === "contract";
  const cost = isContract
    ? EXPEDITION.exchangeContractCost
    : EXPEDITION.exchangeStarlightCost;
  const amount = isContract
    ? EXPEDITION.exchangeContractAmount
    : EXPEDITION.exchangeStarlightAmount;
  const used = isContract
    ? expedition.exchangeContractThisWeek
    : expedition.exchangeStarlightThisWeek;
  const limit = isContract
    ? EXPEDITION.exchangeContractWeekly
    : EXPEDITION.exchangeStarlightWeekly;
  if (used >= limit) return { ok: false, error: "本周兑换次数已用完" };
  if (expedition.medals < cost) return { ok: false, error: "远征勋章不足" };

  return {
    ok: true,
    save: {
      ...state,
      contracts: state.contracts + (isContract ? amount : 0),
      starlightContracts:
        (state.starlightContracts ?? 0) + (isContract ? 0 : amount),
      expedition: {
        ...expedition,
        medals: expedition.medals - cost,
        ...(isContract
          ? { exchangeContractThisWeek: used + 1 }
          : { exchangeStarlightThisWeek: used + 1 }),
      },
    },
  };
}

export function monsterEvolutionStage(
  save: SaveState,
  monsterId: string,
): number {
  if (CHARACTER_BY_ID.get(monsterId)?.rarity !== "R") return 0;
  return Math.min(
    MONSTER_EVOLUTION.maxStage,
    save.monsterEvolution?.[monsterId] ?? 0,
  );
}

export function monsterEvolutionCost(
  save: SaveState,
  monsterId: string,
):
  | {
      stage: number;
      shards: number;
      materialId: string;
      materialName: string;
      materialAmount: number;
    }
  | null {
  const stage = monsterEvolutionStage(save, monsterId);
  if (stage >= MONSTER_EVOLUTION.maxStage) return null;
  const material =
    MONSTER_EVOLUTION.materialCosts[stage] ??
    MONSTER_EVOLUTION.materialCosts[0];
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.materialId === material.id,
  );
  return {
    stage,
    shards: MONSTER_EVOLUTION.shardCosts[stage] ?? 0,
    materialId: material.id,
    materialName: location?.materialName ?? material.id,
    materialAmount: material.amount,
  };
}

export function canEvolveMonster(
  save: SaveState,
  monsterId: string,
): { ok: true } | { ok: false; error: string } {
  const character = CHARACTER_BY_ID.get(monsterId);
  if (character?.rarity !== "R") {
    return { ok: false, error: "只有魔兽可以进化" };
  }
  if (!save.characters[monsterId]?.owned) {
    return { ok: false, error: "尚未获得该魔兽" };
  }
  const cost = monsterEvolutionCost(save, monsterId);
  if (!cost) return { ok: false, error: "已经满阶" };
  if ((save.characters[monsterId]?.shards ?? 0) < cost.shards) {
    return { ok: false, error: `魔兽信物不足（需要 ${cost.shards}）` };
  }
  const material = save.expedition?.materials?.[cost.materialId] ?? 0;
  if (material < cost.materialAmount) {
    return {
      ok: false,
      error: `${cost.materialName}不足（需要 ${cost.materialAmount}）`,
    };
  }
  return { ok: true };
}

export function evolveMonster(
  save: SaveState,
  monsterId: string,
): SaveState | null {
  const check = canEvolveMonster(save, monsterId);
  const cost = monsterEvolutionCost(save, monsterId);
  const expedition = save.expedition;
  if (!check.ok || !cost || !expedition) return null;
  return {
    ...save,
    characters: {
      ...save.characters,
      [monsterId]: {
        ...save.characters[monsterId],
        shards: (save.characters[monsterId]?.shards ?? 0) - cost.shards,
      },
    },
    expedition: {
      ...expedition,
      materials: {
        ...expedition.materials,
        [cost.materialId]:
          (expedition.materials[cost.materialId] ?? 0) -
          cost.materialAmount,
      },
    },
    monsterEvolution: {
      ...(save.monsterEvolution ?? {}),
      [monsterId]: cost.stage + 1,
    },
  };
}

export const AFFECTION_REWARDS = [
  { threshold: 20, gold: 100, contracts: 1 },
  { threshold: 40, gold: 200, contracts: 1 },
  { threshold: 60, gold: 300, contracts: 2 },
  { threshold: 80, gold: 400, contracts: 2 },
  { threshold: 100, gold: 500, contracts: 3 },
] as const;

export function affectionRewardReady(
  save: SaveState,
  characterId: string,
): boolean {
  const character = save.characters[characterId];
  if (!character?.owned) return false;
  const claimed = save.affectionRewards?.[characterId] ?? [];
  return AFFECTION_REWARDS.some(
    (reward) =>
      (character.affection ?? 0) >= reward.threshold &&
      !claimed.includes(reward.threshold),
  );
}

export function claimAffectionReward(
  save: SaveState,
  characterId: string,
): SaveState | null {
  const character = save.characters[characterId];
  if (!character?.owned) return null;
  const claimed = save.affectionRewards?.[characterId] ?? [];
  const pending = AFFECTION_REWARDS.filter(
    (reward) =>
      (character.affection ?? 0) >= reward.threshold &&
      !claimed.includes(reward.threshold),
  );
  if (pending.length === 0) return null;
  const gold = pending.reduce((sum, reward) => sum + reward.gold, 0);
  const contracts = pending.reduce(
    (sum, reward) => sum + reward.contracts,
    0,
  );
  return {
    ...save,
    gold: save.gold + gold,
    contracts: save.contracts + contracts,
    affectionRewards: {
      ...(save.affectionRewards ?? {}),
      [characterId]: [
        ...claimed,
        ...pending.map((reward) => reward.threshold),
      ],
    },
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + gold,
    },
  };
}

export const EXPEDITION_SHOP = {
  gold: {
    label: "5000 金币",
    materialId: "starlight-wood",
    materialAmount: 10,
    limit: 2,
  },
  contract: {
    label: "5 招募契约",
    materialId: "ancient-gear",
    materialAmount: 10,
    limit: 3,
  },
  starlight: {
    label: "5 星缘契约",
    materialId: "star-sand",
    materialAmount: 10,
    limit: 2,
  },
} as const;

export type ExpeditionShopKind = keyof typeof EXPEDITION_SHOP;

export function exchangeExpeditionShop(
  save: SaveState,
  kind: ExpeditionShopKind,
  now = Date.now(),
): { ok: true; save: SaveState } | { ok: false; error: string } {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition!;
  if (!Object.hasOwn(EXPEDITION_SHOP, kind)) {
    return { ok: false, error: "兑换类型无效" };
  }
  const def = EXPEDITION_SHOP[kind];
  const material = expedition.materials[def.materialId] ?? 0;
  if (material < def.materialAmount) {
    const location = EXPEDITION_LOCATIONS.find(
      (entry) => entry.materialId === def.materialId,
    );
    return {
      ok: false,
      error: `${location?.materialName ?? def.materialId}不足`,
    };
  }
  const used =
    kind === "gold"
      ? expedition.shopGoldToday
      : kind === "contract"
        ? expedition.shopContractThisWeek
        : expedition.shopStarlightThisWeek;
  if (used >= def.limit) {
    return { ok: false, error: "兑换次数已用完" };
  }
  const gold = kind === "gold" ? 5000 : 0;
  const contracts = kind === "contract" ? 5 : 0;
  const starlight = kind === "starlight" ? 5 : 0;
  return {
    ok: true,
    save: {
      ...state,
      gold: state.gold + gold,
      contracts: state.contracts + contracts,
      starlightContracts: (state.starlightContracts ?? 0) + starlight,
      expedition: {
        ...expedition,
        materials: {
          ...expedition.materials,
          [def.materialId]: material - def.materialAmount,
        },
        ...(kind === "gold"
          ? { shopGoldToday: used + 1 }
          : kind === "contract"
            ? { shopContractThisWeek: used + 1 }
            : { shopStarlightThisWeek: used + 1 }),
      },
      stats: {
        ...state.stats,
        totalEarned: state.stats.totalEarned + gold,
      },
    },
  };
}

export function characterStoryProgress(
  save: SaveState,
  characterId: string,
): CharacterStoryProgress {
  return (
    save.characterStories?.[characterId] ?? {
      completedActs: [],
      viewedActs: [],
      claimedActs: [],
    }
  );
}

export type CharacterStoryActState =
  | "unknown"
  | "locked"
  | "available"
  | "completed";

/** 只读判断：某幕当前是否可进入。 */
export function characterStoryActState(
  save: SaveState,
  characterId: string,
  actId: string,
): CharacterStoryActState {
  const arc = CHARACTER_STORY_ARC_BY_CHARACTER.get(characterId);
  if (!arc) return "unknown";
  const index = arc.acts.findIndex((act) => act.id === actId);
  if (index < 0) return "unknown";
  const character = save.characters[characterId];
  if (!character?.owned) return "locked";
  const progress = characterStoryProgress(save, characterId);
  if (progress.completedActs.includes(actId)) return "completed";
  const act = arc.acts[index];
  if ((character.affection ?? 0) < act.unlockAffection) return "locked";
  // 必须按顺序推进：前一幕完成后才开放下一幕。
  if (index > 0 && !progress.completedActs.includes(arc.acts[index - 1].id)) {
    return "locked";
  }
  return "available";
}

function sanitizeStoryChoices(
  act: StoryAct,
  choices: Record<string, string> | undefined,
): Record<string, string> {
  const clean: Record<string, string> = {};
  if (!choices) return clean;
  for (const beat of act.beats) {
    const choice = beat.choice;
    if (!choice) continue;
    const optionId = choices[choice.id];
    if (typeof optionId !== "string") continue;
    if (choice.options.some((option) => option.id === optionId)) {
      clean[choice.id] = optionId;
    }
  }
  return clean;
}

export type CharacterStoryCompletion =
  | {
      ok: true;
      save: SaveState;
      reward: { gold: number; starlight: number };
      alreadyCompleted: boolean;
    }
  | { ok: false; error: string };

/**
 * 完成一幕：校验拥有/好感/顺序，首次完成发奖并记录选择。
 * 重复完成幂等返回，不重复发奖。
 */
export function completeCharacterStoryAct(
  save: SaveState,
  characterId: string,
  actId: string,
  choices?: Record<string, string>,
): CharacterStoryCompletion {
  const arc = CHARACTER_STORY_ARC_BY_CHARACTER.get(characterId);
  if (!arc) return { ok: false, error: "角色剧情不存在" };
  const index = arc.acts.findIndex((act) => act.id === actId);
  if (index < 0) return { ok: false, error: "剧情幕不存在" };
  const state = characterStoryActState(save, characterId, actId);
  if (state === "locked") return { ok: false, error: "剧情尚未解锁" };
  if (state === "completed") {
    return {
      ok: true,
      save,
      reward: { gold: 0, starlight: 0 },
      alreadyCompleted: true,
    };
  }

  const act = arc.acts[index];
  const progress = characterStoryProgress(save, characterId);
  const cleanChoices = sanitizeStoryChoices(act, choices);
  const nextProgress: CharacterStoryProgress = {
    completedActs: [...progress.completedActs, act.id],
    viewedActs: [...new Set([...progress.viewedActs, act.id])],
    claimedActs: [...new Set([...progress.claimedActs, act.id])],
    choices: { ...(progress.choices ?? {}), ...cleanChoices },
  };
  const nextSave: SaveState = {
    ...save,
    gold: save.gold + act.reward.gold,
    starlightContracts:
      (save.starlightContracts ?? 0) + (act.reward.starlight ?? 0),
    characterStories: {
      ...(save.characterStories ?? {}),
      [characterId]: nextProgress,
    },
  };
  return {
    ok: true,
    save: nextSave,
    reward: {
      gold: act.reward.gold,
      starlight: act.reward.starlight ?? 0,
    },
    alreadyCompleted: false,
  };
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (value < 10_000) return Math.floor(value).toString();
  if (value < 100_000_000) return `${(value / 10_000).toFixed(1)}万`;
  if (value < 1_000_000_000_000) return `${(value / 100_000_000).toFixed(2)}亿`;
  return `${(value / 1_000_000_000_000).toFixed(2)}万亿`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${Math.max(0, totalMinutes)} 分钟`;
  if (minutes <= 0) return `${hours} 小时`;
  return `${hours} 小时 ${minutes} 分`;
}

export function characterName(characterId: string): string {
  return CHARACTER_BY_ID.get(characterId)?.name ?? characterId;
}

export function affectionLevel(affection = 0): number {
  return Math.min(5, Math.floor(affection / 20));
}

export function addAffection(save: SaveState, amount = 1): SaveState {
  const activeId = save.activeCharacter;
  if (!activeId) return save;
  const current = save.characters[activeId];
  if (!current?.owned) return save;
  return {
    ...save,
    characters: {
      ...save.characters,
      [activeId]: {
        ...current,
        affection: Math.min(100, (current.affection ?? 0) + amount),
      },
    },
  };
}
