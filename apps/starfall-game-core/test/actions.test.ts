import { describe, expect, it } from "vitest";

import { applyAction } from "../src/actions";
import {
  CLICK_COOLDOWN_MS,
  createNewSave,
  weekKey,
} from "../src/economy";

const now = 1_800_000_000_000;
const ctx = {
  now,
  random: () => 0.99,
  rulesVersion: "3.0.0",
};

describe("服务器动作", () => {
  it("购买设施扣金币并写入物品", () => {
    const save = createNewSave(now);
    const result = applyAction(save, { type: "item.buy", itemId: "hall" }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.items.hall).toBe(0);
    expect(result.state.gold).toBe(save.gold - 100);
  });

  it("十连扣 100 契约并返回 10 个结果", () => {
    const save = createNewSave(now);
    const result = applyAction(
      save,
      { type: "gacha.pull", bannerId: "standard", count: 10 },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.contracts).toBe(0);
    expect((result.result as { results: unknown[] }).results).toHaveLength(10);
    expect(result.state.firstTenDone).toBe(true);
    expect(result.state.lastSettledAt).toBe(now);
  });

  it("点击批次按冷却接受", () => {
    const save = createNewSave(now);
    const result = applyAction(save, { type: "click.batch", count: 5 }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.result as { accepted: number }).accepted).toBe(1);
    expect(result.state.stats.totalClicks).toBe(1);
  });

  it("历史冷却不能一次性连续点完", () => {
    const save = {
      ...createNewSave(now),
      lastClickAt: now - CLICK_COOLDOWN_MS * 10,
    };
    const first = applyAction(save, { type: "click.batch", count: 1 }, ctx);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.lastClickAt).toBe(now);
    const second = applyAction(
      first.state,
      { type: "click.batch", count: 1 },
      ctx,
    );
    expect(second.ok).toBe(false);
  });

  it("改名需要 2-16 字", () => {
    const save = createNewSave(now);
    const ok = applyAction(save, { type: "profile.rename", name: "新名字" }, ctx);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.state.playerName).toBe("新名字");
    const bad = applyAction(save, { type: "profile.rename", name: "a" }, ctx);
    expect(bad.ok).toBe(false);
  });

  it("记录角色剧情已读且保持幂等", () => {
    const save = createNewSave(now);
    save.characters.lysia = { ...save.characters.lysia, affection: 100 };
    const first = applyAction(
      save,
      { type: "character_story.view", characterId: "lysia" },
      ctx,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.state.viewedStories).toContain("lysia");
    const second = applyAction(
      first.state,
      { type: "character_story.view", characterId: "lysia" },
      ctx,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(
      (second.state.viewedStories ?? []).filter((id) => id === "lysia"),
    ).toHaveLength(1);
  });

  it("未拥有角色不能记录剧情", () => {
    const save = createNewSave(now);
    const result = applyAction(
      save,
      { type: "character_story.view", characterId: "fina" },
      ctx,
    );
    expect(result.ok).toBe(false);
  });

  it("未知动作返回 UNKNOWN_ACTION", () => {
    const save = createNewSave(now);
    const result = applyAction(
      save,
      { type: "not.real" } as never,
      ctx,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("UNKNOWN_ACTION");
  });
});

describe("全服周目标领取资格", () => {
  const week = weekKey(now);
  const withPersonal = (score: number) => ({
    ...createNewSave(now),
    exploreWeek: { week, score },
  });

  it("个人本周 0 分不能领取全服阶段奖励", () => {
    const result = applyAction(
      withPersonal(0),
      { type: "weekly.claim", tierId: "spark", kind: "weekly" },
      { ...ctx, weeklyProgress: 300 },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("ACTION_REJECTED");
  });

  it("个人本周至少 1 分且全服达标后可领取全服奖励", () => {
    const save = withPersonal(1);
    const result = applyAction(
      save,
      { type: "weekly.claim", tierId: "spark", kind: "weekly" },
      { ...ctx, weeklyProgress: 300 },
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.weeklyGoal).toEqual({ week, claimed: ["spark"] });
    expect(result.state.gold).toBe(save.gold + 200);
    const again = applyAction(
      result.state,
      { type: "weekly.claim", tierId: "spark", kind: "weekly" },
      { ...ctx, weeklyProgress: 300 },
    );
    expect(again.ok).toBe(false);
  });

  it("服务器按 tierId 判断全服/个人，忽略客户端 kind", () => {
    const result = applyAction(
      withPersonal(1),
      { type: "weekly.claim", tierId: "spark", kind: "personal" },
      { ...ctx, weeklyProgress: 300 },
    );
    expect(result.ok).toBe(true);
  });

  it("服务端传入的排行榜个人分优先于存档旧值", () => {
    const result = applyAction(
      withPersonal(0),
      { type: "weekly.claim", tierId: "spark", kind: "weekly" },
      { ...ctx, weeklyProgress: 300, personalWeekScore: 1 },
    );
    expect(result.ok).toBe(true);
  });

  it("个人阶段按个人积分判断", () => {
    const below = applyAction(
      withPersonal(299),
      { type: "weekly.claim", tierId: "personal-300", kind: "weekly" },
      { ...ctx, weeklyProgress: 1200 },
    );
    expect(below.ok).toBe(false);
    const reached = applyAction(
      withPersonal(300),
      { type: "weekly.claim", tierId: "personal-300", kind: "weekly" },
      { ...ctx, weeklyProgress: 1200 },
    );
    expect(reached.ok).toBe(true);
  });
});
