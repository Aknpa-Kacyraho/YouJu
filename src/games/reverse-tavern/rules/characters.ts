export const REVERSE_TAVERN_ID = "reverse-tavern";
export const TOTAL_CHAPTERS = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export const CHARACTER_IDS = ["rin", "sumi", "chikage", "ritsu"] as const;
export type CharacterId = (typeof CHARACTER_IDS)[number];

export interface CharacterMeta {
  id: CharacterId;
  name: string;
  role: string;
  short: string;
  portrait: string;
  fullBody: string;
  accent: string;
  quote: string;
}

export const CHARACTER_META: Record<CharacterId, CharacterMeta> = {
  rin: {
    id: "rin",
    name: "久世凛",
    role: "逆页酒馆经营者 · 前实地调查员",
    short: "把酒馆开成调查员能回来的地方",
    portrait: "/games/reverse-tavern/portraits/rin.webp",
    fullBody: "/games/reverse-tavern/portraits/rin-full.webp",
    accent: "#d69a6a",
    quote: "地图可以骗人，但鞋底不会。你先看看自己走过什么地方。",
  },
  sumi: {
    id: "sumi",
    name: "雨宫澄",
    role: "城市地图档案师",
    short: "地图上不存在的路，她最先看见",
    portrait: "/games/reverse-tavern/portraits/sumi.webp",
    fullBody: "/games/reverse-tavern/portraits/sumi-full.webp",
    accent: "#7fc7bd",
    quote: "你说的那个地方，是指地图上的位置，还是你实际走到的位置？",
  },
  chikage: {
    id: "chikage",
    name: "白石千景",
    role: "旧城区档案修复师",
    short: "把被删掉的字，一点点修回来",
    portrait: "/games/reverse-tavern/portraits/chikage.webp",
    fullBody: "/games/reverse-tavern/portraits/chikage-full.webp",
    accent: "#b7a0d9",
    quote: "遗失的东西不一定是被拿走的，也可能是有人不希望你找到。",
  },
  ritsu: {
    id: "ritsu",
    name: "早乙女律",
    role: "城市空间监察官",
    short: "在制度和个人之间，留一条窄路",
    portrait: "/games/reverse-tavern/portraits/ritsu.webp",
    fullBody: "/games/reverse-tavern/portraits/ritsu-full.webp",
    accent: "#8fb4d9",
    quote: "从行政角度来说，你们的做法很难批准。从实际情况来说……我会假装没看见。",
  },
};
