export type ItemType = "facility" | "tool" | "relic";
export type Rarity = "R" | "SR" | "SSR" | "UR";
export type PostTarget =
  | "reception"
  | "alchemy"
  | "expedition"
  | "starlight"
  | "research"
  | "kitchen"
  | "guard";
export type Mood = "normal" | "happy" | "troubled" | "surprised";
export type DialogueEvent =
  | "newPlayer"
  | "idle"
  | "lowGold"
  | "pullReady"
  | "offline"
  | "happy"
  | "troubled";
export type VoiceEvent =
  | "recruit"
  | "greeting_01"
  | "greeting_02"
  | "click_01"
  | "click_02"
  | "affection_01"
  | "story_01";

export interface ItemDef {
  id: string;
  name: string;
  type: ItemType;
  price: number;
  unlockAt: number;
  description: string;
  effectLabel: string;
  /** 设施：初始产出/小时 */
  baseRatePerHour?: number;
  /** 设施：最大等级；购买后从 0 级开始 */
  maxLevel?: number;
  /** 设施：升级价格系数 1.65 */
  upgradeCostFactor?: number;
  /** 设施：每级产出系数 1.25 */
  rateGrowthFactor?: number;
  /** 道具/遗物：全局金币加成（加算） */
  globalBonus?: number;
  /** 道具/遗物：离线上限加成（秒） */
  offlineCapBonus?: number;
}

export interface DailyTaskDef {
  id: string;
  label: string;
  target: number;
  rewardGold: number;
  rewardContracts: number;
}

export const DAILY_TASKS: readonly DailyTaskDef[] = [
  {
    id: "click",
    label: "整理一次委托",
    target: 1,
    rewardGold: 30,
    rewardContracts: 1,
  },
  {
    id: "buy",
    label: "购置一件公会物品",
    target: 1,
    rewardGold: 40,
    rewardContracts: 1,
  },
  {
    id: "upgrade",
    label: "强化一次设施",
    target: 1,
    rewardGold: 40,
    rewardContracts: 1,
  },
  {
    id: "pull",
    label: "招募一次",
    target: 1,
    rewardGold: 50,
    rewardContracts: 1,
  },
  {
    id: "equip",
    label: "安排一次岗位",
    target: 1,
    rewardGold: 30,
    rewardContracts: 1,
  },
];

export interface CharacterDef {
  id: string;
  name: string;
  title: string;
  rarity: Rarity;
  race: string;
  personality: string;
  globalBonus: number;
  post: {
    id: string;
    name: string;
    target: PostTarget;
    bonus: number;
    facilities: string[];
  };
  unique: string;
  art: {
    stage: string;
    main: string;
    avatar: string;
    card: string;
    cardThumb?: string;
    expressions?: Partial<Record<Mood, string>>;
    recruitMovie?: string;
    characterMovie?: string;
  };
  voice?: Partial<Record<VoiceEvent, string>>;
}

export const ITEMS: readonly ItemDef[] = [
  // 8 件设施：价格 1.6 倍递增；产出/小时 12→480
  {
    id: "hall",
    name: "接待大厅",
    type: "facility",
    price: 100,
    unlockAt: 0,
    baseRatePerHour: 36,
    maxLevel: 16,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "公会唯一还像样的房间。门口挂着掉漆的招牌，莉西亚每天擦一遍。",
    effectLabel: "基础委托收益",
  },
  {
    id: "board",
    name: "委托公告板",
    type: "facility",
    price: 180,
    unlockAt: 50,
    baseRatePerHour: 72,
    maxLevel: 16,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "钉满委托单的木板。冒险者路过时会停下来多看两眼。",
    effectLabel: "委托收益",
  },
  {
    id: "dorm",
    name: "冒险者宿舍",
    type: "facility",
    price: 320,
    unlockAt: 100,
    baseRatePerHour: 126,
    maxLevel: 14,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "给常驻冒险者的床位。味道复杂，但没人抱怨。",
    effectLabel: "委托收益",
  },
  {
    id: "warehouse",
    name: "物资仓库",
    type: "facility",
    price: 560,
    unlockAt: 200,
    baseRatePerHour: 216,
    maxLevel: 14,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "堆满补给和没人认领的纪念品。盘点一次要半天。",
    effectLabel: "委托收益",
  },
  {
    id: "alchemy",
    name: "炼金工坊",
    type: "facility",
    price: 950,
    unlockAt: 500,
    baseRatePerHour: 360,
    maxLevel: 12,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "熬药、鉴定、偶尔爆炸。诺艾尔来了以后事故少了很多。",
    effectLabel: "炼金收益",
  },
  {
    id: "lab",
    name: "魔法研究室",
    type: "facility",
    price: 1600,
    unlockAt: 1000,
    baseRatePerHour: 585,
    maxLevel: 12,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "研究传送、封印和公会账本为什么永远对不上。",
    effectLabel: "研究收益",
  },
  {
    id: "training",
    name: "训练场",
    type: "facility",
    price: 2700,
    unlockAt: 2000,
    baseRatePerHour: 930,
    maxLevel: 10,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "木桩换了一茬又一茬。菲娜偶尔来活动筋骨。",
    effectLabel: "远征收益",
  },
  {
    id: "restaurant",
    name: "冒险者餐厅",
    type: "facility",
    price: 4500,
    unlockAt: 3000,
    baseRatePerHour: 1440,
    maxLevel: 10,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "公会的灵魂。热汤和面包能让冒险者忘记欠款。",
    effectLabel: "远征收益",
  },

  // 4 件经营道具：永久小幅加成
  {
    id: "compass",
    name: "魔法罗盘",
    type: "tool",
    price: 88000,
    unlockAt: 72000,
    globalBonus: 0.04,
    description: "指针不指北，只指向有稀有材料的地方。",
    effectLabel: "全局金币 +4%",
  },
  {
    id: "backpack",
    name: "远征背包",
    type: "tool",
    price: 168000,
    unlockAt: 140000,
    globalBonus: 0.02,
    description: "装得下三天干粮和一堆没人认领的纪念品。",
    effectLabel: "全局金币 +2%",
  },
  {
    id: "auto-book",
    name: "自动整理魔法书",
    type: "tool",
    price: 320000,
    unlockAt: 270000,
    globalBonus: 0.04,
    description: "会自己分类委托单的魔法书，偶尔把情书归进危险委托。",
    effectLabel: "全局金币 +4%",
  },
  {
    id: "watch",
    name: "冒险者怀表",
    type: "tool",
    price: 620000,
    unlockAt: 540000,
    offlineCapBonus: 1.5 * 60 * 60,
    description: "让时间在公会里走得慢一点——至少莉西亚是这么说的。",
    effectLabel: "离线上限 +1.5h",
  },

  // 2 件遗物
  {
    id: "badge",
    name: "初代公会徽章",
    type: "relic",
    price: 1200000,
    unlockAt: 1050000,
    globalBonus: 0.04,
    description: "第一任会长留下的徽章，背面刻着已经模糊的名字。",
    effectLabel: "全局金币 +4%",
  },
  {
    id: "hourglass",
    name: "时之沙漏",
    type: "relic",
    price: 2400000,
    unlockAt: 2100000,
    offlineCapBonus: 1.5 * 60 * 60,
    description: "沙子倒流的时候，公会的时间也会多留一会儿。",
    effectLabel: "离线上限 +1.5h",
  },
];

