import type { ArtilleryAmmoType } from "./types";

export interface ArtilleryAmmoProfile {
  blast: number;
  /** 直接命中坦克的固定伤害。 */
  directDamage: number;
  /** 未直接命中时的最大溅射伤害。 */
  maxSplash: number;
  craterRadius: number;
  craterDepth: number;
  /** 钻地弹无视工事，直接伤 HP。 */
  pierceFortify: boolean;
}

export const ARTILLERY_AMMO_PROFILES: Record<
  ArtilleryAmmoType,
  ArtilleryAmmoProfile
> = {
  standard: {
    blast: 9,
    directDamage: 45,
    maxSplash: 12,
    craterRadius: 4,
    craterDepth: 5,
    pierceFortify: false,
  },
  heavy: {
    blast: 13,
    directDamage: 60,
    maxSplash: 16,
    craterRadius: 6,
    craterDepth: 8,
    pierceFortify: false,
  },
  digger: {
    blast: 6,
    directDamage: 28,
    maxSplash: 8,
    craterRadius: 9,
    craterDepth: 12,
    pierceFortify: true,
  },
};

export const ARTILLERY_AMMO_LABEL: Record<ArtilleryAmmoType, string> = {
  standard: "标准弹",
  heavy: "重弹",
  digger: "钻地弹",
};
