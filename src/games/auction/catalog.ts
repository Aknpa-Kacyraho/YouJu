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
  {
    id: "echo-bell",
    name: "回声铃",
    category: "器物",
    image: "/games/auction/lots/echo-bell.webp",
    description:
      "摇响之后，先传来回声，过一会儿才听见铃声。拍卖行试铃时用了三个不同的人，三段回声都不是他们自己的。",
    quote: "它记得每一次被摇响的理由，只是不肯按顺序还给你。",
    low: 12,
    high: 38,
  },
  {
    id: "one-way-mirror",
    name: "单向镜",
    category: "器物",
    image: "/games/auction/lots/one-way-mirror.webp",
    description:
      "正面照人，背面却能看见一间没有家具的客厅。镜框背面刻着一行小字：换一面，就换一个人住。",
    quote: "你确定每天照的是同一面吗？",
    low: 15,
    high: 42,
  },
  {
    id: "stopped-compass",
    name: "停摆的罗盘",
    category: "器物",
    image: "/games/auction/lots/stopped-compass.webp",
    description:
      "指针不指北，只指向持有者最不想去的地方。前任收藏家在卧室里把它锁了七年，指针一直朝着床底。",
    quote: "它从不撒谎。它只是不负责让你好受。",
    low: 10,
    high: 34,
  },
  {
    id: "unsent-letter-box",
    name: "未寄出的信匣",
    category: "器物",
    image: "/games/auction/lots/unsent-letter-box.webp",
    description:
      "空匣子每天会多出一封信，收信人是你认识但很久没联系的人。信纸很新，邮戳的日期却总在过去。",
    quote: "有些话没有寄出去，不代表没有送到。",
    low: 18,
    high: 48,
  },
  {
    id: "empty-seat-in-rain",
    name: "雨中的空座",
    category: "画作",
    image: "/games/auction/lots/empty-seat-in-rain.webp",
    description:
      "画面是一把淋雨的长椅。每次看，雨势都略有不同；买下它的人说，椅背上偶尔会出现一只手印。",
    quote: "椅子还在等。至于等谁，画不负责说明。",
    low: 20,
    high: 48,
  },
  {
    id: "inverted-harbor",
    name: "倒挂的港口",
    category: "画作",
    image: "/games/auction/lots/inverted-harbor.webp",
    description:
      "海面在上方，船停在云里，灯塔的光朝下照。画框底部有一小片盐渍，擦掉后第二天会重新出现。",
    quote: "方向错了，不代表到不了。",
    low: 25,
    high: 55,
  },
  {
    id: "room-thirteen-painting",
    name: "第十三号房间",
    category: "画作",
    image: "/games/auction/lots/room-thirteen-painting.webp",
    description:
      "一间没有门的房间，门缝里有光。画布上找不到门，但退后三步，光会从画框的缝里透出来。",
    quote: "门是画上去的。光不是。",
    low: 22,
    high: 52,
  },
  {
    id: "teardrop-brooch",
    name: "泪滴胸针",
    category: "珠宝",
    image: "/games/auction/lots/teardrop-brooch.webp",
    description:
      "宝石里封着一滴永远不会落下的水。别在胸前时，水滴会缓慢转向，永远朝着佩戴者最近一次哭过的方向。",
    quote: "它不替你难过。它只是记得你难过过。",
    low: 18,
    high: 46,
  },
  {
    id: "twin-ring",
    name: "双生戒指",
    category: "珠宝",
    image: "/games/auction/lots/twin-ring.webp",
    description:
      "一枚戒指，两个内圈。戴上一只手指，另一只手的同一根手指会感到一圈凉意。拍卖行拒绝说明另一圈原本属于谁。",
    quote: "成对的东西，落单之后也会互相找。",
    low: 25,
    high: 58,
  },
  {
    id: "nightingale-eye",
    name: "夜莺之眼",
    category: "珠宝",
    image: "/games/auction/lots/nightingale-eye.webp",
    description:
      "黑色蛋白石，灯下会映出一扇不属于当前房间的窗。窗里有时下雨，有时站着一个背对的人。",
    quote: "别盯着看太久。它也会看你。",
    low: 20,
    high: 50,
  },
  {
    id: "tide-diary",
    name: "潮汐日记",
    category: "手稿",
    image: "/games/auction/lots/tide-diary.webp",
    description:
      "涨潮时字迹变淡，退潮后会多出一行。日记的主人坚称自己只写过一半，另一半是海写的。",
    quote: "有些记录不需要作者。",
    low: 14,
    high: 40,
  },
  {
    id: "nameless-script",
    name: "无名剧本",
    category: "手稿",
    image: "/games/auction/lots/nameless-script.webp",
    description:
      "最后一幕永远缺一页。每次排练，演员都会自己补上不同的结尾；没有人记得自己补过什么。",
    quote: "剧本没有结尾。演出有。",
    low: 16,
    high: 44,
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
