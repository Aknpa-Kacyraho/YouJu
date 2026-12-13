import { describe, expect, it } from "vitest";
import {
  BANNERS,
  CHARACTERS,
  DAILY_TASKS,
  EVENT_STORIES,
  GACHA,
  ITEMS,
  PERSONAL_WEEKLY_TIERS,
  WEEKLY_GOAL_TIERS,
} from "../content";
import {
  bestExpeditionTeam,
  claimAffectionReward,
  claimDailyTask,
  claimEventStoryReward,
  claimExpedition,
  claimMonsterMilestone,
  claimWeeklyGoalReward,
  completeEventStoryChapter,
  createNewSave,
  ensureDailyTasks,
  evolveMonster,
  exchangeExpedition,
  exchangeExpeditionShop,
  expeditionFit,
  expeditionRewardPreview,
  markDailyTask,
  monsterEvolutionStage,
  pull,
  startExpedition,
} from "../economy";
import type { SaveState } from "../types";

const DAY = 86_400_000;

describe("档案身份", () => {
  it("新存档创建独立 profileId", () => {
    const a = createNewSave();
    const b = createNewSave();
    expect(a.profileId).toBeTruthy();
    expect(b.profileId).toBeTruthy();
    expect(a.profileId).not.toBe(b.profileId);
  });
});

describe("全服周目标奖励", () => {
  const tier = WEEKLY_GOAL_TIERS[0];
  const week = "2026-12-07";

  it("未达成不能领取", () => {
    const save = createNewSave();
    expect(
      claimWeeklyGoalReward(save, tier, week, tier.threshold - 1),
    ).toBeNull();
  });

  it("达成后发放奖励且同一周只能领一次", () => {
    const save = createNewSave();
    const claimed = claimWeeklyGoalReward(save, tier, week, tier.threshold);
    expect(claimed).not.toBeNull();
    expect(claimed!.gold).toBe(save.gold + tier.gold);
    expect(claimed!.contracts).toBe(save.contracts + tier.contracts);
    expect(claimed!.starlightContracts).toBe(
      (save.starlightContracts ?? 0) + tier.starlight,
    );
    expect(claimed!.weeklyGoal).toEqual({ week, claimed: [tier.id] });
    expect(
      claimWeeklyGoalReward(claimed!, tier, week, tier.threshold),
    ).toBeNull();
  });

  it("个人目标与全服目标同一周可分别领取", () => {
    const save = createNewSave();
    const personal = PERSONAL_WEEKLY_TIERS[0];
    const first = claimWeeklyGoalReward(
      save,
      tier,
      week,
      tier.threshold,
    );
    expect(first).not.toBeNull();
    const second = claimWeeklyGoalReward(
      first!,
      personal,
      week,
      personal.threshold,
    );
    expect(second).not.toBeNull();
    expect(second!.weeklyGoal?.claimed).toEqual([tier.id, personal.id]);
  });

  it("跨周后可以重新领取", () => {
    const save = createNewSave();
    const first = claimWeeklyGoalReward(save, tier, week, tier.threshold);
    expect(first).not.toBeNull();
    const nextWeek = claimWeeklyGoalReward(
      first!,
      tier,
      "2026-12-14",
      tier.threshold,
    );
    expect(nextWeek).not.toBeNull();
    expect(nextWeek!.weeklyGoal).toEqual({
      week: "2026-12-14",
      claimed: [tier.id],
    });
  });
});

