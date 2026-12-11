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
    slug: "doki-doki-literature-club",
    title: "心跳文学部！",
    originalTitle: "Doki Doki Literature Club!",
    platform: "PC / Mac / Linux（免费）",
    year: "2017",
    developer: "Team Salvato",
    cover: "/hub/games/doki-doki-literature-club/cover.webp",
    hero: "/hub/games/doki-doki-literature-club/hero.webp",
    screenshots: [
      "/hub/games/doki-doki-literature-club/screen-1.webp",
      "/hub/games/doki-doki-literature-club/screen-2.webp",
    ],
    review:
      "四个女生、一个文学部和写诗的日常，看起来是再普通不过的校园恋爱喜剧——直到它不再打算继续假装。DDLC 把视觉小说的形式本身当成叙事机关，很多设计只有在第一次毫无防备时才会生效；不剧透，越少预习越好。含心理恐怖、自伤与自杀描写。",
    ratings: { ...emptyRatings },
    externalUrl:
      "https://store.steampowered.com/app/698780/Doki_Doki_Literature_Club/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
  {
    slug: "drunken-goddess-reflux",
    title: "酒鬼女神的酒诡",
    originalTitle: "Drunken Goddess Reflux",
    platform: "PC（Steam）",
    year: "2026",
    developer: "Alliance Arts / WHO YOU",
    cover: "/hub/games/drunken-goddess-reflux/cover.webp",
    hero: "/hub/games/drunken-goddess-reflux/hero.webp",
    screenshots: [
      "/hub/games/drunken-goddess-reflux/screen-1.webp",
      "/hub/games/drunken-goddess-reflux/screen-2.webp",
    ],
    review:
      "和一位爱你爱到想杀了你的酒魔，在玻璃小酒杯的俄罗斯轮盘里拼酒。喝得越醉越能打破规则，用醉汉专属的把戏把对方灌到吐魂；七个以上的毁灭结局、霓虹色的地狱酒吧和一首很洗脑的主题曲，让这一晚短促又疯癫。含成人向内容。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/4150720/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
  {
    slug: "crimson-desert",
    title: "红色沙漠",
    originalTitle: "Crimson Desert",
    platform: "PC / PS5 / Xbox Series X|S / Mac",
    year: "2026",
    developer: "Pearl Abyss",
    cover: "/hub/games/crimson-desert/cover.webp",
    hero: "/hub/games/crimson-desert/hero.webp",
    screenshots: [
      "/hub/games/crimson-desert/screen-1.webp",
      "/hub/games/crimson-desert/screen-2.webp",
    ],
    review:
      "Pearl Abyss 的开放世界动作冒险。帕卫尔大陆有平原、沙漠、遗迹和天空领域，攀爬、滑翔、骑龙与多套武器的连招都塞进同一张地图；主线之外还能经营营地、钓鱼、狩猎和染色。体量巨大，适合想在一张地图里长期探索和打架的人。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/3321460/",
    sourceNote: "封面与截图来自 Steam 商店页（增强版）。",
  },
  {
    slug: "schrodingers-call",
    title: "薛定谔的电话",
    originalTitle: "Schrödinger's Call",
    platform: "PC / Switch / Switch 2",
    year: "2026",
    developer: "Acrobatic Chirimenjako",
    cover: "/hub/games/schrodingers-call/cover.webp",
    hero: "/hub/games/schrodingers-call/hero.webp",
    screenshots: [
      "/hub/games/schrodingers-call/screen-1.webp",
      "/hub/games/schrodingers-call/screen-2.webp",
    ],
    review:
      "月球坠落，世界只剩最后 21 纳秒。失忆的少女玛丽守在一部电话前，倾听那些无法接受死亡的灵魂留下最后的话。绘本般的画面、音乐和文字贴得很紧，把“倾听”本身做成了玩法；不靠复杂分支，靠一个个遗憾慢慢压到心里。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/2090390/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
  {
    slug: "seven-days-locked-room",
    title: "SEVEN DAYS 未知的密室生活",
    originalTitle: "SEVEN DAYS: Secrets of Living in the Locked Room",
    platform: "PC（Steam）",
    year: "2026",
    developer: "ぽめ屋",
    cover: "/hub/games/seven-days-locked-room/cover.webp",
    hero: "/hub/games/seven-days-locked-room/hero.webp",
    screenshots: [
      "/hub/games/seven-days-locked-room/screen-1.webp",
      "/hub/games/seven-days-locked-room/screen-2.webp",
    ],
    review:
      "记者与制药千金一觉醒来被关进同一间密室，自称绑架犯的少女露娜通过屏幕下达七天指令。第一人称探索、双人合作解谜和每晚的梦境交替推进，黑白美术把压迫感拉得很紧；包含真相结局与两个 Bad Ending，题材涉及监禁、绑架与自杀暗示。含成人向内容。",
    ratings: { ...emptyRatings },
    externalUrl: "https://store.steampowered.com/app/4996610/",
    sourceNote: "封面与截图来自 Steam 商店页。",
  },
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