export const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));

export const TYPE_LABEL: Record<ItemType, string> = {
  facility: "公会设施",
  tool: "冒险道具",
  relic: "公会遗物",
};

function monster(
  id: string,
  name: string,
  title: string,
  race: string,
  personality: string,
  facilities: string[],
  bonus: number,
  globalBonus: number,
  unique: string,
): CharacterDef {
  const avatar = `/art/monsters/${id}-avatar.webp`;
  return {
    id,
    name,
    title,
    rarity: "R",
    race,
    personality,
    globalBonus,
    post: {
      id: `${id}-post`,
      name: title,
      target: "guard",
      bonus,
      facilities,
    },
    unique,
    art: { stage: avatar, main: avatar, avatar, card: avatar },
  };
}

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: "lysia",
    name: "莉西亚",
    title: "公会的晨光",
    rarity: "SR",
    race: "森林精灵",
    personality: "元气、认真、偶尔冒失，有责任心",
    globalBonus: 0.08,
    post: {
      id: "reception",
      name: "公会接待",
      target: "reception",
      bonus: 0.12,
      facilities: ["hall", "board"],
    },
    unique: "每日首次完成委托，额外获得少量金币。",
    art: {
      stage: "/art/lysia/lysia-stage.webp?v=nai1",
      main: "/art/lysia/lysia-main.webp?v=nai1",
      avatar: "/art/lysia/lysia-avatar.webp?v=nai1",
      card: "/art/lysia/lysia-card.webp?v=nai1",
      cardThumb: "/art/lysia/lysia-card-thumb.webp?v=nai1",
      expressions: {
        happy: "/art/lysia/lysia-happy.webp?v=nai1",
        troubled: "/art/lysia/lysia-troubled.webp?v=nai1",
        surprised: "/art/lysia/lysia-surprised.webp?v=nai1",
      },
    },
  },
  {
    id: "noelle",
    name: "诺艾尔",
    title: "秘银人偶",
    rarity: "SR",
    race: "魔法人偶",
    personality: "冷静、理性、语言简洁，逐渐理解人类情感",
    globalBonus: 0.05,
    post: {
      id: "alchemy",
      name: "炼金研究",
      target: "alchemy",
      bonus: 0.15,
      facilities: ["alchemy", "lab"],
    },
    unique: "设施升级金币消耗 -5%。",
    art: {
      stage: "/art/noelle/noelle-stage.webp?v=nai1",
      main: "/art/noelle/noelle-main.webp?v=nai1",
      avatar: "/art/noelle/noelle-avatar.webp?v=nai1",
      card: "/art/noelle/noelle-card.webp?v=nai1",
      cardThumb: "/art/noelle/noelle-card-thumb.webp?v=nai1",
    },
  },
  {
    id: "fina",
    name: "菲娜",
    title: "赤龙之裔",
    rarity: "SSR",
    race: "龙族",
    personality: "自信、贪财、好奇心旺盛",
    globalBonus: 0.1,
    post: {
      id: "expedition",
      name: "远征队长",
      target: "expedition",
      bonus: 0.2,
      facilities: ["training", "restaurant"],
    },
    unique: "每日第一次稀有委托额外获得奖励。",
    art: {
      stage: "/art/fina/fina-stage.webp?v=nai1",
      main: "/art/fina/fina-main.webp?v=nai1",
      avatar: "/art/fina/fina-avatar.webp?v=nai1",
      card: "/art/fina/fina-card.webp?v=nai1",
      cardThumb: "/art/fina/fina-card-thumb.webp?v=nai1",
    },
  },
  {
    id: "aru",
    name: "阿鲁",
    title: "公会看门魔兽",
    rarity: "R",
    race: "影狼幼崽",
    personality: "忠诚、贪吃、有点胆小",
    globalBonus: 0.02,
    post: {
      id: "guard",
      name: "看门巡逻",
      target: "guard",
      bonus: 0.05,
      facilities: ["hall", "board"],
    },
    unique: "每日首次整理委托额外获得少量金币。",
    art: {
      stage: "/art/aru/aru-stage.webp",
      main: "/art/aru/aru-main.webp",
      avatar: "/art/aru/aru-avatar.webp",
      card: "/art/aru/aru-main.webp",
    },
  },
  monster("ember", "小焰", "暖炉看守", "火蜥蜴", "活泼、贪吃、怕水", ["alchemy", "restaurant"], 0.04, 0.01, "炼金工坊里的暖炉由它守着。"),
  monster("frosttail", "冰尾", "冰霜巡逻", "冰狐", "安静、怕热、喜欢雪", ["lab", "warehouse"], 0.04, 0.01, "会在魔法研究室门口趴着降温。"),
  monster("sparkbeak", "雷啾", "屋顶警戒", "雷鸟雏", "好奇、急躁、爱叫", ["training", "board"], 0.04, 0.01, "一有动静就飞到屋顶上叫。"),
  monster("shellrock", "岩壳", "仓库搬运", "岩龟", "慢吞吞、可靠、爱吃石头", ["warehouse", "hall"], 0.05, 0.01, "搬箱子很慢，但从不摔东西。"),
  monster("moonshadow", "月影", "夜间守卫", "影猫", "高冷、粘人、昼伏夜出", ["hall", "board"], 0.04, 0.02, "夜里会悄悄蹲在柜台边。"),
  monster("mochi", "团子", "试吃员", "史莱姆", "软糯、贪吃、乐观", ["restaurant", "alchemy"], 0.04, 0.01, "新菜的第一口永远是它尝。"),
  monster("mushy", "蘑菇菇", "药材采集", "蘑菇精", "迷糊、温和、怕光", ["alchemy", "restaurant"], 0.04, 0.01, "总把药材和午餐放错篮子。"),
  monster("windbell", "风铃", "信使", "风精灵", "轻快、话多、坐不住", ["board", "training"], 0.04, 0.01, "跑得比委托单还快。"),
  monster("crystalhorn", "晶角", "照明员", "水晶鹿", "优雅、胆小、喜欢光", ["lab", "hall"], 0.04, 0.01, "角上的光会随着心情变色。"),
  monster("boo", "小幽灵", "夜巡", "幽灵", "害羞、爱恶作剧、怕生", ["lab", "hall"], 0.03, 0.02, "只在没人的时候帮忙整理书。"),
  monster("gear", "齿轮", "设施维修", "机械犬", "忠诚、守规矩、不会累", ["training", "warehouse"], 0.04, 0.01, "每天准点巡逻三次，一次不差。"),
  monster("sandsand", "沙沙", "寻路员", "沙漠狐", "精明、爱藏东西、怕水", ["training", "restaurant"], 0.04, 0.01, "知道边境每一条近路。"),
  monster("snowball", "雪球", "仓库保暖", "雪貂", "活泼、怕冷、爱钻箱子", ["warehouse", "dorm"], 0.04, 0.01, "冬天会钻进储物柜里睡觉。"),
  monster("viney", "藤蔓", "园艺", "藤蔓怪", "安静、护短、喜欢晒太阳", ["restaurant", "dorm"], 0.03, 0.01, "把餐厅窗台种满了小绿芽。"),
  monster("stardust", "星尘", "许愿", "星尘龙", "梦幻、健忘、喜欢星星", ["hall", "board", "dorm", "warehouse", "alchemy", "lab", "training", "restaurant"], 0.02, 0.02, "偶尔会从鳞片里掉出小星星。"),
  monster("hoot", "咕咕", "档案管理", "猫头鹰", "博学、困倦、夜里精神", ["board", "lab"], 0.04, 0.01, "记得所有委托，却记不住早饭。"),
  monster("bubble", "泡泡", "清洁员", "水精灵", "爱哭、爱笑、喜欢干净", ["restaurant", "dorm"], 0.03, 0.01, "把公会地板擦得能照出人影。"),
  monster("flamepuff", "火绒", "点火员", "小火狐", "热情、冒失、怕冷", ["alchemy", "dorm"], 0.04, 0.01, "点炉子很快，偶尔烧到自己的尾巴。"),
  monster("copperbell", "铜铃", "寻宝", "寻宝鼠", "贪财、机灵、鼻子灵", ["warehouse", "lab"], 0.03, 0.02, "总能从仓库角落翻出值钱的小东西。"),
  monster("paperkite", "纸鸢", "传信", "纸鹤精灵", "温柔、话少、喜欢风", ["board", "hall"], 0.03, 0.01, "会把写好的信折成纸鹤送出去。"),
  {
    id: "hoshiori",
    name: "星织",
    title: "星丝的编织者",
    rarity: "UR",
    race: "星灵",
    personality: "话少、谨慎；只说自己确认过的事，不把看到的轨迹当成命运。",
    globalBonus: 0.15,
    post: {
      id: "starlight",
      name: "星辉祝福",
      target: "starlight",
      bonus: 0.1,
      facilities: [
        "hall",
        "board",
        "dorm",
        "warehouse",
        "alchemy",
        "lab",
        "training",
        "restaurant",
      ],
    },
    unique: "离线效率 +5%（上限 50%）。",
    art: {
      stage: "/art/hoshiori/hoshiori-stage.webp?v=ur1",
      main: "/art/hoshiori/hoshiori-main.webp?v=ur1",
      avatar: "/art/hoshiori/hoshiori-avatar.webp?v=ur1",
      card: "/art/hoshiori/hoshiori-card.webp?v=ur1",
      cardThumb: "/art/hoshiori/hoshiori-card-thumb.webp?v=ur1",
      recruitMovie: "/art/ur/hoshiori-recruit.webm?v=ai2",
    },
    voice: {
      recruit: "/art/audio/ja-JP/hoshiori/recruit.ogg?v=ur1",
      greeting_01: "/art/audio/ja-JP/hoshiori/greeting_01.ogg?v=ur1",
      click_01: "/art/audio/ja-JP/hoshiori/click_01.ogg?v=ur1",
      affection_01: "/art/audio/ja-JP/hoshiori/affection_01.ogg?v=ur1",
    },
  },
  {
    id: "evelyn",
    name: "伊芙琳",
    title: "星象的观测者",
    rarity: "SSR",
    race: "人类",
    personality: "从容、毒舌、观察入微，习惯用星象解释一切",
    globalBonus: 0.1,
    post: {
      id: "astrology",
      name: "星象研究",
      target: "research",
      bonus: 0.2,
      facilities: ["lab", "alchemy"],
    },
    unique: "离线效率 +3%（上限 50%）。",
    art: {
      stage: "/art/evelyn/evelyn-stage.webp?v=nai1",
      main: "/art/evelyn/evelyn-main.webp?v=nai1",
      avatar: "/art/evelyn/evelyn-avatar.webp?v=nai1",
      card: "/art/evelyn/evelyn-card.webp?v=nai1",
      cardThumb: "/art/evelyn/evelyn-card-thumb.webp?v=nai1",
      characterMovie: "/art/evelyn/evelyn-recruit.webm?v=nai1",
    },
  },
  {
    id: "coco",
    name: "可可",
    title: "公会餐厅主厨",
    rarity: "SR",
    race: "半身人",
    personality: "元气、直率、护食，厨房是她的领地",
    globalBonus: 0.06,
    post: {
      id: "head-chef",
      name: "餐厅主厨",
      target: "kitchen",
      bonus: 0.14,
      facilities: ["restaurant", "dorm"],
    },
    unique: "整理委托收益 +10%。",
    art: {
      stage: "/art/coco/coco-stage.webp?v=nai1",
      main: "/art/coco/coco-main.webp?v=nai1",
      avatar: "/art/coco/coco-avatar.webp?v=nai1",
      card: "/art/coco/coco-card.webp?v=nai1",
      cardThumb: "/art/coco/coco-card-thumb.webp?v=nai1",
    },
  },
];