describe("魔兽图鉴奖励", () => {
  it("数量不足时不能领取", () => {
    const save = createNewSave();
    expect(
      claimMonsterMilestone(save, { count: 5, gold: 100, contracts: 1 }),
    ).toBeNull();
  });

  it("达到阶段后发放奖励并记录领取", () => {
    const monsters = CHARACTERS.filter(
      (character) => character.rarity === "R",
    ).slice(0, 5);
    const save = createNewSave();
    for (const monster of monsters) {
      save.characters[monster.id] = { owned: true, stars: 0, shards: 0 };
    }
    const claimed = claimMonsterMilestone(save, {
      count: 5,
      gold: 100,
      contracts: 1,
    });
    expect(claimed).not.toBeNull();
    expect(claimed!.gold).toBe(save.gold + 100);
    expect(claimed!.contracts).toBe(save.contracts + 1);
    expect(claimed!.claimedMonsterMilestones).toContain(5);
    expect(claimed!.stats.totalEarned).toBe(save.stats.totalEarned + 100);
  });

  it("同一阶段不能重复领取", () => {
    const monsters = CHARACTERS.filter(
      (character) => character.rarity === "R",
    ).slice(0, 5);
    const save = createNewSave();
    for (const monster of monsters) {
      save.characters[monster.id] = { owned: true, stars: 0, shards: 0 };
    }
    const milestone = { count: 5, gold: 100, contracts: 1 };
    const claimed = claimMonsterMilestone(save, milestone);
    expect(claimed).not.toBeNull();
    expect(claimMonsterMilestone(claimed!, milestone)).toBeNull();
  });
});

describe("每日委托", () => {
  it("首次进入生成 3 个任务", () => {
    const save = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    expect(save.dailyTasks?.tasks).toHaveLength(3);
    expect(save.dailyTasks?.tasks[0].id).toBe("click");
    for (const task of save.dailyTasks?.tasks ?? []) {
      expect(task.progress).toBe(0);
      expect(task.claimed).toBe(false);
      expect(DAILY_TASKS.some((def) => def.id === task.id)).toBe(true);
    }
  });

  it("同一天不会重置进度", () => {
    const base = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    const progressed = markDailyTask(base, "click", DAY * 100 + 1000);
    const again = ensureDailyTasks(progressed, DAY * 100 + 2000);
    expect(again.dailyTasks?.tasks[0].progress).toBe(1);
  });

  it("跨天重置任务", () => {
    const base = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    const progressed = markDailyTask(base, "click", DAY * 100);
    const next = ensureDailyTasks(progressed, DAY * 101);
    expect(next.dailyTasks?.date).not.toBe(progressed.dailyTasks?.date);
    expect(next.dailyTasks?.tasks[0].progress).toBe(0);
  });

  it("进度不会超过目标，已领取后不再累计", () => {
    let save = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    save = markDailyTask(save, "click", DAY * 100);
    save = markDailyTask(save, "click", DAY * 100);
    expect(save.dailyTasks?.tasks[0].progress).toBe(1);
    const claimed = claimDailyTask(save, "click", DAY * 100);
    expect(claimed).not.toBeNull();
    const after = markDailyTask(claimed!, "click", DAY * 100);
    expect(after.dailyTasks?.tasks[0].progress).toBe(1);
  });

  it("未完成不能领取", () => {
    const save = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    expect(claimDailyTask(save, "click", DAY * 100)).toBeNull();
  });

  it("领取奖励发放金币和契约，且只能领一次", () => {
    const base = ensureDailyTasks(createNewSave(DAY * 100), DAY * 100);
    const ready = markDailyTask(base, "click", DAY * 100);
    const claimed = claimDailyTask(ready, "click", DAY * 100);
    expect(claimed).not.toBeNull();
    const def = DAILY_TASKS.find((entry) => entry.id === "click")!;
    expect(claimed!.gold).toBe(base.gold + def.rewardGold);
    expect(claimed!.contracts).toBe(base.contracts + def.rewardContracts);
    expect(claimed!.stats.totalEarned).toBe(base.stats.totalEarned + def.rewardGold);
    expect(claimDailyTask(claimed!, "click", DAY * 100)).toBeNull();
  });
});

describe("招募保底", () => {
  function runPulls(seedOffset: number, count: number) {
    let save = createNewSave();
    let maxSSRGap = 0;
    let lastSSR = 0;
    for (let i = 1; i <= count; i += 1) {
      save = { ...save, contracts: 10_000 };
      const outcome = pull(save, 1);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) break;
      save = outcome.save;
      const character = outcome.results.find(
        (result) => result.kind === "character",
      );
      if (character && character.kind === "character") {
        if (character.rarity === "SSR" || character.rarity === "UR") {
          maxSSRGap = Math.max(maxSSRGap, i - lastSSR);
          lastSSR = i;
        }
      }
    }
    expect(maxSSRGap).toBeLessThanOrEqual(60);
    expect(save.gacha.ssrPity).toBeLessThanOrEqual(60);
    return seedOffset;
  }

  it("60 抽内必出 SSR", () => {
    runPulls(0, 800);
  });

  it("常驻池不出 UR", () => {
    let save = createNewSave();
    for (let i = 0; i < 1500; i += 1) {
      save = { ...save, contracts: 10_000 };
      const outcome = pull(save, 1);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) break;
      save = outcome.save;
      const result = outcome.results[0];
      if (result.kind === "character") {
        expect(result.rarity).not.toBe("UR");
      }
    }
  });
});

