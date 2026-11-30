export interface MusicEntry {
  id: string;
  title: string;
  artist: string;
  album: string;
  type: "track" | "album";
  cover: string | null;
  externalUrl: string | null;
  moment: boolean;
  sortOrder: number;
}

// 曲目来自用户提供的歌单截图；外链统一指向 Apple Music，封面已本地化。
export const musicEntries: MusicEntry[] = [
  {
    id: "music-adayume",
    title: "過惰幻",
    artist: "MyGO!!!!!",
    album: "跡暖空",
    type: "track",
    cover: "/hub/music/adayume.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1779893135?i=1779893148",
    moment: false,
    sortOrder: 10,
  },
  {
    id: "music-hoshifuru-umi",
    title: "星降る海",
    artist: "Aqu3ra / 月見ヤチヨ(cv. 早見沙織) / 超かぐや姫！",
    album: "超かぐや姫！",
    type: "track",
    cover: "/hub/music/hoshifuru-umi.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1869843536?i=1869843665",
    moment: false,
    sortOrder: 20,
  },
  {
    id: "music-memories",
    title: "Memories of Kindness",
    artist: "鹿乃",
    album: "優しさの記憶",
    type: "track",
    cover: "/hub/music/memories-of-kindness.webp",
    externalUrl:
      "https://music.apple.com/jp/album/1697258312?i=1697258313",
    moment: false,
    sortOrder: 30,
  },
  {
    id: "music-pocket",
    title: "ポケットをふくらませて",
    artist: "rionos / VISUAL ARTS / Key",
    album: "Summer Pockets Original SoundTrack",
    type: "track",
    cover: "/hub/music/pocket.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1453946443?i=1453946691",
    moment: false,
    sortOrder: 40,
  },
  {
    id: "music-superhuman",
    title: "Superhuman",
    artist: "NCT 127",
    album: "NCT #127 WE ARE SUPERHUMAN - The 4th Mini Album",
    type: "track",
    cover: "/hub/music/superhuman.webp",
    externalUrl:
      "https://music.apple.com/cn/song/superhuman/1462902796",
    moment: false,
    sortOrder: 50,
  },
  {
    id: "music-haruhikage",
    title: "春日影 (MyGO!!!!! ver.)",
    artist: "MyGO!!!!!",
    album: "迷跡波",
    type: "track",
    cover: "/hub/music/haruhikage.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1783644603?i=1783644617",
    moment: false,
    sortOrder: 60,
  },
  {
    id: "music-reborn",
    title: "Reborn",
    artist: "Girls Archives.",
    album: "Reborn",
    type: "track",
    cover: "/hub/music/reborn.webp",
    externalUrl:
      "https://music.apple.com/cn/album/6797838743?i=6797838744",
    moment: false,
    sortOrder: 70,
  },
  {
    id: "music-kaijuu",
    title: "怪獣の花唄 (Cover)",
    artist: "Poppin'Party",
    album: "怪獣の花唄 (Cover)",
    type: "track",
    cover: "/hub/music/kaijuu-no-hanauta.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1796308269?i=1796308270",
    moment: false,
    sortOrder: 80,
  },
  {
    id: "music-summer-pockets",
    title: "Summer Pockets",
    artist: "水月陵",
    album: "Summer Pockets Original SoundTrack",
    type: "track",
    cover: "/hub/music/summer-pockets.webp",
    externalUrl:
      "https://music.apple.com/cn/album/1453946443?i=1453946445",
    moment: false,
    sortOrder: 90,
  },
  {
    id: "music-honey-jam",
    title: "Honey Jam",
    artist: "ミツキヨ",
    album: "Blue Archive 2.5th Anniversary (Original Soundtrack)",
    type: "track",
    cover: "/hub/music/honey-jam.webp",
    externalUrl:
      "https://music.apple.com/cn/song/honey-jam/1716700472",
    moment: false,
    sortOrder: 100,
  },
];
