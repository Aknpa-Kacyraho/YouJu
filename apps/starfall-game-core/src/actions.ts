import {
  BANNER_BY_ID,
  CHARACTER_STORIES,
  ITEMS,
  MONSTER_MILESTONES,
  PERSONAL_WEEKLY_TIERS,
  WEEKLY_GOAL_TIERS,
  type BannerId,
} from "./content";
import {
  CLICK_COOLDOWN_MS,
  CLICK_REWARD_SECONDS,
  activeCharacterDef,
  addAffection,
  buyItem,
  claimAffectionReward,
  claimDailyTask,
  claimEventStoryReward,
  claimExpedition,
  claimMonsterMilestone,
  claimPaidExpedition,
  claimWeeklyGoalReward,
  completeEventStoryChapter,
  completeCharacterStoryAct,
  dailyBonus,
  equipCharacter,
  evolveMonster,
  exchangeExpedition,
  exchangeExpeditionShop,
  exchangePaidCollectible,
  markDailyTask,
  offlineEfficiency,
  pull,
  ratePerSecond,
  settleOffline,
  starUp,
  startExpedition,
  startPaidExpedition,
  upgradeItem,
  weekKey,
} from "./economy";
import type { OfflineReport, SaveState } from "./types";
import { RULES_VERSION } from "./version";

/** 动作间隔不超过该值视为在线，按 100% 效率结算；超过按离线效率。 */
const ONLINE_WINDOW_MS = 180_000;
const MAX_CLICK_BATCH = 10;

export interface RuleContext {
  now: number;
  random: () => number;
  /** 全服周目标进度，由服务端从排行榜表读取；规则包不访问数据库。 */
  weeklyProgress?: number;
  /** 玩家本周探索积分，与排行榜同源；缺省时回退到存档 exploreWeek。 */
  personalWeekScore?: number;
  rulesVersion?: string;
}

export type Action =
  | { type: "session.enter" }
  | { type: "click.batch"; count: number }
  | { type: "item.buy"; itemId: string }
  | { type: "item.upgrade"; itemId: string }
  | { type: "gacha.pull"; bannerId: BannerId; count: 1 | 10 }
  | { type: "character.equip"; characterId: string }
  | { type: "character.starUp"; characterId: string }
  | { type: "daily.claim" }
  | { type: "dailyTask.claim"; taskId: string }
  | { type: "weekly.claim"; tierId: string; kind: "weekly" | "personal" }
  | { type: "monster.milestone"; threshold: number }
  | { type: "monster.evolve"; characterId: string }
  | { type: "affection.claim"; characterId: string }
  | { type: "story.complete"; storyId: string; chapterId: string }
  | { type: "story.claim"; storyId: string }
  | { type: "character_story.view"; characterId: string }
  | {
      type: "characterStory.completeAct";
      characterId: string;
      actId: string;
      choices?: Record<string, string>;
    }
  | {
      type: "expedition.start";
      locationId: string;
      characterId: string;
      monsterIds: string[];
    }
  | { type: "expedition.claim" }
  | { type: "expedition.exchange"; kind: "contract" | "starlight" }
  | { type: "paidExpedition.start" }
  | { type: "paidExpedition.claim" }
  | { type: "paidExpedition.exchange" }
  | { type: "shop.exchange"; kind: "gold" | "contract" | "starlight" }
  | { type: "onboarding.claim" }
  | { type: "profile.rename"; name: string };

export type ActionFailureCode =
  | "INVALID_ACTION"
  | "UNKNOWN_ACTION"
  | "ACTION_REJECTED";

export type ActionResult =
  | {
      ok: true;
      state: SaveState;
      result: unknown;
      settledAt: number;
      ratePerSecond: number;
      report: OfflineReport;
    }
  | {
      ok: false;
      code: ActionFailureCode;
      message: string;
    };

function reject(
  code: ActionFailureCode,
  message: string,
): ActionResult {
  return { ok: false, code, message };
}

