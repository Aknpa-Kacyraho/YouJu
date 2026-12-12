const fallbackUrl =
  process.env.NODE_ENV === "development"
    ? "http://localhost:5173"
    : "https://starfall.kacyraho.site";

export const starfallGuild = {
  name: "星渡公会",
  subtitle: "异世界冒险者公会经营记",
  description:
    "挂机赚金币，购置公会陈设，用招募契约抽美少女角色，和精灵职员莉西亚一起，把一间破旧的边境公会经营成大陆第一。独立小游戏，进度保存在本机。",
  image: "/starfall-guild/lysia-card.webp",
  url: process.env.NEXT_PUBLIC_STARFALL_GUILD_URL ?? fallbackUrl,
} as const;
