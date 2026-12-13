import { describe, expect, it } from "vitest";
import { CHARACTERS, MONSTER_MILESTONES } from "../content";
import { createNewSave } from "../economy";
import {
  deriveEventCards,
  hasClaimableEventReward,
  pastEventCards,
  type EventCard,
} from "../events";
import type { BuildState } from "../build";
import type { SaveState } from "../types";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T00:00:00.000Z");

function buildState(overrides: Partial<BuildState> = {}): BuildState {
  return {
    project: {
      id: "starbridge",
      title: "星桥修复",
      subtitle: "全服共同目标",
      status: "ACTIVE",
      startedAt: NOW - 7 * DAY,
      endsAt: NOW + 30 * DAY,
      settledAt: null,
    },
    phases: [],
    totalProgress: 30,
    totalTarget: 120,
    participants: 1,
    recent: [],
    me: { points: 0, gold: 0, maxPoints: 20, rewards: [] },
    pointGold: 10_000,
    maxPointsPerContribution: 5,
    serverNow: NOW,
    ...overrides,
  };
}

function context(overrides: {
  save?: SaveState;
  buildState?: BuildState | null;
  buildError?: boolean;
  onboarding?: {
    done: boolean;
    rewarded: boolean;
    count: number;
    total: number;
  };
} = {}) {
  return {
    now: NOW,
    save: overrides.save ?? createNewSave(),
    buildState: overrides.buildState ?? null,
    buildError: overrides.buildError ?? false,
    onboarding:
      overrides.onboarding ?? { done: false, rewarded: false, count: 0, total: 5 },
  };
}

function card(cards: EventCard[], id: string): EventCard {
  const found = cards.find((entry) => entry.definition.id === id);
  if (!found) throw new Error(`missing card: ${id}`);
  return found;
}

describe("活动中心状态派生", () => {
  it("新档：新人手册进行中，星桥读取中，限时活动在窗口内", () => {
    const cards = deriveEventCards(context());
    expect(card(cards, "onboarding").statusLabel).toBe("进行中");
    expect(card(cards, "onboarding").progressLabel).toBe("0/5 步");
    expect(card(cards, "onboarding").claimable).toBe(false);
    expect(card(cards, "starbridge-build").statusLabel).toBe("读取中");
    expect(card(cards, "hoshiori-banner").statusLabel).toContain("剩余");
    expect(card(cards, "star-sea-commission").status).toBe("active");
  });

  it("新人手册完成未领可领取，领取后为已完成", () => {
    const done = context({
      onboarding: { done: true, rewarded: false, count: 5, total: 5 },
    });
    expect(card(deriveEventCards(done), "onboarding").claimable).toBe(true);
    expect(card(deriveEventCards(done), "onboarding").statusLabel).toBe("可领取");

    const rewarded = context({
      onboarding: { done: true, rewarded: true, count: 5, total: 5 },
    });
    const completed = card(deriveEventCards(rewarded), "onboarding");
    expect(completed.claimable).toBe(false);
    expect(completed.status).toBe("completed");
  });

  it("星桥有未领阶段奖励时可领取，结算后显示已结束", () => {
    const claimable = buildState({
      me: {
        points: 5,
        gold: 50_000,
        maxPoints: 20,
        rewards: [
          {
            id: "foundation",
            label: "地基纪念",
            description: "",
            eligible: true,
            claimed: false,
          },
        ],
      },
    });
    const withReward = deriveEventCards(context({ buildState: claimable }));
    expect(card(withReward, "starbridge-build").claimable).toBe(true);
    expect(card(withReward, "starbridge-build").progressLabel).toBe(
      "全服进度 25%",
    );

    const settled = buildState({
      project: {
        id: "starbridge",
        title: "星桥修复",
        subtitle: "",
        status: "SETTLED",
        startedAt: NOW - 40 * DAY,
        endsAt: NOW - DAY,
        settledAt: NOW - DAY,
      },
    });
    const ended = card(
      deriveEventCards(context({ buildState: settled })),
      "starbridge-build",
    );
    expect(ended.status).toBe("ended");
    expect(ended.statusLabel).toBe("已结束");
  });

  it("星桥读取失败显示暂时不可用，不误报可领取", () => {
    const cards = deriveEventCards(context({ buildError: true }));
    const build = card(cards, "starbridge-build");
    expect(build.statusLabel).toBe("暂时不可用");
    expect(build.claimable).toBe(false);
  });

  it("星海委托到期未领取可领取，活动结束后显示已结束", () => {
    const save = createNewSave();
    save.paidExpedition = {
      active: {
        startedAt: NOW - 3 * 3_600_000,
        endsAt: NOW - 3_600_000,
      },
      tokens: 3,
      collectibles: [],
      totalRuns: 1,
    };
    const ready = card(
      deriveEventCards(context({ save })),
      "star-sea-commission",
    );
    expect(ready.claimable).toBe(true);
    expect(ready.statusLabel).toBe("委托可领取");

    const endedCtx = context({ save: createNewSave() });
    endedCtx.now = Date.parse("2027-02-01T00:00:00.000Z");
    expect(card(deriveEventCards(endedCtx), "star-sea-commission").status).toBe(
      "ended",
    );
  });

  it("星海邂逅结束后显示已结束", () => {
    const endedCtx = context();
    endedCtx.now = Date.parse("2027-02-01T00:00:00.000Z");
    const banner = card(deriveEventCards(endedCtx), "hoshiori-banner");
    expect(banner.status).toBe("ended");
    expect(banner.statusLabel).toBe("已结束");
  });

  it("图鉴达到阶段奖励可领取，全部领取后为已完成", () => {
    const save = createNewSave();
    const monsters = CHARACTERS.filter(
      (character) => character.rarity === "R",
    ).slice(0, 5);
    for (const monster of monsters) {
      save.characters[monster.id] = { owned: true, stars: 0, shards: 0 };
    }
    const claimable = card(
      deriveEventCards(context({ save })),
      "monster-milestones",
    );
    expect(claimable.claimable).toBe(true);
    expect(claimable.statusLabel).toBe("可领取");

    save.claimedMonsterMilestones = MONSTER_MILESTONES.map(
      (milestone) => milestone.count,
    );
    const completed = card(
      deriveEventCards(context({ save })),
      "monster-milestones",
    );
    expect(completed.claimable).toBe(false);
    expect(completed.status).toBe("completed");
  });

  it("好感度达到门槛可领取", () => {
    const save = createNewSave();
    const character = CHARACTERS.find((entry) => entry.rarity === "SR");
    if (!character) throw new Error("missing SR character");
    save.characters[character.id] = {
      owned: true,
      stars: 0,
      shards: 0,
      affection: 20,
    };
    expect(
      card(deriveEventCards(context({ save })), "affection-rewards").claimable,
    ).toBe(true);
  });

  it("可领取卡片排在前，往期只收录已结束且无可领取的活动", () => {
    const save = createNewSave();
    save.onboardingRewarded = false;
    const ctx = context({
      save,
      onboarding: { done: true, rewarded: false, count: 5, total: 5 },
    });
    const cards = deriveEventCards(ctx);
    expect(cards[0].definition.id).toBe("onboarding");
    expect(hasClaimableEventReward(cards)).toBe(true);

    const endedCtx = context();
    endedCtx.now = Date.parse("2027-02-01T00:00:00.000Z");
    const past = pastEventCards(deriveEventCards(endedCtx));
    expect(past.every((entry) => entry.status === "ended")).toBe(true);
    expect(past.every((entry) => !entry.claimable)).toBe(true);
  });
});