describe("限定池", () => {
  function starlightSave(starlight = 90) {
    return {
      ...createNewSave(),
      contracts: 0,
      starlightContracts: starlight,
    };
  }

  it("消耗星缘契约而不是招募契约", () => {
    const outcome = pull(starlightSave(100), 10, "starlight");
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.save.starlightContracts).toBe(0);
    expect(outcome.save.contracts).toBe(0);
  });

  it("星缘契约不足时拒绝", () => {
    const outcome = pull(starlightSave(5), 1, "starlight");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toBe("星缘契约不足");
  });

  it("60 抽小保底必出 UP SSR", () => {
    let save: SaveState = starlightSave(90 * 10);
    save = {
      ...save,
      banners: {
        starlight: {
          pulls: 0,
          ssrPity: 59,
          srPity: 0,
          urPity: 0,
        },
      },
    };
    let found = false;
    for (let i = 0; i < 6; i += 1) {
      const outcome = pull(save, 1, "starlight");
      if (!outcome.ok) break;
      save = outcome.save;
      const result = outcome.results[0];
      if (result.kind === "character" && result.rarity === "SSR") {
        expect(result.characterId).toBe("evelyn");
        found = true;
        break;
      }
      // 小保底触发前若提前出了 SSR，也必须是 UP 之外暂停判断
      if (result.kind === "character" && result.rarity === "UR") break;
    }
    expect(found).toBe(true);
  });

  it("伊芙琳限定池不出 UR", () => {
    let save: SaveState = starlightSave(90 * 10);
    save = {
      ...save,
      banners: {
        starlight: {
          pulls: 0,
          ssrPity: 0,
          srPity: 0,
          urPity: 119,
        },
      },
    };
    for (let i = 0; i < 10; i += 1) {
      const outcome = pull(save, 1, "starlight", Date.parse("2026-12-20"));
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) break;
      save = outcome.save;
      const result = outcome.results[0];
      if (result.kind === "character") {
        expect(result.rarity).not.toBe("UR");
      }
    }
  });

  it("长期 SSR 中 UP 占比高于 50%", () => {
    let save: SaveState = starlightSave(90 * 4000);
    let ssrCount = 0;
    let upCount = 0;
    for (let i = 0; i < 20_000; i += 1) {
      const outcome = pull(save, 1, "starlight");
      if (!outcome.ok) break;
      save = outcome.save;
      const result = outcome.results[0];
      if (result.kind === "character" && result.rarity === "SSR") {
        ssrCount += 1;
        if (result.characterId === "evelyn") upCount += 1;
      }
    }
    expect(ssrCount).toBeGreaterThan(300);
    const ratio = upCount / ssrCount;
    // 60 抽保底必 UP + 非保底 50% UP
    expect(ratio).toBeGreaterThan(0.55);
    expect(ratio).toBeLessThan(0.8);
  });

  it("新手首次十连必出 SSR", () => {
    for (let index = 0; index < 20; index += 1) {
      const save = createNewSave();
      save.contracts = 100;
      const outcome = pull(save, 10);
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(
        outcome.results.some(
          (result) =>
            result.kind === "character" &&
            (result.rarity === "SSR" || result.rarity === "UR"),
        ),
      ).toBe(true);
      expect(outcome.save.firstTenDone).toBe(true);
    }
  });

  it("常驻/限定 SR 池包含可可", () => {
    const srPools = BANNERS.flatMap((banner) => banner.srPool);
    expect(srPools).toContain("coco");
  });

  it("十连限定池至少一名 SR", () => {
    for (let i = 0; i < 50; i += 1) {
      const outcome = pull(starlightSave(100), 10, "starlight");
      expect(outcome.ok).toBe(true);
      if (!outcome.ok) return;
      expect(
        outcome.results.some(
          (result) =>
            result.kind === "character" &&
            (result.rarity === "SR" ||
              result.rarity === "SSR" ||
              result.rarity === "UR"),
        ),
      ).toBe(true);
    }
  });
});

