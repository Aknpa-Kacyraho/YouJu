export type SocialPlatform = "github" | "steam" | "netease";

export interface SocialLink {
  id: SocialPlatform;
  name: string;
  description: string;
  href: string | null;
  handle?: string;
  accent: "violet" | "blue" | "pink";
}

export interface SiteNavItem {
  href: string;
  label: string;
}

export const siteConfig = {
  name: "Kacyraho",
  title: "Kacyraho · Personal Digital Space",
  tagline: "A little space of my own.",
  description: "Kacyraho 的个人空间：项目、游戏、音乐和开发记录。",
  url: "https://kacyraho.site",
  playUrl: "https://play.kacyraho.site",
  playLive: false,
  nav: [
    { href: "/", label: "Home" },
    { href: "/projects", label: "Projects" },
    { href: "/games", label: "Games" },
    { href: "/music", label: "Music" },
    { href: "/journal", label: "Changelog" },
    { href: "/about", label: "About" },
  ] satisfies SiteNavItem[],
};

export const socialLinks: SocialLink[] = [
  {
    id: "github",
    name: "GitHub",
    description: "代码与项目",
    href: "https://github.com/Aknpa-Kacyraho",
    handle: "Aknpa-Kacyraho",
    accent: "violet",
  },
  {
    id: "steam",
    name: "Steam",
    description: "游戏与体验",
    href: "https://steamcommunity.com/profiles/76561198978760780/",
    accent: "blue",
  },
  {
    id: "netease",
    name: "网易云音乐",
    description: "音乐与歌单",
    href: "https://music.163.com/playlist?id=7692940333",
    accent: "pink",
  },
];
