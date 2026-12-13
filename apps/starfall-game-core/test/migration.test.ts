import { describe, expect, it } from "vitest";

import { createNewSave } from "../src/economy";
import { migrateSave } from "../src/migrate";
import { RULES_VERSION } from "../src/version";

const now = 1_800_000_000_000;

describe("存档迁移 v2 → v3", () => {
  it("重命名结算时间并写入规则版本", () => {
    const v3 = createNewSave(now);
    const { lastSettledAt, rulesVersion, ...rest } = v3;
    const v2 = {
      ...rest,
      version: 2,
      lastTickAt: lastSettledAt,
    };
    const migrated = migrateSave(v2, now + 1000);
    expect(migrated.version).toBe(3);
    expect(migrated.lastSettledAt).toBe(lastSettledAt);
    expect(migrated.rulesVersion).toBe(RULES_VERSION);
    expect("lastTickAt" in migrated).toBe(false);
  });

  it("v3 补全默认远征字段并保持原内容", () => {
    const save = createNewSave(now);
    const migrated = migrateSave(save, now);
    expect(migrated).toMatchObject(save);
    expect(migrated.paidExpedition).toBeTruthy();
  });

  it("旧 starlight 限定池保底并入常驻", () => {
    const save = createNewSave(now);
    const legacy = {
      ...save,
      banners: {
        starlight: { pulls: 20, ssrPity: 59, srPity: 2, urPity: 0 },
      },
    };
    const migrated = migrateSave(legacy, now);
    expect(migrated.gacha.ssrPity).toBe(59);
    expect(migrated.gacha.srPity).toBe(2);
    expect(migrated.banners?.starlight).toBeUndefined();
  });

  it("拒绝未知版本", () => {
    expect(() => migrateSave({ ...createNewSave(now), version: 4 }, now)).toThrow(
      "存档版本不兼容",
    );
  });
});
