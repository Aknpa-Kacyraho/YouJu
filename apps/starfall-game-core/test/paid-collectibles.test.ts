import { describe, expect, it } from "vitest";

import {
  PAID_COLLECTIBLES,
  PAID_EXPEDITION,
  isPaidExpeditionOpen,
  paidCollectiblesForVersion,
  paidExpeditionVersionAt,
} from "../src/content";
import { createNewSave, ensurePaidExpedition } from "../src/economy";

describe("星海委托版本与收藏品", () => {
  it("收藏品有图片和版本标签", () => {
    expect(PAID_COLLECTIBLES.length).toBeGreaterThan(0);
    for (const collectible of PAID_COLLECTIBLES) {
      expect(collectible.art).toMatch(/^\/art\/items\/.+\.webp$/);
      expect(collectible.version).toBe(PAID_EXPEDITION.version);
    }
  });

  it("结束时间边界", () => {
    const end = Date.parse(PAID_EXPEDITION.endsAt);
    expect(isPaidExpeditionOpen(end - 1)).toBe(true);
    expect(isPaidExpeditionOpen(end)).toBe(false);
  });

  it("进行中的委托按开始时间归属版本", () => {
    const start = Date.parse(PAID_EXPEDITION.startsAt);
    expect(paidExpeditionVersionAt(start).version).toBe("S1");
    expect(paidExpeditionVersionAt(start + 60_000).version).toBe("S1");
  });

  it("兑换/彩蛋池按版本隔离", () => {
    expect(paidCollectiblesForVersion("S1")).toHaveLength(2);
    expect(paidCollectiblesForVersion("S2")).toHaveLength(0);
  });

  it("旧存档未知收藏品不会被清空", () => {
    const save = createNewSave(1_800_000_000_000);
    save.paidExpedition = {
      active: null,
      tokens: 2,
      collectibles: ["legacy-item"],
      totalRuns: 1,
    };
    const next = ensurePaidExpedition(save);
    expect(next.paidExpedition?.collectibles).toContain("legacy-item");
    expect(next.paidExpedition?.tokens).toBe(2);
  });
});
