import { describe, expect, it } from "vitest";

import { applyAction } from "../src/actions";
import { CHARACTER_STORY_ARCS } from "../src/content";
import {
  characterStoryActState,
  characterStoryProgress,
  completeCharacterStoryAct,
  createNewSave,
} from "../src/economy";
import type { SaveState } from "../src/types";

const now = 1_800_000_000_000;
const ctx = { now, random: () => 0.99, rulesVersion: "3.1.0" };

function withHoshiori(save: SaveState, affection = 0): SaveState {
  return {
    ...save,
    characters: {
      ...save.characters,
      hoshiori: { owned: true, stars: 0, shards: 0, affection },
    },
  };
}

describe("星织角色专属剧情数据", () => {
  it("五幕、每幕五个 beat、两个选择且 id 唯一", () => {
    const arc = CHARACTER_STORY_ARCS.hoshiori;
    expect(arc).toBeTruthy();
    expect(arc.acts).toHaveLength(5);
    expect(arc.acts.map((act) => act.unlockAffection)).toEqual([
      0, 20, 40, 60, 80,
    ]);

    const ids = new Set<string>();
    for (const act of arc.acts) {
      expect(act.beats.length).toBeGreaterThanOrEqual(4);
      expect(act.beats.length).toBeLessThanOrEqual(5);
      expect(act.reward.gold).toBeGreaterThan(0);
      const choices = act.beats
        .map((beat) => beat.choice)
        .filter((choice): choice is NonNullable<typeof choice> => Boolean(choice));
      expect(choices).toHaveLength(2);
      expect(choices.filter((choice) => choice.kind === "core")).toHaveLength(1);
      for (const choice of choices) {
        expect(choice.options).toHaveLength(3);
        expect(choice.options.map((option) => option.id)).toHaveLength(3);
        for (const option of choice.options) {
          expect(option.response.length).toBeGreaterThan(0);
        }
      }
      for (const beat of act.beats) {
        expect(beat.lines.length).toBeGreaterThan(2);
        for (const line of beat.lines) {
          expect(line.text.trim()).not.toBe("");
          for (const id of [beat.id, line.speaker]) {
            expect(id.trim()).not.toBe("");
          }
        }
      }
      for (const id of [act.id, ...act.beats.map((beat) => beat.id)]) {
        expect(ids.has(id)).toBe(false);
        ids.add(id);
      }
    }
  });

  it("五幕首通奖励与旧活动剧情总量一致", () => {
    const arc = CHARACTER_STORY_ARCS.hoshiori;
    const gold = arc.acts.reduce((sum, act) => sum + act.reward.gold, 0);
    const starlight = arc.acts.reduce(
      (sum, act) => sum + (act.reward.starlight ?? 0),
      0,
    );
    expect(gold).toBe(100);
    expect(starlight).toBe(2);
  });
});