export const CHARACTER_BY_ID = new Map(
  CHARACTERS.map((character) => [character.id, character]),
);

/**
 * 角色语言档案：同一个事件，不同角色用各自的关注点和语气回应。
 * 只做文本，不新增语音；UR 语音规则不变。
 */
export const CHARACTER_DIALOGUE: Record<
  string,
  Partial<Record<DialogueEvent, readonly string[]>>
> = {
  lysia: {
    newPlayer: [
      "欢迎回来，团长！公会……还活着，只是有点旧。我们先从接待大厅开始吧。",
      "团长！你终于来了。先把大厅收拾出来，冒险者才愿意进门。",
      "别担心，破是破了点，但招牌我擦得很亮！",
    ],
    idle: [
      "今天也一起把公会撑起来吧。冒险者们都在看着我们呢。",
      "委托单我都整理好了。团长只要负责签字……和别把墨水打翻。",
      "只要大家能一起吃上热饭，公会就不算输。",
    ],
    lowGold: [
      "金币有点紧。先别急着抽卡，把设施的产出提上来。",
      "团长，账本我看了三遍……我们真的该省着点了。",
      "先把接待大厅升起来，委托会自己找上门的。",
    ],
    pullReady: [
      "契约够十连了！要不要看看今天会遇见谁？",
      "我听见星门在响……团长，试试看？",
      "新的伙伴？我会好好接待她们的！",
    ],
    offline: [
      "你不在的时候，我把能接的委托都整理了一遍。公会还开着，放心吧。",
      "欢迎回来！你离开的这段时间，大家都没偷懒。",
      "我把大厅扫了两遍，账本也记好了。现在，先看看收益吧？",
    ],
    happy: [
      "嘿嘿，今天的手气不错吧？",
      "团长笑起来的时候，公会才算真的开门。",
      "好！保持这个势头！",
    ],
    troubled: [
      "唔……这个我来想办法，团长别皱眉。",
      "又不够了吗？我去把仓库再翻一遍。",
      "没事没事，我们还有下一步。",
    ],
  },
  noelle: {
    newPlayer: [
      "欢迎回来。公会设施为零，建议先购置接待大厅。",
      "我是诺艾尔。你可以把我理解为……一个会算账的人偶。",
      "环境简陋，但不影响工作。请下达第一条指令。",
    ],
    idle: [
      "委托收益已结算。下一步，建议提升设施等级。",
      "如果你在犹豫先升级哪一件，我可以列出回本时间。",
      "公会运转正常。至少账面上是。",
    ],
    lowGold: [
      "金币不足。抽卡不是当前最优解，先升级设施。",
      "按当前产出，你的资金链撑不过三次十连。",
      "建议节制。当然，决策权在你。",
    ],
    pullReady: [
      "契约已足够十连。是否执行？",
      "星门响应正常。你可以开始了。",
      "新样本……我是说，新伙伴，会是有趣的变量。",
    ],
    offline: [
      "离线结算完成。效率 35%，在预期内。",
      "你不在时，公会没有停摆。我做了记录。",
      "欢迎回来。账本在这里，要现在看吗？",
    ],
    happy: [
      "……数据不错。我承认。",
      "这一次，你的运气在平均值以上。",
      "嗯。值得记录。",
    ],
    troubled: [
      "条件不足。我已经计算过了。",
      "失败并不可怕，可怕的是不记录原因。",
      "先停一下。我们还有更优解。",
    ],
  },
  coco: {
    newPlayer: [
      "你回来啦！厨房还是空的，但锅我已经洗好了！",
      "公会再破也得吃饭。先买个大厅，再买口锅！",
      "欢迎欢迎！今天想吃什么？……没有食材？那先去赚钱！",
    ],
    idle: [
      "今天也要好好吃饭！吃饱了才有力气经营公会。",
      "我试了新配方，等远征队回来就开饭。",
      "团长，别光看账本，记得喝水。",
    ],
    lowGold: [
      "金币不够啦！再抽卡，我们今晚只能啃面包边。",
      "先升级设施！锅里有饭，公会才有人。",
      "省着点花，我还想做一周的炖菜呢。",
    ],
    pullReady: [
      "契约够十连啦！新伙伴来了，我多加一副碗筷！",
      "抽卡抽卡！我想看看新朋友爱吃什么。",
      "星门那边好香……啊不是，是好亮！",
    ],
    offline: [
      "你不在的时候，我把汤炖上了。快来喝！",
      "欢迎回来！饭还热着，收益也结算好了。",
      "我留了最大的一块肉给你。真的。",
    ],
    happy: [
      "好耶！今天加餐！",
      "我就知道，团长运气不会差！",
      "这波赚到啦，厨房可以进新食材了！",
    ],
    troubled: [
      "哎呀……火候过了。下次注意！",
      "别灰心，先吃饭，吃完再想办法。",
      "不够就不够嘛，我去仓库找找。",
    ],
  },
  fina: {
    newPlayer: [
      "哦？这就是我的新据点？……看起来不值钱，但可以变值钱。",
      "记住，公会的第一原则：金币要花在能生金币的地方。",
      "欢迎，团长。先买接待大厅。别问，问就是回报率。",
    ],
    idle: [
      "今天的金库……嗯，还有很大成长空间。",
      "委托收益不错。继续保持，我会考虑给你留一成。",
      "冒险者的价值，最终都会体现在账本上。",
    ],
    lowGold: [
      "金币见底了。现在抽卡？你在拿金库开玩笑。",
      "先升级设施。龙族对贫穷的气味很敏感。",
      "省着点。我的宝库也是这么一点点堆起来的。",
    ],
    pullReady: [
      "契约够十连了。让我看看，这次能开出什么宝贝？",
      "星门？听起来像一扇没上锁的金库门。",
      "抽吧。亏了算你的，赚了……我们平分。",
    ],
    offline: [
      "你不在的时候，金币可没少长。我盯着呢。",
      "欢迎回来。先看收益，再看我。",
      "这段时间的进账，勉强合格。",
    ],
    happy: [
      "不错。这个结果，值一顿庆功宴。",
      "看，运气也是实力的一部分。",
      "很好。金库又厚了一点。",
    ],
    troubled: [
      "啧，亏了。下次把眼睛放亮一点。",
      "别摆出那副表情。金币还能再赚。",
      "失败不是问题，问题是没记住为什么失败。",
    ],
  },
  evelyn: {
    newPlayer: [
      "欢迎。命运把你带到这间破旧的公会，应该不是偶然。",
      "我是伊芙琳。看星星的人，顺便看看账本。",
      "先买接待大厅吧。星象说，今天适合开始。",
    ],
    idle: [
      "今天的星象很平静。适合整理委托，也适合发呆。",
      "你看起来又在犹豫。需要我替你读一读星盘吗？",
      "公会虽然旧，但旧东西通常藏着故事。",
    ],
    lowGold: [
      "金币不够了。星象没有骗我，你确实该省着点。",
      "抽卡之前，先看看设施的回本周期。概率不会替你付账。",
      "贫穷不是命运，是现金流问题。",
    ],
    pullReady: [
      "契约够了。星门那边，有新的星在靠近。",
      "十连？可以。我正好想观察一次命运的分岔。",
      "去吧。我会在这里，替你记下结果。",
    ],
    offline: [
      "你离开的这段时间，星星照常运转，公会也是。",
      "欢迎回来。收益已经结算，星盘也替你记了一笔。",
      "你不在的时候，我看了很久的星。它们没有你有趣。",
    ],
    happy: [
      "哦？命运这次站在你这边。",
      "不错的星象。值得记下来。",
      "看来我的预测，偶尔也会出错。",
    ],
    troubled: [
      "别急。星象乱了，但还没到不可挽回。",
      "失败是观测的一部分。再来一次。",
      "你皱眉的样子，比失败本身更难看。",
    ],
  },
  hoshiori: {
    newPlayer: [
      "欢迎回来，团长。",
      "公会的星图，和昨天不一样。",
      "我先看一遍。看完了再告诉你。",
    ],
    idle: [
      "今天的路线，有一处不对。",
      "你忙你的。我再看一会儿。",
      "星图不是预言，只是记录。",
    ],
    lowGold: [
      "金币不够。先别抽。",
      "设施的回本周期，比卡池稳。",
      "我可以等。公会也能等。",
    ],
    pullReady: [
      "契约够了。",
      "星门后面有变化。",
      "你要抽，我不拦。但先想好。",
    ],
    offline: [
      "你回来得比记录里晚。",
      "公会的灯还亮着。",
      "我把路线重新标了一遍。",
    ],
    happy: [
      "这次的结果，比我预想的好。",
      "我记下来了。",
      "……嗯。可以再开一次门。",
    ],
    troubled: [
      "先停一下。",
      "我不确定原因。但现在的路线不对。",
      "不用急。把记录看完。",
    ],
  },
};