describe("星织限定 UR 池", () => {
  const activeNow = Date.parse("2026-12-25T00:00:00Z");

  function limitedSave(starlight = 90): SaveState {
    return {
      ...createNewSave(),
      contracts: 0,
      starlightContracts: starlight,
    };
  }

  it("消耗星缘契约而不是招募契约", () => {
    const outcome = pull(limitedSave(100), 10, "limited-ur", activeNow);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.save.starlightContracts).toBe(0);
    expect(outcome.save.contracts).toBe(0);
  });

  it("UR 大保底必定命中星织", () => {
    const save: SaveState = {
      ...limitedSave(90 * 10),
      banners: {
        "limited-ur": { pulls: 0, ssrPity: 0, srPity: 0, urPity: 119 },
      },
    };
    const outcome = pull(save, 1, "limited-ur", activeNow);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    const result = outcome.results[0];
    expect(result.kind).toBe("character");
    if (result.kind !== "character") return;
    expect(result.rarity).toBe("UR");
    expect(result.characterId).toBe("hoshiori");
  });

  it("限定 UR 保底与常驻池独立", () => {
    const base = createNewSave();
    const save: SaveState = {
      ...limitedSave(90 * 10),
      gacha: { ...base.gacha, urPity: 119, ssrPity: 59 },
    };
    const outcome = pull(save, 1, "limited-ur", activeNow);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.save.gacha.urPity).toBe(119);
    expect(outcome.save.gacha.ssrPity).toBe(59);
  });

  it("活动结束后拒绝抽卡", () => {
    const after = Date.parse("2027-02-01T00:00:00Z");
    const outcome = pull(limitedSave(90), 1, "limited-ur", after);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.error).toBe("本期活动已结束");
  });

  it("旧存档没有 banners 字段也能抽", () => {
    const old = limitedSave(90);
    delete (old as { banners?: unknown }).banners;
    const outcome = pull(old, 1, "limited-ur", activeNow);
    expect(outcome.ok).toBe(true);
  });
});

describe("星织限定剧情", () => {
  it("章节按顺序解锁", () => {
    const story = EVENT_STORIES["hoshiori-banner"];
    expect(story).toBeTruthy();
    let save = createNewSave();
    const second = story.chapters[1].id;
    save = completeEventStoryChapter(save, story.id, second);
    expect(save.eventStoriesViewed ?? []).not.toContain(second);
    save = completeEventStoryChapter(save, story.id, story.chapters[0].id);
    expect(save.eventStoriesViewed).toContain(story.chapters[0].id);
    save = completeEventStoryChapter(save, story.id, second);
    expect(save.eventStoriesViewed).toContain(second);
  });

  it("五段读完只发一次奖励", () => {
    const story = EVENT_STORIES["hoshiori-banner"];
    let save = createNewSave();
    for (const chapter of story.chapters) {
      save = completeEventStoryChapter(save, story.id, chapter.id);
    }
    const beforeGold = save.gold;
    save = claimEventStoryReward(save, story.id);
    expect(save.gold).toBe(beforeGold + story.reward.gold);
    const afterGold = save.gold;
    save = claimEventStoryReward(save, story.id);
    expect(save.gold).toBe(afterGold);
    expect(save.eventStoryRewardsClaimed).toContain(story.id);
  });

  it("未读完不能领奖", () => {
    const story = EVENT_STORIES["hoshiori-banner"];
    const save = completeEventStoryChapter(
      createNewSave(),
      story.id,
      story.chapters[0].id,
    );
    const beforeGold = save.gold;
    const next = claimEventStoryReward(save, story.id);
    expect(next.gold).toBe(beforeGold);
    expect(next.eventStoryRewardsClaimed ?? []).not.toContain(story.id);
  });

  it("旧存档没有活动剧情字段也能读", () => {
    const story = EVENT_STORIES["hoshiori-banner"];
    const save = createNewSave();
    delete (save as { eventStoriesViewed?: unknown }).eventStoriesViewed;
    const next = completeEventStoryChapter(
      save,
      story.id,
      story.chapters[0].id,
    );
    expect(next.eventStoriesViewed).toContain(story.chapters[0].id);
  });
});