describe("星织角色剧情解锁与奖励", () => {
  it("未拥有角色时全部锁定", () => {
    const save = createNewSave(now);
    expect(characterStoryActState(save, "hoshiori", "hoshiori-act-1")).toBe(
      "locked",
    );
  });

  it("拥有角色解锁第一幕，好感不足时第二幕锁定", () => {
    const save = withHoshiori(createNewSave(now), 0);
    expect(characterStoryActState(save, "hoshiori", "hoshiori-act-1")).toBe(
      "available",
    );
    expect(characterStoryActState(save, "hoshiori", "hoshiori-act-2")).toBe(
      "locked",
    );
  });

  it("不能跳过前序幕直接阅读", () => {
    const save = withHoshiori(createNewSave(now), 80);
    expect(characterStoryActState(save, "hoshiori", "hoshiori-act-2")).toBe(
      "locked",
    );
    expect(characterStoryActState(save, "hoshiori", "hoshiori-act-5")).toBe(
      "locked",
    );
  });

  it("完成第一幕发奖并记录选择，重复完成不重复发奖", () => {
    const save = withHoshiori(createNewSave(now), 0);
    const first = completeCharacterStoryAct(save, "hoshiori", "hoshiori-act-1", {
      "hoshiori-act-1-choice-core": "come",
      "hoshiori-act-1-choice-light": "move-lamp",
      "not-a-choice": "whatever",
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.alreadyCompleted).toBe(false);
    expect(first.reward).toEqual({ gold: 20, starlight: 0 });
    expect(first.save.gold).toBe(save.gold + 20);
    expect(characterStoryProgress(first.save, "hoshiori")).toMatchObject({
      completedActs: ["hoshiori-act-1"],
      viewedActs: ["hoshiori-act-1"],
      claimedActs: ["hoshiori-act-1"],
      choices: {
        "hoshiori-act-1-choice-core": "come",
        "hoshiori-act-1-choice-light": "move-lamp",
      },
    });

    const second = completeCharacterStoryAct(
      first.save,
      "hoshiori",
      "hoshiori-act-1",
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.alreadyCompleted).toBe(true);
    expect(second.reward).toEqual({ gold: 0, starlight: 0 });
    expect(second.save.gold).toBe(first.save.gold);
  });

  it("完成第一幕后好感达到 20 才开放第二幕", () => {
    const save = withHoshiori(createNewSave(now), 0);
    const first = completeCharacterStoryAct(save, "hoshiori", "hoshiori-act-1");
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(
      characterStoryActState(first.save, "hoshiori", "hoshiori-act-2"),
    ).toBe("locked");
    const leveled: SaveState = {
      ...first.save,
      characters: {
        ...first.save.characters,
        hoshiori: { ...first.save.characters.hoshiori, affection: 20 },
      },
    };
    expect(
      characterStoryActState(leveled, "hoshiori", "hoshiori-act-2"),
    ).toBe("available");
  });

  it("按顺序完成五幕，总奖励为 100 金币 + 2 星缘契约", () => {
    let save = withHoshiori(createNewSave(now), 80);
    const beforeGold = save.gold;
    const beforeStarlight = save.starlightContracts ?? 0;
    for (const act of CHARACTER_STORY_ARCS.hoshiori.acts) {
      const result = completeCharacterStoryAct(save, "hoshiori", act.id);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      save = result.save;
    }
    expect(save.gold).toBe(beforeGold + 100);
    expect(save.starlightContracts).toBe(beforeStarlight + 2);
    for (const act of CHARACTER_STORY_ARCS.hoshiori.acts) {
      expect(
        characterStoryActState(save, "hoshiori", act.id),
      ).toBe("completed");
    }
  });

  it("非法选项不会写入存档", () => {
    const save = withHoshiori(createNewSave(now), 0);
    const result = completeCharacterStoryAct(save, "hoshiori", "hoshiori-act-1", {
      "hoshiori-act-1-choice-core": "not-an-option",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.save.characterStories?.hoshiori?.choices).toEqual({});
  });

  it("旧存档没有 characterStories 字段也能读取并写入", () => {
    const save = withHoshiori(createNewSave(now), 0);
    expect(save.characterStories).toBeUndefined();
    expect(characterStoryProgress(save, "hoshiori")).toEqual({
      completedActs: [],
      viewedActs: [],
      claimedActs: [],
    });
    const result = completeCharacterStoryAct(save, "hoshiori", "hoshiori-act-1");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.save.characterStories?.hoshiori?.completedActs).toEqual([
        "hoshiori-act-1",
      ]);
    }
  });
});

describe("星织剧情服务端动作", () => {
  it("拥有角色时完成动作并返回奖励", () => {
    const save = withHoshiori(createNewSave(now), 0);
    const result = applyAction(
      save,
      {
        type: "characterStory.completeAct",
        characterId: "hoshiori",
        actId: "hoshiori-act-1",
        choices: { "hoshiori-act-1-choice-core": "come" },
      },
      ctx,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.state.gold).toBe(save.gold + 20);
    expect(result.result).toMatchObject({
      characterId: "hoshiori",
      actId: "hoshiori-act-1",
      reward: { gold: 20, starlight: 0 },
      alreadyCompleted: false,
    });
  });

  it("未拥有角色或未解锁时拒绝", () => {
    const save = createNewSave(now);
    const noCharacter = applyAction(
      save,
      {
        type: "characterStory.completeAct",
        characterId: "hoshiori",
        actId: "hoshiori-act-1",
      },
      ctx,
    );
    expect(noCharacter.ok).toBe(false);

    const owned = withHoshiori(save, 80);
    const skipped = applyAction(
      owned,
      {
        type: "characterStory.completeAct",
        characterId: "hoshiori",
        actId: "hoshiori-act-2",
      },
      ctx,
    );
    expect(skipped.ok).toBe(false);
  });

  it("重复动作幂等，不重复发奖", () => {
    const save = withHoshiori(createNewSave(now), 0);
    const first = applyAction(
      save,
      {
        type: "characterStory.completeAct",
        characterId: "hoshiori",
        actId: "hoshiori-act-1",
      },
      ctx,
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = applyAction(
      first.state,
      {
        type: "characterStory.completeAct",
        characterId: "hoshiori",
        actId: "hoshiori-act-1",
      },
      ctx,
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.state.gold).toBe(first.state.gold);
    expect(second.result).toMatchObject({
      alreadyCompleted: true,
      reward: { gold: 0, starlight: 0 },
    });
  });
});
