import { describe, expect, it } from "vitest";

import { applyAction } from "../src/actions";
import { createNewSave } from "../src/economy";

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
  });

  it("点击批次按冷却接受", () => {
    const save = createNewSave(now);
    const result = applyAction(save, { type: "click.batch", count: 5 }, ctx);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect((result.result as { accepted: number }).accepted).toBe(1);
    expect(result.state.stats.totalClicks).toBe(1);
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
