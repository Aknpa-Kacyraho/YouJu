/**
 * 活动中心：静态活动目录 + 从现有存档派生的运行时状态。
 *
 * 首期不新增 API、持久化字段或 stateVersion；只负责展示与路由。
 * 活动是否真正开放、奖励是否可领，仍以现有存档/建造/远征接口为准。
 */

import {
  BANNER_BY_ID,
  CHARACTERS,
  MONSTER_MILESTONES,
  PAID_EXPEDITION,
  bannerIsEnded,
  type BannerId,
} from "./content";
import { affectionRewardReady } from "./economy";
import type { BuildState } from "./build";
import type { SaveState } from "./types";

export type EventCategory = "limited" | "permanent";

export type EventStatus = "active" | "ended" | "completed";

export type EventAction =
  | { kind: "embed"; target: "build" | "onboarding" }
  | {
      kind: "navigate";
      tab: "gacha" | "characters" | "expedition";
      bannerId?: BannerId;
      characterFilter?: "monsters";
    };

export interface EventDefinition {
  id: string;
  category: EventCategory;
  title: string;
  subtitle: string;
  rewardSummary: string;
  action: EventAction;
  actionLabel?: string;
}

export interface EventCard {
  definition: EventDefinition;
  status: EventStatus;
  statusLabel: string;
  progressLabel: string | null;
  claimable: boolean;
}

export interface EventViewContext {
  now: number;
  save: SaveState;
  buildState: BuildState | null;
  buildError: boolean;
  onboarding: {
    done: boolean;
    rewarded: boolean;
    count: number;
    total: number;
  };
}

export const EVENT_CATEGORY_LABEL: Record<EventCategory, string> = {
  limited: "限时活动",
  permanent: "常驻内容",
};

export const EVENT_DEFINITIONS: readonly EventDefinition[] = [
  {
    id: "starbridge-build",
    category: "limited",
    title: "星桥修复",
    subtitle: "S1 全服共同建造 · 阶段奖励",
    rewardSummary: "贡献金币推进阶段，解锁建设纪念与阶段奖励",
    action: { kind: "embed", target: "build" },
  },
  {
    id: "hoshiori-banner",
    category: "limited",
    title: "星海邂逅",
    subtitle: "限定 UR · 星织",
    rewardSummary: "限定招募池；星缘契约跨活动保留",
    action: { kind: "navigate", tab: "gacha", bannerId: "limited-ur" },
    actionLabel: "前往招募",
  },
  {
    id: "star-sea-commission",
    category: "limited",
    title: "星海委托",
    subtitle: "S1 付费远征 · 限定收藏品",
    rewardSummary: "开启委托收集星海徽记，兑换本期纪念品",
    action: { kind: "navigate", tab: "expedition" },
    actionLabel: "前往远征",
  },
  {
    id: "onboarding",
    category: "permanent",
    title: "新人手册",
    subtitle: "5 步跑通经营 → 招募 → 远征",
    rewardSummary: "完成全部步骤领取 +20 契约 +500 金币",
    action: { kind: "embed", target: "onboarding" },
  },
  {
    id: "monster-milestones",
    category: "permanent",
    title: "魔兽图鉴奖励",
    subtitle: "收集 5 / 10 / 15 / 21 种魔兽",
    rewardSummary: "阶段奖励在角色页领取",
    action: {
      kind: "navigate",
      tab: "characters",
      characterFilter: "monsters",
    },
    actionLabel: "前往图鉴",
  },
  {
    id: "affection-rewards",
    category: "permanent",
    title: "好感度奖励",
    subtitle: "角色好感 20 / 40 / 60 / 80 / 100",
    rewardSummary: "在角色详情领取金币与契约",
    action: { kind: "navigate", tab: "characters" },
    actionLabel: "查看角色",
  },
] as const;

const MONSTERS = CHARACTERS.filter((character) => character.rarity === "R");

function ownedMonsterCount(save: SaveState): number {
  return MONSTERS.filter((character) => save.characters[character.id]?.owned)
    .length;
}

function monsterClaimable(save: SaveState): boolean {
  const owned = ownedMonsterCount(save);
  return MONSTER_MILESTONES.some(
    (milestone) =>
      owned >= milestone.count &&
      !(save.claimedMonsterMilestones?.includes(milestone.count) ?? false),
  );
}

function monsterCompleted(save: SaveState): boolean {
  return MONSTER_MILESTONES.every((milestone) =>
    save.claimedMonsterMilestones?.includes(milestone.count),
  );
}

function affectionClaimable(save: SaveState): boolean {
  return CHARACTERS.some((character) => affectionRewardReady(save, character.id));
}

function paidClaimable(save: SaveState, now: number): boolean {
  const active = save.paidExpedition?.active;
  return Boolean(active && now >= active.endsAt);
}

function isPaidEnded(now: number): boolean {
  return now >= Date.parse(PAID_EXPEDITION.endsAt);
}

function isPaidStarted(now: number): boolean {
  return now >= Date.parse(PAID_EXPEDITION.startsAt);
}

function formatDaysLeft(now: number, endsAt: number): string {
  const days = Math.max(0, Math.ceil((endsAt - now) / 86_400_000));
  return days > 0 ? `剩余 ${days} 天` : "即将结束";
}

function deriveBuildCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const state = ctx.buildState;
  if (ctx.buildError && !state) {
    return {
      definition,
      status: "active",
      statusLabel: "暂时不可用",
      progressLabel: null,
      claimable: false,
    };
  }
  if (!state) {
    return {
      definition,
      status: "active",
      statusLabel: "读取中",
      progressLabel: null,
      claimable: false,
    };
  }
  const claimable = state.me?.rewards.some(
    (reward) => reward.eligible && !reward.claimed,
  );
  const percent =
    state.totalTarget > 0
      ? Math.min(100, Math.round((state.totalProgress / state.totalTarget) * 100))
      : 0;
  return {
    definition,
    status: state.project.status === "SETTLED" ? "ended" : "active",
    statusLabel:
      state.project.status === "SETTLED"
        ? "已结束"
        : formatDaysLeft(ctx.now, state.project.endsAt),
    progressLabel: `全服进度 ${percent}%`,
    claimable: Boolean(claimable),
  };
}

function deriveBannerCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const banner = BANNER_BY_ID.get("limited-ur");
  if (!banner?.endsAt) {
    return {
      definition,
      status: "ended",
      statusLabel: "已结束",
      progressLabel: null,
      claimable: false,
    };
  }
  const ended = bannerIsEnded(banner, ctx.now);
  return {
    definition,
    status: ended ? "ended" : "active",
    statusLabel: ended ? "已结束" : formatDaysLeft(ctx.now, Date.parse(banner.endsAt)),
    progressLabel: null,
    claimable: false,
  };
}

function derivePaidCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const active = ctx.save.paidExpedition?.active;
  const ended = isPaidEnded(ctx.now);
  const started = isPaidStarted(ctx.now);
  const claimable = paidClaimable(ctx.save, ctx.now);
  let status: EventStatus = "active";
  let statusLabel = "进行中";
  if (!started) {
    status = "active";
    statusLabel = "未开始";
  } else if (ended) {
    status = "ended";
    statusLabel = "已结束";
  } else {
    statusLabel = formatDaysLeft(ctx.now, Date.parse(PAID_EXPEDITION.endsAt));
  }
  if (active) {
    statusLabel =
      ctx.now >= active.endsAt
        ? "委托可领取"
        : `委托进行中 · ${formatDaysLeft(ctx.now, active.endsAt)}`;
  }
  const tokens = ctx.save.paidExpedition?.tokens ?? 0;
  return {
    definition,
    status,
    statusLabel,
    progressLabel: `星海徽记 ${tokens}/${PAID_EXPEDITION.exchangeCost}`,
    claimable,
  };
}

function deriveOnboardingCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const { done, rewarded, count, total } = ctx.onboarding;
  return {
    definition,
    status: rewarded ? "completed" : "active",
    statusLabel: rewarded ? "已完成" : done ? "可领取" : "进行中",
    progressLabel: `${count}/${total} 步`,
    claimable: done && !rewarded,
  };
}

function deriveMonsterCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const claimable = monsterClaimable(ctx.save);
  const completed = monsterCompleted(ctx.save);
  return {
    definition,
    status: completed ? "completed" : "active",
    statusLabel: claimable ? "可领取" : completed ? "已完成" : "长期",
    progressLabel: `已收集 ${ownedMonsterCount(ctx.save)}/${MONSTERS.length} 种魔兽`,
    claimable,
  };
}

function deriveAffectionCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  const claimable = affectionClaimable(ctx.save);
  return {
    definition,
    status: "active",
    statusLabel: claimable ? "可领取" : "长期",
    progressLabel: null,
    claimable,
  };
}

function deriveCard(
  ctx: EventViewContext,
  definition: EventDefinition,
): EventCard {
  switch (definition.id) {
    case "starbridge-build":
      return deriveBuildCard(ctx, definition);
    case "hoshiori-banner":
      return deriveBannerCard(ctx, definition);
    case "star-sea-commission":
      return derivePaidCard(ctx, definition);
    case "onboarding":
      return deriveOnboardingCard(ctx, definition);
    case "monster-milestones":
      return deriveMonsterCard(ctx, definition);
    case "affection-rewards":
      return deriveAffectionCard(ctx, definition);
    default:
      return {
        definition,
        status: "active",
        statusLabel: "进行中",
        progressLabel: null,
        claimable: false,
      };
  }
}

const STATUS_ORDER: Record<EventStatus, number> = {
  active: 0,
  completed: 1,
  ended: 2,
};

export function deriveEventCards(ctx: EventViewContext): EventCard[] {
  return EVENT_DEFINITIONS.map((definition) => deriveCard(ctx, definition)).sort(
    (a, b) => {
      if (a.claimable !== b.claimable) return a.claimable ? -1 : 1;
      return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    },
  );
}

export function hasClaimableEventReward(cards: EventCard[]): boolean {
  return cards.some((card) => card.claimable);
}

/** 往期活动：已结束且没有可领取奖励。 */
export function pastEventCards(cards: EventCard[]): EventCard[] {
  return cards.filter((card) => card.status === "ended" && !card.claimable);
}