/** 角色专属短事件：好感度 60 解锁，每角色 1 段，不新增战斗/奖励数值。 */
export const CHARACTER_STORIES: Record<string, CharacterStory> = {
  lysia: {
    title: "没有寄出的信",
    threshold: 60,
    paragraphs: [
      "柜台最下面的抽屉卡住了。莉西亚蹲在地上拽了半天，拽出一摞用麻绳捆着的信。信封上没有邮票，收信人一栏写着同一个名字：前任会长。",
      "「你写的？」你问。她伸手想抢回去，被你举高。她踮了两次脚，没够到，只好放弃。「……都是些废话。」",
      "你抽出一封。里面写的是今天的事：新手冒险者把「采药」说成「讨伐」，她纠正了三遍；对方临走前送了她一颗糖，糖纸是金色的。信的最后一句是「柜台第三把椅子腿还是短的，我用纸垫了」。",
      "「为什么不寄？」「他搬去王都了。」她把信收回去，按日期排好，「地址是旧的。」「那还写？」「反正也没人收。」她把信封边角压平，又塞回那一摞里。",
      "她把新写的信放在最上面，麻绳绕了两圈，打了个不太牢的结。抽屉推回去的时候卡了一下，她用膝盖顶了顶，才关上。",
    ],
  },
  noelle: {
    title: "维护记录",
    threshold: 60,
    paragraphs: [
      "炼金工坊的灯亮到很晚。你推门进去，诺艾尔正坐在桌前，往一本硬皮册子上写字。册子封面上写着「维护记录」。",
      "「你在修什么？」「关节。」她抬起左手，让你看手腕内侧的接缝，「上油。每三天一次。」",
      "你翻了翻册子。前面几页是她的关节、记忆核心、门锁检查。后面几页记着别人的事：莉西亚的咖啡放凉了也会喝完；可可的锅底有三处新划痕；菲娜的右靴鞋跟需要重新固定。最新一页是「团长（待观察）」。",
      "「观察我什么？」「你昨天把墨水打翻在账本上，没告诉莉西亚。」她合上册子，「我擦的。」",
      "你答应替她保密。她拿起笔，在「团长（待观察）」后面写：「墨水污渍，已处理。」",
      "她合上册子，笔帽扣好。「还有别的东西要擦吗？」",
      "「暂时没有。」",
      "「那我关灯了。」",
    ],
  },
  coco: {
    title: "第一锅汤",
    threshold: 60,
    paragraphs: [
      "厨房里一股咸味。可可背对着门，端着一只碗，喝一口，皱一下眉，再喝一口。",
      "「新菜？」她差点把碗藏到身后。「试味道！」你伸手接过碗，尝了一口。咸得舌头发麻。",
      "「我把盐当糖了。」她承认得很快，「但食材很贵，不能倒。」",
      "她把汤倒回锅里，加水，加土豆，加昨天剩的面包，又撒了一把不知道什么香料。",
      "开饭的时候，莉西亚喝了两口，去柜台倒了杯水。菲娜把自己碗里的土豆挑出来，又舀了一勺汤。诺艾尔把碗推到可可面前：「底下糊了。」可可拿勺子刮了刮锅底，刮出一层焦黑。",
      "「将就吃。」她说。没人接话，但锅最后空了。",
      "她给自己盛了最后一碗，坐在灶台边吃。你问她好吃吗。她嚼了半天，说：「咸。」然后又吃了一口。",
    ],
  },
  fina: {
    title: "不值钱的东西",
    threshold: 60,
    paragraphs: [
      "菲娜把你带到仓库最里面，从一堆旧木箱底下拖出一个上锁的铁箱。钥匙挂在脖子上，她解了半天才解开。",
      "箱子里没有金币。旧地图、断剑、第一笔佣金的账本、一颗用布包着的牙。",
      "「这些是什么？」「资产。」她答得理直气壮，「以后会升值。」你拿起那颗牙。「龙牙？」「……乳牙。」她顿了一下，「也可能是马牙。记不清了。」",
      "你翻到一枚发黑的铜币。她伸手拿过去，在袖子上擦了擦。「第一笔佣金。」「留着干嘛？」「记账。」「记账用新币不行？」「新的没味道。」她把铜币转了半圈，露出磨损的年份，「那天老板少给了我三枚。我追了他两条街。」",
      "她把铜币塞回你手里。「算你入股。」「多少股？」「看公会值多少钱。」「现在不值钱。」「那就先欠着。」",
      "她锁好箱子，钥匙挂回脖子上。你看见箱底还压着一张旧照片，公会门口站着几个人，菲娜站在最边上，表情很不耐烦。她把照片翻过去，压在账本下面。箱盖合上前，她又把照片往里推了推，免得夹住边角。",
    ],
  },
  evelyn: {
    title: "错误的星图",
    threshold: 60,
    paragraphs: [
      "伊芙琳说明天会下雨。莉西亚把被子晒在院子里，晒了一整天。第二天是大晴天。",
      "「星象只给概率。」伊芙琳端着茶，语气很稳，「不保证结果。」「你昨天说八成。」「八成不是十成。」",
      "你翻开她的观测本。错误的预测没有撕掉，用红笔圈着，旁边写着「偏差原因：未考虑山谷风」。再往前翻，还有「偏差原因：菲娜改路线」。",
      "「为什么不撕？」「撕掉的话，下次还是会算错。」她把本子翻到空白页，红笔在纸上留下一个小点。",
      "下午，菲娜果然迟到了。伊芙琳看了你一眼，什么也没说。菲娜进门时骂骂咧咧，说路上有头牛挡道。伊芙琳在「偏差原因」后面添了一行：「牛。」",
      "她给你倒茶时，杯底碰到桌面，发出一声轻响。你喝了一口，才发现茶已经凉透了。她正忙着把那条「牛」字下面的墨迹擦掉。",
    ],
  },
  hoshiori: {
    title: "没有说完的提醒",
    threshold: 60,
    paragraphs: [
      "远征队出发前，星织在门口站了很久。她没有拦人，只把一张改过的路线图放在桌上。",
      "「这条路线不对。再往前走，会绕回原点。」她说完就退开，像是怕自己多说一句，别人就会把这句话当成命令。",
      "队长看了图，决定改走旧路。原来的路在午后被落石堵住。没人受伤，但委托迟了一天，违约金从账上划走。",
      "晚上，星织把那张路线图收进抽屉，问团长要不要把她调离远征记录。",
      "你说不用。她沉默了一会儿，把明天的路线也标了出来。",
      "「只是标出来。」她补充，「走不走，你们决定。」",
      "她没有说谢谢，也没有笑。只是把桌上的灯往你这边挪了一点。",
    ],
  },
};