function settleForAction(state: SaveState, now: number) {
  const elapsed = Math.max(0, now - state.lastSettledAt);
  const efficiency = elapsed <= ONLINE_WINDOW_MS ? 1 : offlineEfficiency(state);
  return settleOffline(state, now, efficiency);
}

function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .trim()
    .slice(0, 16);
  return name.length >= 2 ? name : null;
}

export function applyAction(
  state: SaveState,
  action: Action,
  ctx: RuleContext,
): ActionResult {
  // 服务器时间倒退时不结算负收益，也不让 lastSettledAt 倒退。
  const now = Math.max(ctx.now, state.lastSettledAt);
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return reject("INVALID_ACTION", "动作格式无效");
  }

  const settled = settleForAction(state, now);
  let next = settled.save;
  let result: unknown = null;

  switch (action.type) {
    case "session.enter": {
      result = { report: settled.report };
      break;
    }

    case "click.batch": {
      const requested = Math.floor(Number(action.count));
      if (!Number.isFinite(requested) || requested < 1) {
        return reject("INVALID_ACTION", "点击次数无效");
      }
      const count = Math.min(MAX_CLICK_BATCH, requested);
      const last = next.lastClickAt;
      const available =
        last <= 0 ? 1 : Math.floor((now - last) / CLICK_COOLDOWN_MS);
      const accepted = Math.min(count, available);
      if (accepted < 1) return reject("ACTION_REJECTED", "点击冷却中");
      const active = activeCharacterDef(next);
      const bonus = active?.id === "coco" ? 1.1 : 1;
      const gain =
        Math.max(5, ratePerSecond(next) * CLICK_REWARD_SECONDS) * bonus * accepted;
      next = {
        ...next,
        gold: next.gold + gain,
        lastClickAt:
          last <= 0 ? now : last + accepted * CLICK_COOLDOWN_MS,
        stats: {
          ...next.stats,
          totalEarned: next.stats.totalEarned + gain,
          totalClicks: next.stats.totalClicks + accepted,
        },
      };
      next = markDailyTask(addAffection(next), "click");
      result = { gain, accepted, requested: count };
      break;
    }

    case "item.buy": {
      const bought = buyItem(next, action.itemId, now);
      if (!bought) return reject("ACTION_REJECTED", "无法购买该物品");
      next = markDailyTask(addAffection(bought), "buy");
      result = { itemId: action.itemId };
      break;
    }

    case "item.upgrade": {
      const upgraded = upgradeItem(next, action.itemId, now);
      if (!upgraded) return reject("ACTION_REJECTED", "无法升级该设施");
      next = markDailyTask(addAffection(upgraded), "upgrade");
      result = { itemId: action.itemId };
      break;
    }

    case "gacha.pull": {
      if (action.count !== 1 && action.count !== 10) {
        return reject("INVALID_ACTION", "抽卡次数只能是 1 或 10");
      }
      if (!BANNER_BY_ID.has(action.bannerId)) {
        return reject("ACTION_REJECTED", "卡池不存在");
      }
      const outcome = pull(
        next,
        action.count,
        action.bannerId,
        now,
        ctx.random,
      );
      if (!outcome.ok) return reject("ACTION_REJECTED", outcome.error);
      next = markDailyTask(addAffection(outcome.save), "pull");
      result = {
        results: outcome.results,
        cost: outcome.cost,
        pityAfter: outcome.pityAfter,
      };
      break;
    }

    case "character.equip": {
      const equipped = equipCharacter(next, action.characterId);
      if (!equipped) return reject("ACTION_REJECTED", "尚未拥有该角色");
      next = markDailyTask(equipped, "equip");
      result = { characterId: action.characterId };
      break;
    }

    case "character.starUp": {
      const starred = starUp(next, action.characterId);
      if (!starred) return reject("ACTION_REJECTED", "无法升星");
      next = starred;
      result = { characterId: action.characterId };
      break;
    }

    case "daily.claim": {
      const daily = dailyBonus(next, now);
      if (!daily.claimed) return reject("ACTION_REJECTED", "今日奖励已领取");
      next = daily.save;
      result = { gold: daily.gold, contracts: daily.contracts };
      break;
    }

    case "dailyTask.claim": {
      const claimed = claimDailyTask(next, action.taskId, now);
      if (!claimed) return reject("ACTION_REJECTED", "任务尚未完成或已领取");
      next = claimed;
      result = { taskId: action.taskId };
      break;
    }

    case "weekly.claim": {
      const personalTier = PERSONAL_WEEKLY_TIERS.find(
        (entry) => entry.id === action.tierId,
      );
      const globalTier = WEEKLY_GOAL_TIERS.find(
        (entry) => entry.id === action.tierId,
      );
      const tier = personalTier ?? globalTier;
      if (!tier) return reject("ACTION_REJECTED", "周目标不存在");
      const week = weekKey(now);
      const personal = Number.isFinite(ctx.personalWeekScore)
        ? (ctx.personalWeekScore as number)
        : next.exploreWeek?.week === week
          ? next.exploreWeek.score
          : 0;
      // 全服阶段是参与奖励：本周至少完成一次远征领取才可领取。
      if (!personalTier && personal < 1) {
        return reject("ACTION_REJECTED", "本周完成一次远征后才能领取全服奖励");
      }
      const progress = personalTier ? personal : (ctx.weeklyProgress ?? 0);
      const claimed = claimWeeklyGoalReward(next, tier, week, progress);
      if (!claimed) return reject("ACTION_REJECTED", "条件未达成或已领取");
      next = claimed;
      result = { tierId: action.tierId };
      break;
    }

    case "monster.milestone": {
      const milestone = MONSTER_MILESTONES.find(
        (entry) => entry.count === action.threshold,
      );
      if (!milestone) return reject("ACTION_REJECTED", "里程碑不存在");
      const claimed = claimMonsterMilestone(next, milestone);
      if (!claimed) return reject("ACTION_REJECTED", "条件未达成或已领取");
      next = claimed;
      result = { threshold: action.threshold };
      break;
    }

    case "monster.evolve": {
      const evolved = evolveMonster(next, action.characterId);
      if (!evolved) return reject("ACTION_REJECTED", "无法进化该魔兽");
      next = evolved;
      result = { characterId: action.characterId };
      break;
    }

    case "affection.claim": {
      const claimed = claimAffectionReward(next, action.characterId);
      if (!claimed) return reject("ACTION_REJECTED", "没有可领取的好感奖励");
      next = claimed;
      result = { characterId: action.characterId };
      break;
    }

    case "character_story.view": {
      const story = CHARACTER_STORIES[action.characterId];
      if (!story) return reject("ACTION_REJECTED", "角色剧情不存在");
      const character = next.characters[action.characterId];
      if (!character?.owned) {
        return reject("ACTION_REJECTED", "尚未拥有该角色");
      }
      if ((character.affection ?? 0) < story.threshold) {
        return reject("ACTION_REJECTED", "好感度不足");
      }
      const viewed = Array.isArray(next.viewedStories)
        ? next.viewedStories
        : [];
      if (!viewed.includes(action.characterId)) {
        next = { ...next, viewedStories: [...viewed, action.characterId] };
      }
      result = { characterId: action.characterId };
      break;
    }

    case "characterStory.completeAct": {
      const rawChoices = action.choices;
      const choices =
        rawChoices && typeof rawChoices === "object" && !Array.isArray(rawChoices)
          ? Object.fromEntries(
              Object.entries(rawChoices)
                .filter(
                  ([key, value]) =>
                    typeof key === "string" && typeof value === "string",
                )
                .slice(0, 12),
            )
          : undefined;
      const completed = completeCharacterStoryAct(
        next,
        action.characterId,
        action.actId,
        choices,
      );
      if (!completed.ok) return reject("ACTION_REJECTED", completed.error);
      next = completed.save;
      result = {
        characterId: action.characterId,
        actId: action.actId,
        reward: completed.reward,
        alreadyCompleted: completed.alreadyCompleted,
      };
      break;
    }

    case "story.complete": {
      const before = next;
      next = completeEventStoryChapter(
        next,
        action.storyId,
        action.chapterId,
      );
      if (next === before) {
        return reject("ACTION_REJECTED", "剧情章节无效或尚未解锁");
      }
      result = { storyId: action.storyId, chapterId: action.chapterId };
      break;
    }

    case "story.claim": {
      const before = next;
      next = claimEventStoryReward(next, action.storyId);
      if (next === before) {
        return reject("ACTION_REJECTED", "剧情奖励条件未达成或已领取");
      }
      result = { storyId: action.storyId };
      break;
    }

    case "expedition.start": {
      const started = startExpedition(
        next,
        action.locationId,
        action.characterId,
        action.monsterIds,
        now,
      );
      if (!started.ok) return reject("ACTION_REJECTED", started.error);
      next = started.save;
      result = { locationId: action.locationId };
      break;
    }

    case "expedition.claim": {
      const claimed = claimExpedition(next, now);
      if (!claimed) return reject("ACTION_REJECTED", "远征尚未完成");
      next = claimed.save;
      result = { reward: claimed.reward };
      break;
    }

    case "expedition.exchange": {
      const exchanged = exchangeExpedition(next, action.kind, now);
      if (!exchanged.ok) return reject("ACTION_REJECTED", exchanged.error);
      next = exchanged.save;
      result = { kind: action.kind };
      break;
    }

    case "paidExpedition.start": {
      const started = startPaidExpedition(next, now);
      if (!started.ok) return reject("ACTION_REJECTED", started.error ?? "无法开始星海委托");
      next = started.save;
      result = {
        endsAt: next.paidExpedition?.active?.endsAt,
      };
      break;
    }

    case "paidExpedition.claim": {
      const claimed = claimPaidExpedition(next, now, ctx.random);
      if (!claimed.ok) return reject("ACTION_REJECTED", claimed.error ?? "无法领取星海委托");
      next = claimed.save;
      result = {
        tokens: claimed.tokens,
        earlyCollectibleId: claimed.earlyCollectibleId ?? null,
      };
      break;
    }

    case "paidExpedition.exchange": {
      const exchanged = exchangePaidCollectible(next, now);
      if (!exchanged.ok) return reject("ACTION_REJECTED", exchanged.error ?? "无法兑换收藏品");
      next = exchanged.save;
      result = { collectibleId: exchanged.collectibleId };
      break;
    }

    case "shop.exchange": {
      const exchanged = exchangeExpeditionShop(next, action.kind, now);
      if (!exchanged.ok) return reject("ACTION_REJECTED", exchanged.error);
      next = exchanged.save;
      result = { kind: action.kind };
      break;
    }

    case "onboarding.claim": {
      const totalFacilities = Object.keys(next.items).filter((id) => {
        const item = ITEMS.find((entry) => entry.id === id);
        return item?.type === "facility";
      }).length;
      const upgraded = Object.values(next.items).some((level) => level >= 1);
      const done =
        totalFacilities > 0 &&
        next.stats.totalClicks > 0 &&
        next.gacha.totalPulls > 0 &&
        upgraded &&
        (next.expedition?.medals ?? 0) > 0;
      if (!done) return reject("ACTION_REJECTED", "新手目标尚未完成");
      if (next.onboardingRewarded) {
        return reject("ACTION_REJECTED", "新手奖励已领取");
      }
      next = {
        ...next,
        gold: next.gold + 500,
        contracts: next.contracts + 20,
        onboardingRewarded: true,
        stats: {
          ...next.stats,
          totalEarned: next.stats.totalEarned + 500,
        },
      };
      result = { gold: 500, contracts: 20 };
      break;
    }

    case "profile.rename": {
      const name = cleanName(action.name);
      if (!name) return reject("INVALID_ACTION", "昵称需要 2-16 个字符");
      next = { ...next, playerName: name };
      result = { name };
      break;
    }

    default:
      return reject("UNKNOWN_ACTION", "未知操作");
  }

  return {
    ok: true,
    state: next,
    result,
    settledAt: next.lastSettledAt,
    ratePerSecond: ratePerSecond(next),
    report: settled.report,
  };
}

export { RULES_VERSION };
