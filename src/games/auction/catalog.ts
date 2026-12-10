import type { Category } from "./rules/types";

export interface AuctionLotItem {
  id: string;
  name: string;
  category: Category;
  image: string;
  description: string;
  quote: string;
  low: number;
  high: number;
}

/**
 * 落槌的拍品目录。估值只做游戏内虚拟货币，不对应现实交易。
 * 图片是原创 SVG，先保证统一风格与零版权风险；后续可逐张替换为正式插画。
 */
export const AUCTION_ITEMS: readonly AuctionLotItem[] = [
  {
    id: "reverse-watch",
    name: "逆行怀表",
    category: "器物",
    image: "/games/auction/lots/reverse-watch.webp",
    description:
      "表针逆着走，每天慢一分钟。表盖内侧刻着看不清的十三，链条上有一小段被剪断的痕迹。",
    quote: "它不告诉你现在几点，只告诉你时间曾经往哪边走过。",
    low: 15,
    high: 45,
  },
  {
    id: "bottled-storm",
    name: "瓶中雷雨",
    category: "器物",
    image: "/games/auction/lots/bottled-storm.webp",
    description:
      "玻璃瓶里有一场不会停的雷雨。瓶塞上有一道新裂痕，像有人最近试图把它打开。",
    quote: "雨声是真的。至于雨落在哪里，拍卖行不做保证。",
    low: 12,
    high: 40,
  },
  {
    id: "faceless-doll",
    name: "无面瓷偶",
    category: "器物",
    image: "/games/auction/lots/faceless-doll.webp",
    description:
      "面容被窑火烧平，裙摆里藏着一枚旧车票。瓷偶的脚尖朝着门口，不管怎么摆都会慢慢转回去。",
    quote: "它没有脸，所以你不知道它在看哪里。",
    low: 10,
    high: 35,
  },
  {
    id: "nonexistent-key",
    name: "不存在的钥匙",
    category: "器物",
    image: "/games/auction/lots/nonexistent-key.webp",
    description:
      "钥匙齿纹对应一扇已经拆除的门。门牌号仍会出现在持有者的梦里，数字每次都不一样。",
    quote: "门不在了，锁还在。这就是它值钱的地方。",
    low: 8,
    high: 30,
  },
  {
    id: "hollow-egg",
    name: "空心金蛋",
    category: "珠宝",
    image: "/games/auction/lots/hollow-egg.webp",
    description:
      "壳里没有蛋黄，只有一层更小的壳。拍卖行拒绝做 X 光，理由是“上次做完之后，机器开始下蛋”。",
    quote: "别问里面有什么。先问自己敢不敢敲开。",
    low: 20,
    high: 50,
  },
  {
    id: "artificial-sunset",
    name: "人造日落",
    category: "画作",
    image: "/games/auction/lots/artificial-sunset.webp",
    description:
      "黄铜球体里装着一场小型日落。每次打开，颜色都会少一点；拍卖行建议不要连续看三次。",
    quote: "有人买它为了收藏光。有人买它为了确认自己还怕黑。",
    low: 25,
    high: 60,
  },
  {
    id: "star-moth",
    name: "星空蛾标本",
    category: "画作",
    image: "/games/auction/lots/star-moth.webp",
    description:
      "翅膀上的星图比真实夜空少两颗星。标本针是温的，玻璃罩内侧偶尔会出现一小片雾。",
    quote: "它没有被钉住。它只是在等你把灯关掉。",
    low: 15,
    high: 42,
  },
  {
    id: "thirteenth-page",
    name: "第十三页手稿",
    category: "手稿",
    image: "/games/auction/lots/thirteenth-page.webp",
    description:
      "一部只有十二页的日记，装订线里却夹着第十三页。页脚没有页码，只有一枚被反复描过的印章。",
    quote: "你可以读它。但不要替它补上标题。",
    low: 10,
    high: 38,
  },
];

const BY_ID = new Map(AUCTION_ITEMS.map((item) => [item.id, item]));

export function findAuctionItem(id: string): AuctionLotItem | null {
  return BY_ID.get(id) ?? null;
}

function hash(text: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 0x01000193);
  }
  return value >>> 0;
}

/** 同一 seed 下五轮拍品顺序稳定且互不重复。 */
export function auctionItemForRound(
  seed: string,
  round: number,
): AuctionLotItem {
  const ordered = [...AUCTION_ITEMS].sort((left, right) => {
    const l = hash(`${seed}:${left.id}`);
    const r = hash(`${seed}:${right.id}`);
    return l - r || left.id.localeCompare(right.id);
  });
  return ordered[(round - 1) % ordered.length]!;
}