/** 抽卡池：SSR 3%、SR 17%、R 80% */
export const GACHA = {
  singleCost: 10,
  tenCost: 100,
  urRate: 0.001,
  ssrRate: 0.01,
  srRate: 0.089,
  ssrSoftPity: 55,
  ssrHardPity: 60,
  urHardPity: 120,
  srSoftPity: 10,
  urShards: 100,
  ssrShards: 60,
  srShards: 20,
  rShards: 10,
} as const;

export interface CharacterStory {
  title: string;
  threshold: number;
  paragraphs: readonly string[];
}

export interface WeeklyGoalTier {
  id: string;
  label: string;
  threshold: number;
  gold: number;
  contracts: number;
  starlight: number;
}

/** 全服周目标阶段奖励：S1 初期按当前活跃规模设为 300 / 700 / 1,200。 */
export const WEEKLY_GOAL_TIERS: readonly WeeklyGoalTier[] = [
  { id: "spark", label: "星火", threshold: 300, gold: 200, contracts: 2, starlight: 2 },
  { id: "tide", label: "星潮", threshold: 700, gold: 300, contracts: 3, starlight: 3 },
  { id: "sea", label: "星海", threshold: 1200, gold: 500, contracts: 5, starlight: 5 },
];

/** 个人周目标：让少量玩家也有可完成的短期目标，独立于全服目标。 */
export const PERSONAL_WEEKLY_TIERS: readonly WeeklyGoalTier[] = [
  { id: "personal-300", label: "活跃 I", threshold: 300, gold: 100, contracts: 1, starlight: 0 },
  { id: "personal-900", label: "活跃 II", threshold: 900, gold: 200, contracts: 2, starlight: 1 },
  { id: "personal-1800", label: "活跃 III", threshold: 1800, gold: 300, contracts: 3, starlight: 2 },
];

