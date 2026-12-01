export const gameRatingKeys = [
  { key: "visual", label: "画面" },
  { key: "story", label: "剧情" },
  { key: "music", label: "音乐" },
  { key: "character", label: "角色" },
  { key: "voice", label: "配音" },
  { key: "system", label: "系统" },
  { key: "branch", label: "分支" },
  { key: "replay", label: "重玩" },
] as const;

export type GameRatingKey = (typeof gameRatingKeys)[number]["key"];
export type GameRatings = Record<GameRatingKey, number | null>;

export interface GameEntry {
  slug: string;
  title: string;
  originalTitle: string;
  platform: string;
  year: string;
  developer: string;
  cover: string;
  hero: string;
  screenshots: string[];
  review: string;
  ratings: GameRatings;
  externalUrl: string;
  sourceNote: string;
}

const emptyRatings: GameRatings = {
  visual: null,
  story: null,
  music: null,
  character: null,
  voice: null,
  system: null,
  branch: null,
  replay: null,
};

export function hasGameRatings(ratings: GameRatings): boolean {
  return gameRatingKeys.some(({ key }) => typeof ratings[key] === "number");
}

// 评分由站点所有者填写；未填写时前台显示「待评分」。
export const gameEntries: GameEntry[] = [
  {
    slug: "raging-loop",
    title: "人狼村之谜",
    originalTitle: "レイジングループ / Raging Loop",
    platform: "PC / Switch / PS4",
    year: "2017（Steam）",
    developer: "KEMCO",
    cover: "/hub/games/raging-loop/cover.webp",
    hero: "/hub/games/raging-loop/hero.webp",
    screenshots: [
      "/hub/games/raging-loop/screen-1.webp",
      "/hub/games/raging-loop/screen-2.webp",
    ],
    review:
      "封闭村庄、狼人杀规则和时间循环叠在一起。它最厉害的不是某个反转，而是让你在一次次重来里逐渐看懂人和规则；文本量不小，但推理密度撑得住。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/648100/Raging_Loop/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
  {
    slug: "shigatsu-youka",
    title: "死月妖花～四月八日～",
    originalTitle: "死月妖花～四月八日～",
    platform: "PC（免费同人）",
    year: "2018（原版）",
    developer: "New++",
    cover: "/hub/games/shigatsu-youka/cover.webp",
    hero: "/hub/games/shigatsu-youka/hero.webp",
    screenshots: [
      "/hub/games/shigatsu-youka/screen-1.webp",
      "/hub/games/shigatsu-youka/screen-2.webp",
    ],
    review:
      "免费同人长篇恐怖悬疑，靠多视角、多周目和惊人的文本量把一个小镇命案慢慢撑开。画面朴素，但结构和氛围的压迫感在同类里很少见，适合愿意慢慢读的人。",
    ratings: { ...emptyRatings },
    externalUrl: "https://www.freem.ne.jp/win/game/19917",
    sourceNote:
      "原版为免费同人游戏；配图来自重制版《祀月夭花～四月八日～》Steam 页面。",
  },
  {
    slug: "mojika",
    title: "丑小鸭与文字祸",
    originalTitle: "みにくいモジカの子 / Mojika",
    platform: "PC",
    year: "2018 / Steam 2025",
    developer: "Nitro+ / NITRO ORIGIN",
    cover: "/hub/games/mojika/cover.webp",
    hero: "/hub/games/mojika/hero.webp",
    screenshots: [
      "/hub/games/mojika/screen-1.webp",
      "/hub/games/mojika/screen-2.webp",
    ],
    review:
      "Nitro+ 的黑暗心理视觉小说。主角因相貌被欺凌，却能看见他人心里的恶意文字；演出和文字排版本身就是叙事的一部分。压抑、致郁，但不靠廉价猎奇。",
    ratings: { ...emptyRatings },
    externalUrl:
      "https://store.steampowered.com/app/2697560/Mojika__Truth_Rears_Its_Ugly_Head/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
  {
    slug: "summer-pockets",
    title: "夏日口袋",
    originalTitle: "Summer Pockets",
    platform: "PC / Switch",
    year: "2018 / Steam 2020",
    developer: "Key",
    cover: "/hub/games/summer-pockets/cover.webp",
    hero: "/hub/games/summer-pockets/hero.webp",
    screenshots: [
      "/hub/games/summer-pockets/screen-1.webp",
      "/hub/games/summer-pockets/screen-2.webp",
    ],
    review:
      "Key 的离岛暑假物语。明亮的海、蝉鸣、伙伴和恋爱，日常写得很轻，但后劲很重；音乐和夏日氛围是它最强的部分。适合想被夏天治愈一次的人。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/897220/Summer_Pockets/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
];

export function getGameEntry(slug: string): GameEntry | undefined {
  return gameEntries.find((entry) => entry.slug === slug);
}
