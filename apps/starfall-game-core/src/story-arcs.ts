import { hoshioriAct1 } from "./story/hoshiori-act1";
import { hoshioriAct2 } from "./story/hoshiori-act2";
import { hoshioriAct3 } from "./story/hoshiori-act3";
import { hoshioriAct4 } from "./story/hoshiori-act4";
import { hoshioriAct5 } from "./story/hoshiori-act5";
import type { CharacterStoryArc } from "./story/model";

export * from "./story/model";

/**
 * 角色专属剧情注册表。
 * 每个 UR 角色一条连续故事线，不套用同一个模板；星织只作为第一条完整实现。
 */
export const CHARACTER_STORY_ARCS: Record<string, CharacterStoryArc> = {
  hoshiori: {
    id: "hoshiori-star-sea",
    characterId: "hoshiori",
    title: "星海的彼端",
    subtitle: "星织 · 角色专属剧情",
    acts: [
      hoshioriAct1,
      hoshioriAct2,
      hoshioriAct3,
      hoshioriAct4,
      hoshioriAct5,
    ],
  },
};

export const CHARACTER_STORY_ARC_BY_CHARACTER = new Map(
  Object.values(CHARACTER_STORY_ARCS).map((arc) => [arc.characterId, arc]),
);