export type BannerId = "standard" | "limited-ur";

export interface BannerDef {
  id: BannerId;
  name: string;
  subtitle: string;
  description: string;
  currency: "contract" | "starlight";
  costSingle: number;
  costTen: number;
  /** 卡池封面/主打角色；不填则按 up 或常驻默认角色 */
  featuredCharacterId?: string;
  /** 宽幅卡池封面；不填则用 featuredCharacter 的卡面 */
  bannerArt?: string;
  /** 是否允许 UR；只有限定 UR 池为 true */
  allowUR?: boolean;
  /** 保底必定命中的 UP 角色；非保底时有 50% 概率歪到池内其他角色 */
  up?: {
    urId?: string;
    ssrId?: string;
  };
  /** 池内角色；留空表示按稀有度使用全部角色 */
  urPool: string[];
  ssrPool: string[];
  srPool: string[];
  /** 限定池结束文案；常驻池留空 */
  period?: string;
  /** 限定池结束时间（ISO）；到时间后只读，不消耗货币 */
  endsAt?: string;
}

export function bannerIsEnded(banner: BannerDef, now: number): boolean {
  return Boolean(banner.endsAt && now >= Date.parse(banner.endsAt));
}

const STANDARD_UR: string[] = [];
const STANDARD_SSR = ["fina", "evelyn"];
const STANDARD_SR = ["lysia", "noelle", "coco"];

export const BANNERS: readonly BannerDef[] = [
  {
    id: "standard",
    name: "星降的契约",
    subtitle: "常驻招募",
    description:
      "所有常驻角色都在这里。SSR 不分限定；常驻池不出 UR，UR 仅在限定 UR 池获取。招募契约可从每日登录、每日委托和图鉴奖励获得。",
    currency: "contract",
    costSingle: GACHA.singleCost,
    costTen: GACHA.tenCost,
    featuredCharacterId: "fina",
    bannerArt: "/art/fina/fina-banner.webp",
    allowUR: false,
    urPool: STANDARD_UR,
    ssrPool: STANDARD_SSR,
    srPool: STANDARD_SR,
  },
  {
    id: "limited-ur",
    name: "星海邂逅",
    subtitle: "限定 UR · 星织",
    description:
      "限定 UR 星织登场。活动期间 UR 命中时必定为星织，限定 UR 保底与常驻池独立；活动结束后限定池下架，星织不进入常驻池。",
    currency: "starlight",
    costSingle: GACHA.singleCost,
    costTen: GACHA.tenCost,
    featuredCharacterId: "hoshiori",
    allowUR: true,
    up: { urId: "hoshiori" },
    urPool: ["hoshiori"],
    ssrPool: STANDARD_SSR,
    srPool: STANDARD_SR,
    period: "限定 UR · 3 周",
    endsAt: "2027-01-18T23:59:59.000Z",
  },
];