describe("公会远征", () => {
  function expeditionSave() {
    const save = createNewSave();
    for (const id of [
      "lysia",
      "evelyn",
      "aru",
      "mushy",
      "viney",
      "snowball",
    ]) {
      save.characters[id] = { owned: true, stars: 0, shards: 0 };
    }
    save.items = { hall: 2 };
    return save;
  }

  it("适配度：两只森林魔兽触发同家族与双匹配", () => {
    const save = expeditionSave();
    const fit = expeditionFit(save, "forest", "lysia", ["aru", "mushy"]);
    expect(fit).not.toBeNull();
    expect(fit!.familyMatches).toBe(2);
    expect(fit!.sameFamily).toBe(true);
    expect(fit!.score).toBe(72);
    expect(fit!.grade).toBe("A");
  });

  it("自动编队为森林选出适配度最高的队伍", () => {
    const save = expeditionSave();
    const best = bestExpeditionTeam(save, "forest");
    expect(best).not.toBeNull();
    expect(best!.characterId).toBe("evelyn");
    expect([...best!.monsterIds].sort()).toEqual(["aru", "mushy"]);
    expect(best!.fit.grade).toBe("S");
  });

  it("没有足够角色时自动编队返回空", () => {
    expect(bestExpeditionTeam(createNewSave(), "forest")).toBeNull();
  });

  it("岗位匹配与角色远征技能生效", () => {
    const save = expeditionSave();
    const fit = expeditionFit(save, "forest", "evelyn", ["aru", "mushy"]);
    // 30 + 15 岗位 + 24 家族 + 8 同家族 + 10 双匹配 + 15 伊芙琳 = 100
    expect(fit!.score).toBe(100);
    expect(fit!.grade).toBe("S");
    expect(fit!.multiplier).toBe(1.35);
  });

  it("出发后不能重复出发", () => {
    const save = expeditionSave();
    const started = startExpedition(save, "forest", "lysia", [
      "aru",
      "mushy",
    ]);
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const again = startExpedition(started.save, "forest", "lysia", [
      "aru",
      "mushy",
    ]);
    expect(again.ok).toBe(false);
  });

  it("到期领取奖励并清空远征，不能重复领取", () => {
    const save = expeditionSave();
    const started = startExpedition(
      save,
      "forest",
      "lysia",
      ["aru", "mushy"],
      1000,
    );
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const beforeMedals = started.save.expedition!.medals;
    const claimed = claimExpedition(
      started.save,
      1000 + 4 * 3600 * 1000 + 1,
    );
    expect(claimed).not.toBeNull();
    expect(claimed!.save.expedition?.active).toBeNull();
    expect(claimed!.save.expedition?.medals).toBe(
      beforeMedals + claimed!.reward.medals,
    );
    expect(claimed!.reward.grade).toBe("A");
    expect(claimed!.reward.materialAmount).toBe(3);
    expect(claimed!.reward.gold).toBeGreaterThan(0);
    expect(
      claimExpedition(claimed!.save, 1000 + 4 * 3600 * 1000 + 2),
    ).toBeNull();
  });

  it("未到期不能领取", () => {
    const save = expeditionSave();
    const started = startExpedition(
      save,
      "forest",
      "lysia",
      ["aru", "mushy"],
      1000,
    );
    if (!started.ok) throw new Error("start failed");
    expect(claimExpedition(started.save, 1000 + 1000)).toBeNull();
  });

  it("收益预览与实际领取一致，且不修改存档", () => {
    const save = expeditionSave();
    const preview = expeditionRewardPreview(
      save,
      "forest",
      "lysia",
      ["aru", "mushy"],
      1000,
    );
    expect(preview).not.toBeNull();
    const started = startExpedition(
      save,
      "forest",
      "lysia",
      ["aru", "mushy"],
      1000,
    );
    if (!started.ok) throw new Error("start failed");
    const claimed = claimExpedition(
      started.save,
      1000 + 4 * 3600 * 1000 + 1,
    );
    expect(claimed).not.toBeNull();
    expect(claimed!.reward).toEqual(preview);
    expect(save.expedition?.medals).toBe(0);
    expect(save.gold).toBe(createNewSave().gold);
  });

  it("非法队伍没有收益预览", () => {
    const save = expeditionSave();
    expect(
      expeditionRewardPreview(save, "forest", "lysia", ["aru", "aru"], 1000),
    ).toBeNull();
    expect(
      expeditionRewardPreview(save, "forest", "lysia", ["aru", "fina"], 1000),
    ).toBeNull();
  });

  it("勋章兑换招募契约", () => {
    const save = expeditionSave();
    const withMedals = {
      ...save,
      expedition: { ...save.expedition!, medals: 50 },
    };
    const result = exchangeExpedition(withMedals, "contract", 1000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.save.contracts).toBe(withMedals.contracts + 10);
    expect(result.save.expedition?.medals).toBe(0);
    expect(result.save.expedition?.exchangeContractThisWeek).toBe(1);
  });
});