export const BANNER_BY_ID = new Map(
  BANNERS.map((banner) => [banner.id, banner]),
);

export const MONSTER_MILESTONES = [
  { count: 5, gold: 100, contracts: 1 },
  { count: 10, gold: 200, contracts: 1 },
  { count: 15, gold: 350, contracts: 2 },
  { count: 21, gold: 500, contracts: 2 },
] as const;


export interface EventStoryChapter {
  id: string;
  title: string;
  paragraphs: string[];
}

export interface EventStory {
  id: string;
  bannerId: BannerId;
  characterId: string;
  title: string;
  subtitle: string;
  chapters: EventStoryChapter[];
  reward: {
    gold: number;
    starlight?: number;
  };
}

export const EVENT_STORIES: Record<string, EventStory> = {
  "hoshiori-banner": {
    id: "hoshiori-banner",
    bannerId: "limited-ur",
    characterId: "hoshiori",
    title: "星海的彼端",
    subtitle: "星织限定剧情",
    chapters: [
      {
        id: "hoshiori-banner-01",
        title: "落在屋顶的星",
        paragraphs: [
          "夜里，公会大厅只剩柜台上的一盏灯。你上来关窗，看见星织站在屋顶的瓦片上。",
          "她面前悬着一颗很小的星，只有拇指大，光很弱。她伸出食指，指尖碰到星面的那一刻，星壳裂开一条细缝。缝里没有火，只有一线冰蓝的光。",
          "你看见一个不该出现在屋顶的画面：一颗巨大的蓝色行星，表面裂开，碎屑浮在真空中。画面只持续了一瞬，像有人在灯罩里划了一根火柴。",
          "“别看太久。”星织收回手，“它只是告诉我，有一条线要断了。”",
          "“哪条线？”",
          "“还没确认。”她把那颗小星收进袖口，“确认了再说。”",
        ],
      },
      {
        id: "hoshiori-banner-02",
        title: "改道",
        paragraphs: [
          "第二天早上，菲娜把远征队的路线图拍在柜台上。新路线能省半天，客户催得急。",
          "星织站在门口，手里捏着一张改过的图。她没有拦人，只把图放在桌上。",
          "“这条路线不对。再往前走，会绕回原点。”",
          "菲娜皱眉：“你确定？”",
          "“不确定。”星织说，“但先看一下。”",
          "你拿起图。旧路远，要绕一段山脊；新路近，穿过一条干涸的河床。星织在图上的河床位置画了一个很小的叉。",
          "你让菲娜改走旧路。菲娜骂了一句“耽误事”，还是带队出发了。",
          "午后，巡路的人回来说，河床那边落了石，整条路被堵死。远征队没事，只是晚了一天。",
        ],
      },
      {
        id: "hoshiori-banner-03",
        title: "违约金",
        paragraphs: [
          "客户取消了委托。违约金从账上划走，数字不大，但足够让这个月的招募契约少一轮。",
          "菲娜回来时脸很黑：“早知道就不该听一句‘不确定’。”",
          "莉西亚想打圆场，被菲娜瞪了一眼。星织站在柜台边，等她把话说完，才开口：",
          "“是我判断错了。我可以不参与远征记录。”",
          "“你判断错什么了？”你问。",
          "“我没有确认石会落。”她说，“我只看到线在弯。弯了，不代表一定会断。”",
          "“那你为什么说？”",
          "“因为你们要出发了。”她看着你，“我可以等确认，但你们不能等。”",
          "你沉默了一会儿。大厅里只有账本翻页的声音。",
          "“你留下。”你说，“不是因为你的判断永远对。是因为你会把判断说出来，让我们自己选。”",
          "星织没有立刻回答。她把那张路线图折好，放回柜台，像放一件很容易碎的餐具。",
        ],
      },
      {
        id: "hoshiori-banner-04",
        title: "星丝",
        paragraphs: [
          "夜里，她又上了屋顶。你找到她时，她正把一根冰蓝的细线绕在指间。线的另一头连着那颗小星，星壳上的裂缝还在。",
          "“它还在裂。”你说。",
          "“嗯。”她把线拉直，“我昨晚看见的，是它最后会变成的样子。不是现在。”",
          "“所以你真的能看见未来？”",
          "“不是未来。”她纠正，“是很多条线同时弯向哪里。线会被人碰，会被雨打，会被你们改道。看见，不等于能决定。”",
          "她把线递给你。线很轻，像一根被风吹直的头发。",
          "“我没有预测未来。我只是看到了变化。”",
          "你握住那根线。它没有断，只是在你掌心弯了一点。",
          "“那以后呢？”你问。",
          "“以后我会先说。”她说，“说不确定也可以。你们自己选。”",
          "“你会留下？”",
          "“我想再留一会儿。”她看着那颗小星，“还有一条线没有接好。”",
        ],
      },
      {
        id: "hoshiori-banner-05",
        title: "明天的路线",
        paragraphs: [
          "第二天，柜台上多了一张新的路线图。旧路、新路、河床、山脊，都用很细的线标了出来。旁边压着一张小纸条：",
          "“明天的路线，我也标好了。走不走，你们决定。”",
          "星织站在窗边，听见你下楼，才回过头。",
          "“你回来得比记录里晚。”她说。",
          "“路上耽搁了。”",
          "“嗯。”她把灯往你这边挪了一点，“先看记录。看完再决定。”",
          "窗外，那颗小星还挂在屋檐上。裂缝没有消失，但光比昨晚稳了一点。",
        ],
      },
    ],
    reward: { gold: 100, starlight: 2 },
  },
};

export const EVENT_STORY_BY_BANNER: Record<string, EventStory> = Object.fromEntries(
  Object.values(EVENT_STORIES).map((story) => [story.bannerId, story]),
);

export type MonsterFamily = "forest" | "elemental" | "stone" | "sky" | "star";

export const FAMILY_LABEL: Record<MonsterFamily, string> = {
  forest: "森林系",
  elemental: "元素系",
  stone: "岩石系",
  sky: "飞行系",
  star: "星辰系",
};

export const MONSTER_FAMILY: Record<string, MonsterFamily> = {
  aru: "forest",
  ember: "elemental",
  frosttail: "elemental",
  sparkbeak: "elemental",
  shellrock: "stone",
  moonshadow: "star",
  mochi: "star",
  mushy: "forest",
  windbell: "sky",
  crystalhorn: "forest",
  boo: "star",
  gear: "stone",
  sandsand: "stone",
  snowball: "forest",
  viney: "forest",
  stardust: "star",
  hoot: "sky",
  bubble: "elemental",
  flamepuff: "elemental",
  copperbell: "stone",
  paperkite: "sky",
};

export interface ExpeditionLocation {
  id: string;
  name: string;
  description: string;
  durationHours: number;
  families: MonsterFamily[];
  roleTargets: PostTarget[];
  materialId: string;
  materialName: string;
  medalBase: number;
  starlightBase: number;
}

export const EXPEDITION_LOCATIONS: readonly ExpeditionLocation[] = [
  {
    id: "forest",
    name: "星辉森林",
    description: "林间有会发光的树液。森林系魔兽能闻到安全的路。",
    durationHours: 4,
    families: ["forest"],
    roleTargets: ["alchemy", "research"],
    materialId: "starlight-wood",
    materialName: "星辉木料",
    medalBase: 8,
    starlightBase: 0,
  },
  {
    id: "ruins",
    name: "遗忘遗迹",
    description: "埋在边境地下的旧公会。岩石系魔兽擅长清理塌方。",
    durationHours: 6,
    families: ["stone"],
    roleTargets: ["expedition", "guard"],
    materialId: "ancient-gear",
    materialName: "远古齿轮",
    medalBase: 10,
    starlightBase: 0,
  },
  {
    id: "sky",
    name: "浮空群岛",
    description: "云层之上的星砂矿脉。飞行与星辰系魔兽能稳定航线。",
    durationHours: 8,
    families: ["sky", "star"],
    roleTargets: ["starlight", "research"],
    materialId: "star-sand",
    materialName: "星砂",
    medalBase: 12,
    starlightBase: 2,
  },
];

export const EXPEDITION = {
  baseFit: 30,
  roleMatchBonus: 15,
  familyMatchBonus: 12,
  sameFamilyBonus: 8,
  bothMatchBonus: 10,
  maxFit: 100,
  goldDailyHours: 2,
  goldPerRunHours: 1,
  starlightWeeklyCap: 30,
  exchangeContractCost: 50,
  exchangeContractAmount: 10,
  exchangeContractWeekly: 3,
  exchangeStarlightCost: 100,
  exchangeStarlightAmount: 10,
  exchangeStarlightWeekly: 2,
} as const;

export const EXPEDITION_CHARACTER_BONUS: Record<string, number> = {
  evelyn: 15,
  coco: 5,
};

/**
 * 付费远征「星海委托」：金币开启、固定时长、固定徽记。
 * 1% 彩蛋留到第二版；MVP 只保证 12 徽记保底兑换。
 */
/** 每个版本的活动窗口；进行中的委托按开始时间归属版本，不依赖存档新字段。 */
export const PAID_EXPEDITION_VERSIONS = [
  {
    version: "S1",
    startsAt: "2026-12-13T00:00:00.000Z",
    endsAt: "2027-01-18T23:59:59.000Z",
  },
] as const;

const CURRENT_PAID_VERSION =
  PAID_EXPEDITION_VERSIONS[PAID_EXPEDITION_VERSIONS.length - 1];

export const PAID_EXPEDITION = {
  id: "star-sea-commission",
  name: "星海委托",
  description:
    "以公会金币向星海商路支付委托费，两小时后带回星海徽记。徽记可在本期收藏册兑换限定纪念品。",
  version: CURRENT_PAID_VERSION.version,
  startsAt: CURRENT_PAID_VERSION.startsAt,
  endsAt: CURRENT_PAID_VERSION.endsAt,
  costGold: 20_000,
  durationHours: 2,
  tokensPerRun: 3,
  exchangeCost: 12,
} as const;

export interface PaidCollectibleDef {
  id: string;
  name: string;
  description: string;
  version: string;
  art: string;
}

/** 每版本的核心收藏品；无属性，只用于收藏与展示。 */
export const PAID_COLLECTIBLES: readonly PaidCollectibleDef[] = [
  {
    id: "star-bridge-echo",
    name: "星桥残响",
    description:
      "星桥合拢时落下的光屑，收在小小的玻璃瓶里。没有属性，只属于这个版本。",
    version: "S1",
    art: "/art/items/star-bridge-echo.webp",
  },
  {
    id: "star-sea-stamp",
    name: "星海邮戳",
    description:
      "商路尽头寄回的一枚旧邮戳，背面写着「下次也来看看」。没有属性，只做纪念。",
    version: "S1",
    art: "/art/items/star-sea-stamp.webp",
  },
];

export function paidCollectiblesForVersion(
  version: string,
): readonly PaidCollectibleDef[] {
  return PAID_COLLECTIBLES.filter((entry) => entry.version === version);
}

export function isPaidExpeditionOpen(now: number): boolean {
  return (
    now >= Date.parse(PAID_EXPEDITION.startsAt) &&
    now < Date.parse(PAID_EXPEDITION.endsAt)
  );
}

/** 按开始时间找到委托所属版本；未知开始时间回退到当前版本，保护旧存档。 */
export function paidExpeditionVersionAt(startedAt: number) {
  return (
    PAID_EXPEDITION_VERSIONS.find(
      (entry) =>
        startedAt >= Date.parse(entry.startsAt) &&
        startedAt < Date.parse(entry.endsAt),
    ) ?? CURRENT_PAID_VERSION
  );
}

export const MONSTER_EVOLUTION = {
  maxStage: 3,
  shardCosts: [10, 20, 30],
  materialCosts: [
    { id: "starlight-wood", amount: 5 },
    { id: "ancient-gear", amount: 5 },
    { id: "star-sand", amount: 5 },
  ],
  postBonusPerStage: 0.01,
  expeditionFitPerStage: 2,
} as const;

export function bannerCharacters(
  banner: BannerDef,
  rarity: Rarity,
): readonly string[] {
  if (rarity === "UR") return banner.urPool;
  if (rarity === "SSR") return banner.ssrPool;
  if (rarity === "SR") return banner.srPool;
  return CHARACTERS.filter((character) => character.rarity === "R").map(
    (character) => character.id,
  );
}

// 角色专属剧情数据独立成文件，避免 content.ts 继续膨胀。
export * from "./story-arcs";