describe("魔兽进化与好感奖励", () => {
  function evolutionSave() {
    const save = createNewSave();
    save.characters.aru = {
      owned: true,
      stars: 0,
      shards: 30,
      affection: 20,
    };
    save.expedition = {
      ...save.expedition!,
      materials: { "starlight-wood": 5 },
    };
    return save;
  }

  it("消耗信物与远征材料进化一阶", () => {
    const save = evolutionSave();
    const next = evolveMonster(save, "aru");
    expect(next).not.toBeNull();
    expect(next!.monsterEvolution?.aru).toBe(1);
    expect(next!.characters.aru.shards).toBe(20);
    expect(next!.expedition?.materials["starlight-wood"]).toBe(0);
    expect(monsterEvolutionStage(next!, "aru")).toBe(1);
  });

  it("材料不足时不能进化", () => {
    const save = evolutionSave();
    save.expedition = {
      ...save.expedition!,
      materials: {},
    };
    expect(evolveMonster(save, "aru")).toBeNull();
  });

  it("三阶后不能再进化", () => {
    const save = evolutionSave();
    save.monsterEvolution = { aru: 3 };
    save.characters.aru.shards = 100;
    expect(evolveMonster(save, "aru")).toBeNull();
  });

  it("好感度达到 20 可领取奖励，不能重复领取", () => {
    const save = evolutionSave();
    const claimed = claimAffectionReward(save, "aru");
    expect(claimed).not.toBeNull();
    expect(claimed!.gold).toBe(save.gold + 100);
    expect(claimed!.contracts).toBe(save.contracts + 1);
    expect(claimed!.affectionRewards?.aru).toContain(20);
    expect(claimAffectionReward(claimed!, "aru")).toBeNull();
  });
});

describe("远征材料兑换", () => {
  it("10 星辉木料换 5000 金币", () => {
    const save = createNewSave();
    save.expedition = {
      ...save.expedition!,
      materials: { "starlight-wood": 10 },
    };
    const result = exchangeExpeditionShop(save, "gold", 1000);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.save.gold).toBe(save.gold + 5000);
    expect(result.save.expedition?.materials["starlight-wood"]).toBe(0);
    expect(result.save.expedition?.shopGoldToday).toBe(1);
  });

  it("材料不足时不能兑换", () => {
    const save = createNewSave();
    expect(exchangeExpeditionShop(save, "contract", 1000).ok).toBe(false);
  });

  it("超过每日兑换次数上限", () => {
    const save = createNewSave();
    save.expedition = {
      ...save.expedition!,
      materials: { "starlight-wood": 30 },
      shopGoldToday: 2,
    };
    expect(exchangeExpeditionShop(save, "gold").ok).toBe(false);
  });
});

describe("物价曲线", () => {
  it("14 件物品价格单调递增", () => {
    const prices = ITEMS.map((item) => item.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(ITEMS).toHaveLength(14);
  });

  it("十连成本等于单抽 ×10", () => {
    expect(GACHA.tenCost).toBe(GACHA.singleCost * 10);
  });
});
