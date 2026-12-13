// src/content.ts
var DAILY_TASKS = [
  {
    id: "click",
    label: "\u6574\u7406\u4E00\u6B21\u59D4\u6258",
    target: 1,
    rewardGold: 30,
    rewardContracts: 1
  },
  {
    id: "buy",
    label: "\u8D2D\u7F6E\u4E00\u4EF6\u516C\u4F1A\u7269\u54C1",
    target: 1,
    rewardGold: 40,
    rewardContracts: 1
  },
  {
    id: "upgrade",
    label: "\u5F3A\u5316\u4E00\u6B21\u8BBE\u65BD",
    target: 1,
    rewardGold: 40,
    rewardContracts: 1
  },
  {
    id: "pull",
    label: "\u62DB\u52DF\u4E00\u6B21",
    target: 1,
    rewardGold: 50,
    rewardContracts: 1
  },
  {
    id: "equip",
    label: "\u5B89\u6392\u4E00\u6B21\u5C97\u4F4D",
    target: 1,
    rewardGold: 30,
    rewardContracts: 1
  }
];
var ITEMS = [
  // 8 件设施：价格 1.6 倍递增；产出/小时 12→480
  {
    id: "hall",
    name: "\u63A5\u5F85\u5927\u5385",
    type: "facility",
    price: 100,
    unlockAt: 0,
    baseRatePerHour: 36,
    maxLevel: 16,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u516C\u4F1A\u552F\u4E00\u8FD8\u50CF\u6837\u7684\u623F\u95F4\u3002\u95E8\u53E3\u6302\u7740\u6389\u6F06\u7684\u62DB\u724C\uFF0C\u8389\u897F\u4E9A\u6BCF\u5929\u64E6\u4E00\u904D\u3002",
    effectLabel: "\u57FA\u7840\u59D4\u6258\u6536\u76CA"
  },
  {
    id: "board",
    name: "\u59D4\u6258\u516C\u544A\u677F",
    type: "facility",
    price: 180,
    unlockAt: 50,
    baseRatePerHour: 72,
    maxLevel: 16,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u9489\u6EE1\u59D4\u6258\u5355\u7684\u6728\u677F\u3002\u5192\u9669\u8005\u8DEF\u8FC7\u65F6\u4F1A\u505C\u4E0B\u6765\u591A\u770B\u4E24\u773C\u3002",
    effectLabel: "\u59D4\u6258\u6536\u76CA"
  },
  {
    id: "dorm",
    name: "\u5192\u9669\u8005\u5BBF\u820D",
    type: "facility",
    price: 320,
    unlockAt: 100,
    baseRatePerHour: 126,
    maxLevel: 14,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u7ED9\u5E38\u9A7B\u5192\u9669\u8005\u7684\u5E8A\u4F4D\u3002\u5473\u9053\u590D\u6742\uFF0C\u4F46\u6CA1\u4EBA\u62B1\u6028\u3002",
    effectLabel: "\u59D4\u6258\u6536\u76CA"
  },
  {
    id: "warehouse",
    name: "\u7269\u8D44\u4ED3\u5E93",
    type: "facility",
    price: 560,
    unlockAt: 200,
    baseRatePerHour: 216,
    maxLevel: 14,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u5806\u6EE1\u8865\u7ED9\u548C\u6CA1\u4EBA\u8BA4\u9886\u7684\u7EAA\u5FF5\u54C1\u3002\u76D8\u70B9\u4E00\u6B21\u8981\u534A\u5929\u3002",
    effectLabel: "\u59D4\u6258\u6536\u76CA"
  },
  {
    id: "alchemy",
    name: "\u70BC\u91D1\u5DE5\u574A",
    type: "facility",
    price: 950,
    unlockAt: 500,
    baseRatePerHour: 360,
    maxLevel: 12,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u71AC\u836F\u3001\u9274\u5B9A\u3001\u5076\u5C14\u7206\u70B8\u3002\u8BFA\u827E\u5C14\u6765\u4E86\u4EE5\u540E\u4E8B\u6545\u5C11\u4E86\u5F88\u591A\u3002",
    effectLabel: "\u70BC\u91D1\u6536\u76CA"
  },
  {
    id: "lab",
    name: "\u9B54\u6CD5\u7814\u7A76\u5BA4",
    type: "facility",
    price: 1600,
    unlockAt: 1e3,
    baseRatePerHour: 585,
    maxLevel: 12,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u7814\u7A76\u4F20\u9001\u3001\u5C01\u5370\u548C\u516C\u4F1A\u8D26\u672C\u4E3A\u4EC0\u4E48\u6C38\u8FDC\u5BF9\u4E0D\u4E0A\u3002",
    effectLabel: "\u7814\u7A76\u6536\u76CA"
  },
  {
    id: "training",
    name: "\u8BAD\u7EC3\u573A",
    type: "facility",
    price: 2700,
    unlockAt: 2e3,
    baseRatePerHour: 930,
    maxLevel: 10,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u6728\u6869\u6362\u4E86\u4E00\u832C\u53C8\u4E00\u832C\u3002\u83F2\u5A1C\u5076\u5C14\u6765\u6D3B\u52A8\u7B4B\u9AA8\u3002",
    effectLabel: "\u8FDC\u5F81\u6536\u76CA"
  },
  {
    id: "restaurant",
    name: "\u5192\u9669\u8005\u9910\u5385",
    type: "facility",
    price: 4500,
    unlockAt: 3e3,
    baseRatePerHour: 1440,
    maxLevel: 10,
    upgradeCostFactor: 1.65,
    rateGrowthFactor: 1.25,
    description: "\u516C\u4F1A\u7684\u7075\u9B42\u3002\u70ED\u6C64\u548C\u9762\u5305\u80FD\u8BA9\u5192\u9669\u8005\u5FD8\u8BB0\u6B20\u6B3E\u3002",
    effectLabel: "\u8FDC\u5F81\u6536\u76CA"
  },
  // 4 件经营道具：永久小幅加成
  {
    id: "compass",
    name: "\u9B54\u6CD5\u7F57\u76D8",
    type: "tool",
    price: 88e3,
    unlockAt: 72e3,
    globalBonus: 0.04,
    description: "\u6307\u9488\u4E0D\u6307\u5317\uFF0C\u53EA\u6307\u5411\u6709\u7A00\u6709\u6750\u6599\u7684\u5730\u65B9\u3002",
    effectLabel: "\u5168\u5C40\u91D1\u5E01 +4%"
  },
  {
    id: "backpack",
    name: "\u8FDC\u5F81\u80CC\u5305",
    type: "tool",
    price: 168e3,
    unlockAt: 14e4,
    globalBonus: 0.02,
    description: "\u88C5\u5F97\u4E0B\u4E09\u5929\u5E72\u7CAE\u548C\u4E00\u5806\u6CA1\u4EBA\u8BA4\u9886\u7684\u7EAA\u5FF5\u54C1\u3002",
    effectLabel: "\u5168\u5C40\u91D1\u5E01 +2%"
  },
  {
    id: "auto-book",
    name: "\u81EA\u52A8\u6574\u7406\u9B54\u6CD5\u4E66",
    type: "tool",
    price: 32e4,
    unlockAt: 27e4,
    globalBonus: 0.04,
    description: "\u4F1A\u81EA\u5DF1\u5206\u7C7B\u59D4\u6258\u5355\u7684\u9B54\u6CD5\u4E66\uFF0C\u5076\u5C14\u628A\u60C5\u4E66\u5F52\u8FDB\u5371\u9669\u59D4\u6258\u3002",
    effectLabel: "\u5168\u5C40\u91D1\u5E01 +4%"
  },
  {
    id: "watch",
    name: "\u5192\u9669\u8005\u6000\u8868",
    type: "tool",
    price: 62e4,
    unlockAt: 54e4,
    offlineCapBonus: 1.5 * 60 * 60,
    description: "\u8BA9\u65F6\u95F4\u5728\u516C\u4F1A\u91CC\u8D70\u5F97\u6162\u4E00\u70B9\u2014\u2014\u81F3\u5C11\u8389\u897F\u4E9A\u662F\u8FD9\u4E48\u8BF4\u7684\u3002",
    effectLabel: "\u79BB\u7EBF\u4E0A\u9650 +1.5h"
  },
  // 2 件遗物
  {
    id: "badge",
    name: "\u521D\u4EE3\u516C\u4F1A\u5FBD\u7AE0",
    type: "relic",
    price: 12e5,
    unlockAt: 105e4,
    globalBonus: 0.04,
    description: "\u7B2C\u4E00\u4EFB\u4F1A\u957F\u7559\u4E0B\u7684\u5FBD\u7AE0\uFF0C\u80CC\u9762\u523B\u7740\u5DF2\u7ECF\u6A21\u7CCA\u7684\u540D\u5B57\u3002",
    effectLabel: "\u5168\u5C40\u91D1\u5E01 +4%"
  },
  {
    id: "hourglass",
    name: "\u65F6\u4E4B\u6C99\u6F0F",
    type: "relic",
    price: 24e5,
    unlockAt: 21e5,
    offlineCapBonus: 1.5 * 60 * 60,
    description: "\u6C99\u5B50\u5012\u6D41\u7684\u65F6\u5019\uFF0C\u516C\u4F1A\u7684\u65F6\u95F4\u4E5F\u4F1A\u591A\u7559\u4E00\u4F1A\u513F\u3002",
    effectLabel: "\u79BB\u7EBF\u4E0A\u9650 +1.5h"
  }
];
var ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
var TYPE_LABEL = {
  facility: "\u516C\u4F1A\u8BBE\u65BD",
  tool: "\u5192\u9669\u9053\u5177",
  relic: "\u516C\u4F1A\u9057\u7269"
};
function monster(id, name, title, race, personality, facilities, bonus, globalBonus, unique) {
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
      facilities
    },
    unique,
    art: { stage: avatar, main: avatar, avatar, card: avatar }
  };
}
var CHARACTERS = [
  {
    id: "lysia",
    name: "\u8389\u897F\u4E9A",
    title: "\u516C\u4F1A\u7684\u6668\u5149",
    rarity: "SR",
    race: "\u68EE\u6797\u7CBE\u7075",
    personality: "\u5143\u6C14\u3001\u8BA4\u771F\u3001\u5076\u5C14\u5192\u5931\uFF0C\u6709\u8D23\u4EFB\u5FC3",
    globalBonus: 0.08,
    post: {
      id: "reception",
      name: "\u516C\u4F1A\u63A5\u5F85",
      target: "reception",
      bonus: 0.12,
      facilities: ["hall", "board"]
    },
    unique: "\u6BCF\u65E5\u9996\u6B21\u5B8C\u6210\u59D4\u6258\uFF0C\u989D\u5916\u83B7\u5F97\u5C11\u91CF\u91D1\u5E01\u3002",
    art: {
      stage: "/art/lysia/lysia-stage.webp?v=nai1",
      main: "/art/lysia/lysia-main.webp?v=nai1",
      avatar: "/art/lysia/lysia-avatar.webp?v=nai1",
      card: "/art/lysia/lysia-card.webp?v=nai1",
      cardThumb: "/art/lysia/lysia-card-thumb.webp?v=nai1",
      expressions: {
        happy: "/art/lysia/lysia-happy.webp?v=nai1",
        troubled: "/art/lysia/lysia-troubled.webp?v=nai1",
        surprised: "/art/lysia/lysia-surprised.webp?v=nai1"
      }
    }
  },
  {
    id: "noelle",
    name: "\u8BFA\u827E\u5C14",
    title: "\u79D8\u94F6\u4EBA\u5076",
    rarity: "SR",
    race: "\u9B54\u6CD5\u4EBA\u5076",
    personality: "\u51B7\u9759\u3001\u7406\u6027\u3001\u8BED\u8A00\u7B80\u6D01\uFF0C\u9010\u6E10\u7406\u89E3\u4EBA\u7C7B\u60C5\u611F",
    globalBonus: 0.05,
    post: {
      id: "alchemy",
      name: "\u70BC\u91D1\u7814\u7A76",
      target: "alchemy",
      bonus: 0.15,
      facilities: ["alchemy", "lab"]
    },
    unique: "\u8BBE\u65BD\u5347\u7EA7\u91D1\u5E01\u6D88\u8017 -5%\u3002",
    art: {
      stage: "/art/noelle/noelle-stage.webp?v=nai1",
      main: "/art/noelle/noelle-main.webp?v=nai1",
      avatar: "/art/noelle/noelle-avatar.webp?v=nai1",
      card: "/art/noelle/noelle-card.webp?v=nai1",
      cardThumb: "/art/noelle/noelle-card-thumb.webp?v=nai1"
    }
  },
  {
    id: "fina",
    name: "\u83F2\u5A1C",
    title: "\u8D64\u9F99\u4E4B\u88D4",
    rarity: "SSR",
    race: "\u9F99\u65CF",
    personality: "\u81EA\u4FE1\u3001\u8D2A\u8D22\u3001\u597D\u5947\u5FC3\u65FA\u76DB",
    globalBonus: 0.1,
    post: {
      id: "expedition",
      name: "\u8FDC\u5F81\u961F\u957F",
      target: "expedition",
      bonus: 0.2,
      facilities: ["training", "restaurant"]
    },
    unique: "\u6BCF\u65E5\u7B2C\u4E00\u6B21\u7A00\u6709\u59D4\u6258\u989D\u5916\u83B7\u5F97\u5956\u52B1\u3002",
    art: {
      stage: "/art/fina/fina-stage.webp?v=nai1",
      main: "/art/fina/fina-main.webp?v=nai1",
      avatar: "/art/fina/fina-avatar.webp?v=nai1",
      card: "/art/fina/fina-card.webp?v=nai1",
      cardThumb: "/art/fina/fina-card-thumb.webp?v=nai1"
    }
  },
  {
    id: "aru",
    name: "\u963F\u9C81",
    title: "\u516C\u4F1A\u770B\u95E8\u9B54\u517D",
    rarity: "R",
    race: "\u5F71\u72FC\u5E7C\u5D3D",
    personality: "\u5FE0\u8BDA\u3001\u8D2A\u5403\u3001\u6709\u70B9\u80C6\u5C0F",
    globalBonus: 0.02,
    post: {
      id: "guard",
      name: "\u770B\u95E8\u5DE1\u903B",
      target: "guard",
      bonus: 0.05,
      facilities: ["hall", "board"]
    },
    unique: "\u6BCF\u65E5\u9996\u6B21\u6574\u7406\u59D4\u6258\u989D\u5916\u83B7\u5F97\u5C11\u91CF\u91D1\u5E01\u3002",
    art: {
      stage: "/art/aru/aru-stage.webp",
      main: "/art/aru/aru-main.webp",
      avatar: "/art/aru/aru-avatar.webp",
      card: "/art/aru/aru-main.webp"
    }
  },
  monster("ember", "\u5C0F\u7130", "\u6696\u7089\u770B\u5B88", "\u706B\u8725\u8734", "\u6D3B\u6CFC\u3001\u8D2A\u5403\u3001\u6015\u6C34", ["alchemy", "restaurant"], 0.04, 0.01, "\u70BC\u91D1\u5DE5\u574A\u91CC\u7684\u6696\u7089\u7531\u5B83\u5B88\u7740\u3002"),
  monster("frosttail", "\u51B0\u5C3E", "\u51B0\u971C\u5DE1\u903B", "\u51B0\u72D0", "\u5B89\u9759\u3001\u6015\u70ED\u3001\u559C\u6B22\u96EA", ["lab", "warehouse"], 0.04, 0.01, "\u4F1A\u5728\u9B54\u6CD5\u7814\u7A76\u5BA4\u95E8\u53E3\u8DB4\u7740\u964D\u6E29\u3002"),
  monster("sparkbeak", "\u96F7\u557E", "\u5C4B\u9876\u8B66\u6212", "\u96F7\u9E1F\u96CF", "\u597D\u5947\u3001\u6025\u8E81\u3001\u7231\u53EB", ["training", "board"], 0.04, 0.01, "\u4E00\u6709\u52A8\u9759\u5C31\u98DE\u5230\u5C4B\u9876\u4E0A\u53EB\u3002"),
  monster("shellrock", "\u5CA9\u58F3", "\u4ED3\u5E93\u642C\u8FD0", "\u5CA9\u9F9F", "\u6162\u541E\u541E\u3001\u53EF\u9760\u3001\u7231\u5403\u77F3\u5934", ["warehouse", "hall"], 0.05, 0.01, "\u642C\u7BB1\u5B50\u5F88\u6162\uFF0C\u4F46\u4ECE\u4E0D\u6454\u4E1C\u897F\u3002"),
  monster("moonshadow", "\u6708\u5F71", "\u591C\u95F4\u5B88\u536B", "\u5F71\u732B", "\u9AD8\u51B7\u3001\u7C98\u4EBA\u3001\u663C\u4F0F\u591C\u51FA", ["hall", "board"], 0.04, 0.02, "\u591C\u91CC\u4F1A\u6084\u6084\u8E72\u5728\u67DC\u53F0\u8FB9\u3002"),
  monster("mochi", "\u56E2\u5B50", "\u8BD5\u5403\u5458", "\u53F2\u83B1\u59C6", "\u8F6F\u7CEF\u3001\u8D2A\u5403\u3001\u4E50\u89C2", ["restaurant", "alchemy"], 0.04, 0.01, "\u65B0\u83DC\u7684\u7B2C\u4E00\u53E3\u6C38\u8FDC\u662F\u5B83\u5C1D\u3002"),
  monster("mushy", "\u8611\u83C7\u83C7", "\u836F\u6750\u91C7\u96C6", "\u8611\u83C7\u7CBE", "\u8FF7\u7CCA\u3001\u6E29\u548C\u3001\u6015\u5149", ["alchemy", "restaurant"], 0.04, 0.01, "\u603B\u628A\u836F\u6750\u548C\u5348\u9910\u653E\u9519\u7BEE\u5B50\u3002"),
  monster("windbell", "\u98CE\u94C3", "\u4FE1\u4F7F", "\u98CE\u7CBE\u7075", "\u8F7B\u5FEB\u3001\u8BDD\u591A\u3001\u5750\u4E0D\u4F4F", ["board", "training"], 0.04, 0.01, "\u8DD1\u5F97\u6BD4\u59D4\u6258\u5355\u8FD8\u5FEB\u3002"),
  monster("crystalhorn", "\u6676\u89D2", "\u7167\u660E\u5458", "\u6C34\u6676\u9E7F", "\u4F18\u96C5\u3001\u80C6\u5C0F\u3001\u559C\u6B22\u5149", ["lab", "hall"], 0.04, 0.01, "\u89D2\u4E0A\u7684\u5149\u4F1A\u968F\u7740\u5FC3\u60C5\u53D8\u8272\u3002"),
  monster("boo", "\u5C0F\u5E7D\u7075", "\u591C\u5DE1", "\u5E7D\u7075", "\u5BB3\u7F9E\u3001\u7231\u6076\u4F5C\u5267\u3001\u6015\u751F", ["lab", "hall"], 0.03, 0.02, "\u53EA\u5728\u6CA1\u4EBA\u7684\u65F6\u5019\u5E2E\u5FD9\u6574\u7406\u4E66\u3002"),
  monster("gear", "\u9F7F\u8F6E", "\u8BBE\u65BD\u7EF4\u4FEE", "\u673A\u68B0\u72AC", "\u5FE0\u8BDA\u3001\u5B88\u89C4\u77E9\u3001\u4E0D\u4F1A\u7D2F", ["training", "warehouse"], 0.04, 0.01, "\u6BCF\u5929\u51C6\u70B9\u5DE1\u903B\u4E09\u6B21\uFF0C\u4E00\u6B21\u4E0D\u5DEE\u3002"),
  monster("sandsand", "\u6C99\u6C99", "\u5BFB\u8DEF\u5458", "\u6C99\u6F20\u72D0", "\u7CBE\u660E\u3001\u7231\u85CF\u4E1C\u897F\u3001\u6015\u6C34", ["training", "restaurant"], 0.04, 0.01, "\u77E5\u9053\u8FB9\u5883\u6BCF\u4E00\u6761\u8FD1\u8DEF\u3002"),
  monster("snowball", "\u96EA\u7403", "\u4ED3\u5E93\u4FDD\u6696", "\u96EA\u8C82", "\u6D3B\u6CFC\u3001\u6015\u51B7\u3001\u7231\u94BB\u7BB1\u5B50", ["warehouse", "dorm"], 0.04, 0.01, "\u51AC\u5929\u4F1A\u94BB\u8FDB\u50A8\u7269\u67DC\u91CC\u7761\u89C9\u3002"),
  monster("viney", "\u85E4\u8513", "\u56ED\u827A", "\u85E4\u8513\u602A", "\u5B89\u9759\u3001\u62A4\u77ED\u3001\u559C\u6B22\u6652\u592A\u9633", ["restaurant", "dorm"], 0.03, 0.01, "\u628A\u9910\u5385\u7A97\u53F0\u79CD\u6EE1\u4E86\u5C0F\u7EFF\u82BD\u3002"),
  monster("stardust", "\u661F\u5C18", "\u8BB8\u613F", "\u661F\u5C18\u9F99", "\u68A6\u5E7B\u3001\u5065\u5FD8\u3001\u559C\u6B22\u661F\u661F", ["hall", "board", "dorm", "warehouse", "alchemy", "lab", "training", "restaurant"], 0.02, 0.02, "\u5076\u5C14\u4F1A\u4ECE\u9CDE\u7247\u91CC\u6389\u51FA\u5C0F\u661F\u661F\u3002"),
  monster("hoot", "\u5495\u5495", "\u6863\u6848\u7BA1\u7406", "\u732B\u5934\u9E70", "\u535A\u5B66\u3001\u56F0\u5026\u3001\u591C\u91CC\u7CBE\u795E", ["board", "lab"], 0.04, 0.01, "\u8BB0\u5F97\u6240\u6709\u59D4\u6258\uFF0C\u5374\u8BB0\u4E0D\u4F4F\u65E9\u996D\u3002"),
  monster("bubble", "\u6CE1\u6CE1", "\u6E05\u6D01\u5458", "\u6C34\u7CBE\u7075", "\u7231\u54ED\u3001\u7231\u7B11\u3001\u559C\u6B22\u5E72\u51C0", ["restaurant", "dorm"], 0.03, 0.01, "\u628A\u516C\u4F1A\u5730\u677F\u64E6\u5F97\u80FD\u7167\u51FA\u4EBA\u5F71\u3002"),
  monster("flamepuff", "\u706B\u7ED2", "\u70B9\u706B\u5458", "\u5C0F\u706B\u72D0", "\u70ED\u60C5\u3001\u5192\u5931\u3001\u6015\u51B7", ["alchemy", "dorm"], 0.04, 0.01, "\u70B9\u7089\u5B50\u5F88\u5FEB\uFF0C\u5076\u5C14\u70E7\u5230\u81EA\u5DF1\u7684\u5C3E\u5DF4\u3002"),
  monster("copperbell", "\u94DC\u94C3", "\u5BFB\u5B9D", "\u5BFB\u5B9D\u9F20", "\u8D2A\u8D22\u3001\u673A\u7075\u3001\u9F3B\u5B50\u7075", ["warehouse", "lab"], 0.03, 0.02, "\u603B\u80FD\u4ECE\u4ED3\u5E93\u89D2\u843D\u7FFB\u51FA\u503C\u94B1\u7684\u5C0F\u4E1C\u897F\u3002"),
  monster("paperkite", "\u7EB8\u9E22", "\u4F20\u4FE1", "\u7EB8\u9E64\u7CBE\u7075", "\u6E29\u67D4\u3001\u8BDD\u5C11\u3001\u559C\u6B22\u98CE", ["board", "hall"], 0.03, 0.01, "\u4F1A\u628A\u5199\u597D\u7684\u4FE1\u6298\u6210\u7EB8\u9E64\u9001\u51FA\u53BB\u3002"),
  {
    id: "hoshiori",
    name: "\u661F\u7EC7",
    title: "\u661F\u4E1D\u7684\u7F16\u7EC7\u8005",
    rarity: "UR",
    race: "\u661F\u7075",
    personality: "\u8BDD\u5C11\u3001\u8C28\u614E\uFF1B\u53EA\u8BF4\u81EA\u5DF1\u786E\u8BA4\u8FC7\u7684\u4E8B\uFF0C\u4E0D\u628A\u770B\u5230\u7684\u8F68\u8FF9\u5F53\u6210\u547D\u8FD0\u3002",
    globalBonus: 0.15,
    post: {
      id: "starlight",
      name: "\u661F\u8F89\u795D\u798F",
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
        "restaurant"
      ]
    },
    unique: "\u79BB\u7EBF\u6548\u7387 +5%\uFF08\u4E0A\u9650 50%\uFF09\u3002",
    art: {
      stage: "/art/hoshiori/hoshiori-stage.webp?v=ur1",
      main: "/art/hoshiori/hoshiori-main.webp?v=ur1",
      avatar: "/art/hoshiori/hoshiori-avatar.webp?v=ur1",
      card: "/art/hoshiori/hoshiori-card.webp?v=ur1",
      cardThumb: "/art/hoshiori/hoshiori-card-thumb.webp?v=ur1",
      recruitMovie: "/art/ur/hoshiori-recruit.webm?v=ai2"
    },
    voice: {
      recruit: "/art/audio/ja-JP/hoshiori/recruit.ogg?v=ur1",
      greeting_01: "/art/audio/ja-JP/hoshiori/greeting_01.ogg?v=ur1",
      click_01: "/art/audio/ja-JP/hoshiori/click_01.ogg?v=ur1",
      affection_01: "/art/audio/ja-JP/hoshiori/affection_01.ogg?v=ur1"
    }
  },
  {
    id: "evelyn",
    name: "\u4F0A\u8299\u7433",
    title: "\u661F\u8C61\u7684\u89C2\u6D4B\u8005",
    rarity: "SSR",
    race: "\u4EBA\u7C7B",
    personality: "\u4ECE\u5BB9\u3001\u6BD2\u820C\u3001\u89C2\u5BDF\u5165\u5FAE\uFF0C\u4E60\u60EF\u7528\u661F\u8C61\u89E3\u91CA\u4E00\u5207",
    globalBonus: 0.1,
    post: {
      id: "astrology",
      name: "\u661F\u8C61\u7814\u7A76",
      target: "research",
      bonus: 0.2,
      facilities: ["lab", "alchemy"]
    },
    unique: "\u79BB\u7EBF\u6548\u7387 +3%\uFF08\u4E0A\u9650 50%\uFF09\u3002",
    art: {
      stage: "/art/evelyn/evelyn-stage.webp?v=nai1",
      main: "/art/evelyn/evelyn-main.webp?v=nai1",
      avatar: "/art/evelyn/evelyn-avatar.webp?v=nai1",
      card: "/art/evelyn/evelyn-card.webp?v=nai1",
      cardThumb: "/art/evelyn/evelyn-card-thumb.webp?v=nai1",
      characterMovie: "/art/evelyn/evelyn-recruit.webm?v=nai1"
    }
  },
  {
    id: "coco",
    name: "\u53EF\u53EF",
    title: "\u516C\u4F1A\u9910\u5385\u4E3B\u53A8",
    rarity: "SR",
    race: "\u534A\u8EAB\u4EBA",
    personality: "\u5143\u6C14\u3001\u76F4\u7387\u3001\u62A4\u98DF\uFF0C\u53A8\u623F\u662F\u5979\u7684\u9886\u5730",
    globalBonus: 0.06,
    post: {
      id: "head-chef",
      name: "\u9910\u5385\u4E3B\u53A8",
      target: "kitchen",
      bonus: 0.14,
      facilities: ["restaurant", "dorm"]
    },
    unique: "\u6574\u7406\u59D4\u6258\u6536\u76CA +10%\u3002",
    art: {
      stage: "/art/coco/coco-stage.webp?v=nai1",
      main: "/art/coco/coco-main.webp?v=nai1",
      avatar: "/art/coco/coco-avatar.webp?v=nai1",
      card: "/art/coco/coco-card.webp?v=nai1",
      cardThumb: "/art/coco/coco-card-thumb.webp?v=nai1"
    }
  }
];
var CHARACTER_BY_ID = new Map(
  CHARACTERS.map((character) => [character.id, character])
);
var CHARACTER_DIALOGUE = {
  lysia: {
    newPlayer: [
      "\u6B22\u8FCE\u56DE\u6765\uFF0C\u56E2\u957F\uFF01\u516C\u4F1A\u2026\u2026\u8FD8\u6D3B\u7740\uFF0C\u53EA\u662F\u6709\u70B9\u65E7\u3002\u6211\u4EEC\u5148\u4ECE\u63A5\u5F85\u5927\u5385\u5F00\u59CB\u5427\u3002",
      "\u56E2\u957F\uFF01\u4F60\u7EC8\u4E8E\u6765\u4E86\u3002\u5148\u628A\u5927\u5385\u6536\u62FE\u51FA\u6765\uFF0C\u5192\u9669\u8005\u624D\u613F\u610F\u8FDB\u95E8\u3002",
      "\u522B\u62C5\u5FC3\uFF0C\u7834\u662F\u7834\u4E86\u70B9\uFF0C\u4F46\u62DB\u724C\u6211\u64E6\u5F97\u5F88\u4EAE\uFF01"
    ],
    idle: [
      "\u4ECA\u5929\u4E5F\u4E00\u8D77\u628A\u516C\u4F1A\u6491\u8D77\u6765\u5427\u3002\u5192\u9669\u8005\u4EEC\u90FD\u5728\u770B\u7740\u6211\u4EEC\u5462\u3002",
      "\u59D4\u6258\u5355\u6211\u90FD\u6574\u7406\u597D\u4E86\u3002\u56E2\u957F\u53EA\u8981\u8D1F\u8D23\u7B7E\u5B57\u2026\u2026\u548C\u522B\u628A\u58A8\u6C34\u6253\u7FFB\u3002",
      "\u53EA\u8981\u5927\u5BB6\u80FD\u4E00\u8D77\u5403\u4E0A\u70ED\u996D\uFF0C\u516C\u4F1A\u5C31\u4E0D\u7B97\u8F93\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u6709\u70B9\u7D27\u3002\u5148\u522B\u6025\u7740\u62BD\u5361\uFF0C\u628A\u8BBE\u65BD\u7684\u4EA7\u51FA\u63D0\u4E0A\u6765\u3002",
      "\u56E2\u957F\uFF0C\u8D26\u672C\u6211\u770B\u4E86\u4E09\u904D\u2026\u2026\u6211\u4EEC\u771F\u7684\u8BE5\u7701\u7740\u70B9\u4E86\u3002",
      "\u5148\u628A\u63A5\u5F85\u5927\u5385\u5347\u8D77\u6765\uFF0C\u59D4\u6258\u4F1A\u81EA\u5DF1\u627E\u4E0A\u95E8\u7684\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u591F\u5341\u8FDE\u4E86\uFF01\u8981\u4E0D\u8981\u770B\u770B\u4ECA\u5929\u4F1A\u9047\u89C1\u8C01\uFF1F",
      "\u6211\u542C\u89C1\u661F\u95E8\u5728\u54CD\u2026\u2026\u56E2\u957F\uFF0C\u8BD5\u8BD5\u770B\uFF1F",
      "\u65B0\u7684\u4F19\u4F34\uFF1F\u6211\u4F1A\u597D\u597D\u63A5\u5F85\u5979\u4EEC\u7684\uFF01"
    ],
    offline: [
      "\u4F60\u4E0D\u5728\u7684\u65F6\u5019\uFF0C\u6211\u628A\u80FD\u63A5\u7684\u59D4\u6258\u90FD\u6574\u7406\u4E86\u4E00\u904D\u3002\u516C\u4F1A\u8FD8\u5F00\u7740\uFF0C\u653E\u5FC3\u5427\u3002",
      "\u6B22\u8FCE\u56DE\u6765\uFF01\u4F60\u79BB\u5F00\u7684\u8FD9\u6BB5\u65F6\u95F4\uFF0C\u5927\u5BB6\u90FD\u6CA1\u5077\u61D2\u3002",
      "\u6211\u628A\u5927\u5385\u626B\u4E86\u4E24\u904D\uFF0C\u8D26\u672C\u4E5F\u8BB0\u597D\u4E86\u3002\u73B0\u5728\uFF0C\u5148\u770B\u770B\u6536\u76CA\u5427\uFF1F"
    ],
    happy: [
      "\u563F\u563F\uFF0C\u4ECA\u5929\u7684\u624B\u6C14\u4E0D\u9519\u5427\uFF1F",
      "\u56E2\u957F\u7B11\u8D77\u6765\u7684\u65F6\u5019\uFF0C\u516C\u4F1A\u624D\u7B97\u771F\u7684\u5F00\u95E8\u3002",
      "\u597D\uFF01\u4FDD\u6301\u8FD9\u4E2A\u52BF\u5934\uFF01"
    ],
    troubled: [
      "\u5514\u2026\u2026\u8FD9\u4E2A\u6211\u6765\u60F3\u529E\u6CD5\uFF0C\u56E2\u957F\u522B\u76B1\u7709\u3002",
      "\u53C8\u4E0D\u591F\u4E86\u5417\uFF1F\u6211\u53BB\u628A\u4ED3\u5E93\u518D\u7FFB\u4E00\u904D\u3002",
      "\u6CA1\u4E8B\u6CA1\u4E8B\uFF0C\u6211\u4EEC\u8FD8\u6709\u4E0B\u4E00\u6B65\u3002"
    ]
  },
  noelle: {
    newPlayer: [
      "\u6B22\u8FCE\u56DE\u6765\u3002\u516C\u4F1A\u8BBE\u65BD\u4E3A\u96F6\uFF0C\u5EFA\u8BAE\u5148\u8D2D\u7F6E\u63A5\u5F85\u5927\u5385\u3002",
      "\u6211\u662F\u8BFA\u827E\u5C14\u3002\u4F60\u53EF\u4EE5\u628A\u6211\u7406\u89E3\u4E3A\u2026\u2026\u4E00\u4E2A\u4F1A\u7B97\u8D26\u7684\u4EBA\u5076\u3002",
      "\u73AF\u5883\u7B80\u964B\uFF0C\u4F46\u4E0D\u5F71\u54CD\u5DE5\u4F5C\u3002\u8BF7\u4E0B\u8FBE\u7B2C\u4E00\u6761\u6307\u4EE4\u3002"
    ],
    idle: [
      "\u59D4\u6258\u6536\u76CA\u5DF2\u7ED3\u7B97\u3002\u4E0B\u4E00\u6B65\uFF0C\u5EFA\u8BAE\u63D0\u5347\u8BBE\u65BD\u7B49\u7EA7\u3002",
      "\u5982\u679C\u4F60\u5728\u72B9\u8C6B\u5148\u5347\u7EA7\u54EA\u4E00\u4EF6\uFF0C\u6211\u53EF\u4EE5\u5217\u51FA\u56DE\u672C\u65F6\u95F4\u3002",
      "\u516C\u4F1A\u8FD0\u8F6C\u6B63\u5E38\u3002\u81F3\u5C11\u8D26\u9762\u4E0A\u662F\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u4E0D\u8DB3\u3002\u62BD\u5361\u4E0D\u662F\u5F53\u524D\u6700\u4F18\u89E3\uFF0C\u5148\u5347\u7EA7\u8BBE\u65BD\u3002",
      "\u6309\u5F53\u524D\u4EA7\u51FA\uFF0C\u4F60\u7684\u8D44\u91D1\u94FE\u6491\u4E0D\u8FC7\u4E09\u6B21\u5341\u8FDE\u3002",
      "\u5EFA\u8BAE\u8282\u5236\u3002\u5F53\u7136\uFF0C\u51B3\u7B56\u6743\u5728\u4F60\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u5DF2\u8DB3\u591F\u5341\u8FDE\u3002\u662F\u5426\u6267\u884C\uFF1F",
      "\u661F\u95E8\u54CD\u5E94\u6B63\u5E38\u3002\u4F60\u53EF\u4EE5\u5F00\u59CB\u4E86\u3002",
      "\u65B0\u6837\u672C\u2026\u2026\u6211\u662F\u8BF4\uFF0C\u65B0\u4F19\u4F34\uFF0C\u4F1A\u662F\u6709\u8DA3\u7684\u53D8\u91CF\u3002"
    ],
    offline: [
      "\u79BB\u7EBF\u7ED3\u7B97\u5B8C\u6210\u3002\u6548\u7387 35%\uFF0C\u5728\u9884\u671F\u5185\u3002",
      "\u4F60\u4E0D\u5728\u65F6\uFF0C\u516C\u4F1A\u6CA1\u6709\u505C\u6446\u3002\u6211\u505A\u4E86\u8BB0\u5F55\u3002",
      "\u6B22\u8FCE\u56DE\u6765\u3002\u8D26\u672C\u5728\u8FD9\u91CC\uFF0C\u8981\u73B0\u5728\u770B\u5417\uFF1F"
    ],
    happy: [
      "\u2026\u2026\u6570\u636E\u4E0D\u9519\u3002\u6211\u627F\u8BA4\u3002",
      "\u8FD9\u4E00\u6B21\uFF0C\u4F60\u7684\u8FD0\u6C14\u5728\u5E73\u5747\u503C\u4EE5\u4E0A\u3002",
      "\u55EF\u3002\u503C\u5F97\u8BB0\u5F55\u3002"
    ],
    troubled: [
      "\u6761\u4EF6\u4E0D\u8DB3\u3002\u6211\u5DF2\u7ECF\u8BA1\u7B97\u8FC7\u4E86\u3002",
      "\u5931\u8D25\u5E76\u4E0D\u53EF\u6015\uFF0C\u53EF\u6015\u7684\u662F\u4E0D\u8BB0\u5F55\u539F\u56E0\u3002",
      "\u5148\u505C\u4E00\u4E0B\u3002\u6211\u4EEC\u8FD8\u6709\u66F4\u4F18\u89E3\u3002"
    ]
  },
  coco: {
    newPlayer: [
      "\u4F60\u56DE\u6765\u5566\uFF01\u53A8\u623F\u8FD8\u662F\u7A7A\u7684\uFF0C\u4F46\u9505\u6211\u5DF2\u7ECF\u6D17\u597D\u4E86\uFF01",
      "\u516C\u4F1A\u518D\u7834\u4E5F\u5F97\u5403\u996D\u3002\u5148\u4E70\u4E2A\u5927\u5385\uFF0C\u518D\u4E70\u53E3\u9505\uFF01",
      "\u6B22\u8FCE\u6B22\u8FCE\uFF01\u4ECA\u5929\u60F3\u5403\u4EC0\u4E48\uFF1F\u2026\u2026\u6CA1\u6709\u98DF\u6750\uFF1F\u90A3\u5148\u53BB\u8D5A\u94B1\uFF01"
    ],
    idle: [
      "\u4ECA\u5929\u4E5F\u8981\u597D\u597D\u5403\u996D\uFF01\u5403\u9971\u4E86\u624D\u6709\u529B\u6C14\u7ECF\u8425\u516C\u4F1A\u3002",
      "\u6211\u8BD5\u4E86\u65B0\u914D\u65B9\uFF0C\u7B49\u8FDC\u5F81\u961F\u56DE\u6765\u5C31\u5F00\u996D\u3002",
      "\u56E2\u957F\uFF0C\u522B\u5149\u770B\u8D26\u672C\uFF0C\u8BB0\u5F97\u559D\u6C34\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u4E0D\u591F\u5566\uFF01\u518D\u62BD\u5361\uFF0C\u6211\u4EEC\u4ECA\u665A\u53EA\u80FD\u5543\u9762\u5305\u8FB9\u3002",
      "\u5148\u5347\u7EA7\u8BBE\u65BD\uFF01\u9505\u91CC\u6709\u996D\uFF0C\u516C\u4F1A\u624D\u6709\u4EBA\u3002",
      "\u7701\u7740\u70B9\u82B1\uFF0C\u6211\u8FD8\u60F3\u505A\u4E00\u5468\u7684\u7096\u83DC\u5462\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u591F\u5341\u8FDE\u5566\uFF01\u65B0\u4F19\u4F34\u6765\u4E86\uFF0C\u6211\u591A\u52A0\u4E00\u526F\u7897\u7B77\uFF01",
      "\u62BD\u5361\u62BD\u5361\uFF01\u6211\u60F3\u770B\u770B\u65B0\u670B\u53CB\u7231\u5403\u4EC0\u4E48\u3002",
      "\u661F\u95E8\u90A3\u8FB9\u597D\u9999\u2026\u2026\u554A\u4E0D\u662F\uFF0C\u662F\u597D\u4EAE\uFF01"
    ],
    offline: [
      "\u4F60\u4E0D\u5728\u7684\u65F6\u5019\uFF0C\u6211\u628A\u6C64\u7096\u4E0A\u4E86\u3002\u5FEB\u6765\u559D\uFF01",
      "\u6B22\u8FCE\u56DE\u6765\uFF01\u996D\u8FD8\u70ED\u7740\uFF0C\u6536\u76CA\u4E5F\u7ED3\u7B97\u597D\u4E86\u3002",
      "\u6211\u7559\u4E86\u6700\u5927\u7684\u4E00\u5757\u8089\u7ED9\u4F60\u3002\u771F\u7684\u3002"
    ],
    happy: [
      "\u597D\u8036\uFF01\u4ECA\u5929\u52A0\u9910\uFF01",
      "\u6211\u5C31\u77E5\u9053\uFF0C\u56E2\u957F\u8FD0\u6C14\u4E0D\u4F1A\u5DEE\uFF01",
      "\u8FD9\u6CE2\u8D5A\u5230\u5566\uFF0C\u53A8\u623F\u53EF\u4EE5\u8FDB\u65B0\u98DF\u6750\u4E86\uFF01"
    ],
    troubled: [
      "\u54CE\u5440\u2026\u2026\u706B\u5019\u8FC7\u4E86\u3002\u4E0B\u6B21\u6CE8\u610F\uFF01",
      "\u522B\u7070\u5FC3\uFF0C\u5148\u5403\u996D\uFF0C\u5403\u5B8C\u518D\u60F3\u529E\u6CD5\u3002",
      "\u4E0D\u591F\u5C31\u4E0D\u591F\u561B\uFF0C\u6211\u53BB\u4ED3\u5E93\u627E\u627E\u3002"
    ]
  },
  fina: {
    newPlayer: [
      "\u54E6\uFF1F\u8FD9\u5C31\u662F\u6211\u7684\u65B0\u636E\u70B9\uFF1F\u2026\u2026\u770B\u8D77\u6765\u4E0D\u503C\u94B1\uFF0C\u4F46\u53EF\u4EE5\u53D8\u503C\u94B1\u3002",
      "\u8BB0\u4F4F\uFF0C\u516C\u4F1A\u7684\u7B2C\u4E00\u539F\u5219\uFF1A\u91D1\u5E01\u8981\u82B1\u5728\u80FD\u751F\u91D1\u5E01\u7684\u5730\u65B9\u3002",
      "\u6B22\u8FCE\uFF0C\u56E2\u957F\u3002\u5148\u4E70\u63A5\u5F85\u5927\u5385\u3002\u522B\u95EE\uFF0C\u95EE\u5C31\u662F\u56DE\u62A5\u7387\u3002"
    ],
    idle: [
      "\u4ECA\u5929\u7684\u91D1\u5E93\u2026\u2026\u55EF\uFF0C\u8FD8\u6709\u5F88\u5927\u6210\u957F\u7A7A\u95F4\u3002",
      "\u59D4\u6258\u6536\u76CA\u4E0D\u9519\u3002\u7EE7\u7EED\u4FDD\u6301\uFF0C\u6211\u4F1A\u8003\u8651\u7ED9\u4F60\u7559\u4E00\u6210\u3002",
      "\u5192\u9669\u8005\u7684\u4EF7\u503C\uFF0C\u6700\u7EC8\u90FD\u4F1A\u4F53\u73B0\u5728\u8D26\u672C\u4E0A\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u89C1\u5E95\u4E86\u3002\u73B0\u5728\u62BD\u5361\uFF1F\u4F60\u5728\u62FF\u91D1\u5E93\u5F00\u73A9\u7B11\u3002",
      "\u5148\u5347\u7EA7\u8BBE\u65BD\u3002\u9F99\u65CF\u5BF9\u8D2B\u7A77\u7684\u6C14\u5473\u5F88\u654F\u611F\u3002",
      "\u7701\u7740\u70B9\u3002\u6211\u7684\u5B9D\u5E93\u4E5F\u662F\u8FD9\u4E48\u4E00\u70B9\u70B9\u5806\u8D77\u6765\u7684\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u591F\u5341\u8FDE\u4E86\u3002\u8BA9\u6211\u770B\u770B\uFF0C\u8FD9\u6B21\u80FD\u5F00\u51FA\u4EC0\u4E48\u5B9D\u8D1D\uFF1F",
      "\u661F\u95E8\uFF1F\u542C\u8D77\u6765\u50CF\u4E00\u6247\u6CA1\u4E0A\u9501\u7684\u91D1\u5E93\u95E8\u3002",
      "\u62BD\u5427\u3002\u4E8F\u4E86\u7B97\u4F60\u7684\uFF0C\u8D5A\u4E86\u2026\u2026\u6211\u4EEC\u5E73\u5206\u3002"
    ],
    offline: [
      "\u4F60\u4E0D\u5728\u7684\u65F6\u5019\uFF0C\u91D1\u5E01\u53EF\u6CA1\u5C11\u957F\u3002\u6211\u76EF\u7740\u5462\u3002",
      "\u6B22\u8FCE\u56DE\u6765\u3002\u5148\u770B\u6536\u76CA\uFF0C\u518D\u770B\u6211\u3002",
      "\u8FD9\u6BB5\u65F6\u95F4\u7684\u8FDB\u8D26\uFF0C\u52C9\u5F3A\u5408\u683C\u3002"
    ],
    happy: [
      "\u4E0D\u9519\u3002\u8FD9\u4E2A\u7ED3\u679C\uFF0C\u503C\u4E00\u987F\u5E86\u529F\u5BB4\u3002",
      "\u770B\uFF0C\u8FD0\u6C14\u4E5F\u662F\u5B9E\u529B\u7684\u4E00\u90E8\u5206\u3002",
      "\u5F88\u597D\u3002\u91D1\u5E93\u53C8\u539A\u4E86\u4E00\u70B9\u3002"
    ],
    troubled: [
      "\u5567\uFF0C\u4E8F\u4E86\u3002\u4E0B\u6B21\u628A\u773C\u775B\u653E\u4EAE\u4E00\u70B9\u3002",
      "\u522B\u6446\u51FA\u90A3\u526F\u8868\u60C5\u3002\u91D1\u5E01\u8FD8\u80FD\u518D\u8D5A\u3002",
      "\u5931\u8D25\u4E0D\u662F\u95EE\u9898\uFF0C\u95EE\u9898\u662F\u6CA1\u8BB0\u4F4F\u4E3A\u4EC0\u4E48\u5931\u8D25\u3002"
    ]
  },
  evelyn: {
    newPlayer: [
      "\u6B22\u8FCE\u3002\u547D\u8FD0\u628A\u4F60\u5E26\u5230\u8FD9\u95F4\u7834\u65E7\u7684\u516C\u4F1A\uFF0C\u5E94\u8BE5\u4E0D\u662F\u5076\u7136\u3002",
      "\u6211\u662F\u4F0A\u8299\u7433\u3002\u770B\u661F\u661F\u7684\u4EBA\uFF0C\u987A\u4FBF\u770B\u770B\u8D26\u672C\u3002",
      "\u5148\u4E70\u63A5\u5F85\u5927\u5385\u5427\u3002\u661F\u8C61\u8BF4\uFF0C\u4ECA\u5929\u9002\u5408\u5F00\u59CB\u3002"
    ],
    idle: [
      "\u4ECA\u5929\u7684\u661F\u8C61\u5F88\u5E73\u9759\u3002\u9002\u5408\u6574\u7406\u59D4\u6258\uFF0C\u4E5F\u9002\u5408\u53D1\u5446\u3002",
      "\u4F60\u770B\u8D77\u6765\u53C8\u5728\u72B9\u8C6B\u3002\u9700\u8981\u6211\u66FF\u4F60\u8BFB\u4E00\u8BFB\u661F\u76D8\u5417\uFF1F",
      "\u516C\u4F1A\u867D\u7136\u65E7\uFF0C\u4F46\u65E7\u4E1C\u897F\u901A\u5E38\u85CF\u7740\u6545\u4E8B\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u4E0D\u591F\u4E86\u3002\u661F\u8C61\u6CA1\u6709\u9A97\u6211\uFF0C\u4F60\u786E\u5B9E\u8BE5\u7701\u7740\u70B9\u3002",
      "\u62BD\u5361\u4E4B\u524D\uFF0C\u5148\u770B\u770B\u8BBE\u65BD\u7684\u56DE\u672C\u5468\u671F\u3002\u6982\u7387\u4E0D\u4F1A\u66FF\u4F60\u4ED8\u8D26\u3002",
      "\u8D2B\u7A77\u4E0D\u662F\u547D\u8FD0\uFF0C\u662F\u73B0\u91D1\u6D41\u95EE\u9898\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u591F\u4E86\u3002\u661F\u95E8\u90A3\u8FB9\uFF0C\u6709\u65B0\u7684\u661F\u5728\u9760\u8FD1\u3002",
      "\u5341\u8FDE\uFF1F\u53EF\u4EE5\u3002\u6211\u6B63\u597D\u60F3\u89C2\u5BDF\u4E00\u6B21\u547D\u8FD0\u7684\u5206\u5C94\u3002",
      "\u53BB\u5427\u3002\u6211\u4F1A\u5728\u8FD9\u91CC\uFF0C\u66FF\u4F60\u8BB0\u4E0B\u7ED3\u679C\u3002"
    ],
    offline: [
      "\u4F60\u79BB\u5F00\u7684\u8FD9\u6BB5\u65F6\u95F4\uFF0C\u661F\u661F\u7167\u5E38\u8FD0\u8F6C\uFF0C\u516C\u4F1A\u4E5F\u662F\u3002",
      "\u6B22\u8FCE\u56DE\u6765\u3002\u6536\u76CA\u5DF2\u7ECF\u7ED3\u7B97\uFF0C\u661F\u76D8\u4E5F\u66FF\u4F60\u8BB0\u4E86\u4E00\u7B14\u3002",
      "\u4F60\u4E0D\u5728\u7684\u65F6\u5019\uFF0C\u6211\u770B\u4E86\u5F88\u4E45\u7684\u661F\u3002\u5B83\u4EEC\u6CA1\u6709\u4F60\u6709\u8DA3\u3002"
    ],
    happy: [
      "\u54E6\uFF1F\u547D\u8FD0\u8FD9\u6B21\u7AD9\u5728\u4F60\u8FD9\u8FB9\u3002",
      "\u4E0D\u9519\u7684\u661F\u8C61\u3002\u503C\u5F97\u8BB0\u4E0B\u6765\u3002",
      "\u770B\u6765\u6211\u7684\u9884\u6D4B\uFF0C\u5076\u5C14\u4E5F\u4F1A\u51FA\u9519\u3002"
    ],
    troubled: [
      "\u522B\u6025\u3002\u661F\u8C61\u4E71\u4E86\uFF0C\u4F46\u8FD8\u6CA1\u5230\u4E0D\u53EF\u633D\u56DE\u3002",
      "\u5931\u8D25\u662F\u89C2\u6D4B\u7684\u4E00\u90E8\u5206\u3002\u518D\u6765\u4E00\u6B21\u3002",
      "\u4F60\u76B1\u7709\u7684\u6837\u5B50\uFF0C\u6BD4\u5931\u8D25\u672C\u8EAB\u66F4\u96BE\u770B\u3002"
    ]
  },
  hoshiori: {
    newPlayer: [
      "\u6B22\u8FCE\u56DE\u6765\uFF0C\u56E2\u957F\u3002",
      "\u516C\u4F1A\u7684\u661F\u56FE\uFF0C\u548C\u6628\u5929\u4E0D\u4E00\u6837\u3002",
      "\u6211\u5148\u770B\u4E00\u904D\u3002\u770B\u5B8C\u4E86\u518D\u544A\u8BC9\u4F60\u3002"
    ],
    idle: [
      "\u4ECA\u5929\u7684\u8DEF\u7EBF\uFF0C\u6709\u4E00\u5904\u4E0D\u5BF9\u3002",
      "\u4F60\u5FD9\u4F60\u7684\u3002\u6211\u518D\u770B\u4E00\u4F1A\u513F\u3002",
      "\u661F\u56FE\u4E0D\u662F\u9884\u8A00\uFF0C\u53EA\u662F\u8BB0\u5F55\u3002"
    ],
    lowGold: [
      "\u91D1\u5E01\u4E0D\u591F\u3002\u5148\u522B\u62BD\u3002",
      "\u8BBE\u65BD\u7684\u56DE\u672C\u5468\u671F\uFF0C\u6BD4\u5361\u6C60\u7A33\u3002",
      "\u6211\u53EF\u4EE5\u7B49\u3002\u516C\u4F1A\u4E5F\u80FD\u7B49\u3002"
    ],
    pullReady: [
      "\u5951\u7EA6\u591F\u4E86\u3002",
      "\u661F\u95E8\u540E\u9762\u6709\u53D8\u5316\u3002",
      "\u4F60\u8981\u62BD\uFF0C\u6211\u4E0D\u62E6\u3002\u4F46\u5148\u60F3\u597D\u3002"
    ],
    offline: [
      "\u4F60\u56DE\u6765\u5F97\u6BD4\u8BB0\u5F55\u91CC\u665A\u3002",
      "\u516C\u4F1A\u7684\u706F\u8FD8\u4EAE\u7740\u3002",
      "\u6211\u628A\u8DEF\u7EBF\u91CD\u65B0\u6807\u4E86\u4E00\u904D\u3002"
    ],
    happy: [
      "\u8FD9\u6B21\u7684\u7ED3\u679C\uFF0C\u6BD4\u6211\u9884\u60F3\u7684\u597D\u3002",
      "\u6211\u8BB0\u4E0B\u6765\u4E86\u3002",
      "\u2026\u2026\u55EF\u3002\u53EF\u4EE5\u518D\u5F00\u4E00\u6B21\u95E8\u3002"
    ],
    troubled: [
      "\u5148\u505C\u4E00\u4E0B\u3002",
      "\u6211\u4E0D\u786E\u5B9A\u539F\u56E0\u3002\u4F46\u73B0\u5728\u7684\u8DEF\u7EBF\u4E0D\u5BF9\u3002",
      "\u4E0D\u7528\u6025\u3002\u628A\u8BB0\u5F55\u770B\u5B8C\u3002"
    ]
  }
};
var CHARACTER_STORIES = {
  lysia: {
    title: "\u6CA1\u6709\u5BC4\u51FA\u7684\u4FE1",
    threshold: 60,
    paragraphs: [
      "\u90A3\u5929\u591C\u91CC\uFF0C\u63A5\u5F85\u5927\u5385\u53EA\u5269\u4E00\u76CF\u706F\u3002\u8389\u897F\u4E9A\u8DB4\u5728\u67DC\u53F0\u540E\u5199\u4E1C\u897F\uFF0C\u542C\u89C1\u811A\u6B65\u58F0\uFF0C\u614C\u5FD9\u628A\u7EB8\u585E\u8FDB\u8D26\u672C\u91CC\u3002",
      "\u300C\u6CA1\u4EC0\u4E48\uFF01\u5C31\u662F\u2026\u2026\u7ED9\u524D\u4EFB\u4F1A\u957F\u5199\u5C01\u4FE1\u3002\u300D\u5979\u6320\u4E86\u6320\u8138\u988A\uFF0C\u300C\u60F3\u544A\u8BC9\u4ED6\uFF0C\u516C\u4F1A\u8FD8\u5F00\u7740\u3002\u53EF\u662F\u5199\u7740\u5199\u7740\uFF0C\u53D1\u73B0\u5168\u662F\u501F\u53E3\u3002\u5176\u5B9E\u6211\u53EA\u662F\u60F3\u95EE\uFF0C\u6211\u662F\u4E0D\u662F\u505A\u5F97\u4E0D\u591F\u597D\u3002\u300D",
      "\u5979\u628A\u4FE1\u7EB8\u62BD\u51FA\u6765\uFF0C\u4E0A\u9762\u53EA\u6709\u77ED\u77ED\u51E0\u884C\uFF1A\u62DB\u724C\u8FD8\u4EAE\u7740\uFF0C\u5927\u5BB6\u90FD\u8FD8\u5728\uFF0C\u660E\u5929\u7684\u59D4\u6258\u4E5F\u63A5\u597D\u4E86\u3002",
      "\u300C\u5BC4\u4E0D\u5BC4\u51FA\u53BB\u90FD\u65E0\u6240\u8C13\u4E86\u3002\u300D\u8389\u897F\u4E9A\u628A\u4FE1\u6298\u597D\uFF0C\u653E\u8FDB\u67DC\u53F0\u6700\u91CC\u9762\u7684\u62BD\u5C49\uFF0C\u62AC\u5934\u7B11\u4E86\u4E00\u4E0B\uFF0C\u300C\u53CD\u6B63\u660E\u5929\u8FD8\u8981\u65E9\u8D77\u3002\u56E2\u957F\uFF0C\u4F60\u4E5F\u662F\uFF0C\u522B\u71AC\u592A\u665A\u3002\u300D"
    ]
  },
  noelle: {
    title: "\u4EBA\u5076\u7684\u7B14\u8BB0\u672C",
    threshold: 60,
    paragraphs: [
      "\u8BFA\u827E\u5C14\u628A\u4E00\u672C\u8FB9\u89D2\u78E8\u635F\u7684\u7B14\u8BB0\u672C\u63A8\u8FC7\u6765\uFF0C\u5C01\u9762\u4E0A\u5199\u7740\u300C\u4EBA\u7C7B\u89C2\u5BDF\u8BB0\u5F55\u300D\u3002",
      "\u300C\u4E0D\u662F\u76D1\u89C6\u3002\u662F\u5B66\u4E60\u3002\u300D\u5979\u505C\u987F\u4E86\u4E00\u4E0B\uFF0C\u8865\u5145\uFF0C\u300C\u5982\u679C\u4F60\u4ECB\u610F\uFF0C\u6211\u53EF\u4EE5\u9500\u6BC1\u3002\u300D",
      "\u672C\u5B50\u91CC\u8BB0\u7740\u5F88\u7410\u788E\u7684\u4E8B\uFF1A\u56E2\u957F\u4ECA\u5929\u7B11\u4E86\u4E24\u6B21\uFF1B\u56E2\u957F\u628A\u58A8\u6C34\u6253\u7FFB\uFF0C\u5047\u88C5\u6CA1\u53D1\u751F\uFF1B\u56E2\u957F\u5728\u8FDC\u5F81\u51FA\u53D1\u524D\u68C0\u67E5\u4E86\u4E09\u904D\u540D\u5355\u3002\u6700\u540E\u4E00\u9875\u53EA\u6709\u4E00\u884C\u5B57\uFF1A\u300E\u62C5\u5FC3\u3002\u5B9A\u4E49\u5F85\u8865\u5145\u3002\u300F",
      "\u300C\u4F60\u77E5\u9053\u8FD9\u4E2A\u8BCD\u7684\u610F\u601D\u3002\u300D\u5979\u770B\u7740\u4F60\uFF0C\u8BED\u6C14\u548C\u5E73\u65F6\u4E00\u6837\u5E73\u9759\uFF0C\u300C\u90A3\u6211\u53EF\u4EE5\u628A\u5B83\u8865\u4E0A\u4E86\u3002\u300D"
    ]
  },
  coco: {
    title: "\u7B2C\u4E00\u9505\u6C64",
    threshold: 60,
    paragraphs: [
      "\u53EF\u53EF\u7AEF\u6765\u4E00\u9505\u6C64\uFF0C\u8BF4\u662F\u65B0\u914D\u65B9\u3002\u6C64\u5F88\u666E\u901A\uFF0C\u5374\u6709\u4E00\u79CD\u719F\u6089\u7684\u3001\u8BF4\u4E0D\u4E0A\u6765\u7684\u5473\u9053\u3002",
      "\u300C\u8FD9\u662F\u6211\u79BB\u5F00\u5BB6\u4EE5\u540E\uFF0C\u7B2C\u4E00\u6B21\u505A\u7ED9\u81EA\u5DF1\u559D\u7684\u6C64\u3002\u300D\u5979\u5750\u5728\u5BF9\u9762\uFF0C\u811A\u5C16\u6643\u6765\u6643\u53BB\uFF0C\u300C\u90A3\u65F6\u5019\u6CA1\u6709\u516C\u4F1A\uFF0C\u4E5F\u6CA1\u6709\u4EBA\u7B49\u7740\u5F00\u996D\u3002\u6211\u6015\u505A\u591A\u4E86\uFF0C\u5403\u4E0D\u5B8C\u3002\u300D",
      "\u5979\u770B\u7740\u7A7A\u6389\u7684\u9505\u5E95\uFF0C\u7A81\u7136\u7B11\u4E86\uFF1A\u300C\u7ED3\u679C\u4F60\u4EEC\u5168\u559D\u5B8C\u4E86\u3002\u8FDE\u8BFA\u827E\u5C14\u90FD\u6DFB\u4E86\u4E24\u6B21\u3002\u300D",
      "\u300C\u4EE5\u540E\u516C\u4F1A\u7684\u996D\uFF0C\u6211\u5305\u4E86\u3002\u300D\u53EF\u53EF\u7AD9\u8D77\u6765\u6536\u7897\uFF0C\u80CC\u5BF9\u7740\u4F60\uFF0C\u58F0\u97F3\u6709\u70B9\u95F7\uFF0C\u300C\u8C01\u90FD\u4E0D\u8BB8\u997F\u7740\u3002\u300D"
    ]
  },
  fina: {
    title: "\u4E0D\u503C\u94B1\u7684\u4E1C\u897F",
    threshold: 60,
    paragraphs: [
      "\u83F2\u5A1C\u628A\u4E00\u679A\u53D1\u9ED1\u7684\u94DC\u5E01\u653E\u5728\u684C\u4E0A\u3002\u8FB9\u7F18\u78E8\u635F\uFF0C\u6B63\u9762\u51E0\u4E4E\u770B\u4E0D\u6E05\u56FE\u6848\u3002",
      "\u300C\u6211\u6536\u85CF\u7684\u7B2C\u4E00\u4EF6\u4E1C\u897F\u3002\u300D\u5979\u8BF4\uFF0C\u300C\u4E0D\u662F\u91D1\u5E01\uFF0C\u4E5F\u4E0D\u503C\u94B1\u3002\u90A3\u65F6\u5019\u6211\u4EE5\u4E3A\uFF0C\u53EA\u8981\u628A\u503C\u94B1\u7684\u4E1C\u897F\u90FD\u5806\u8D77\u6765\uFF0C\u5C31\u4E0D\u4F1A\u518D\u5931\u53BB\u4EC0\u4E48\u3002\u300D",
      "\u300C\u540E\u6765\u53D1\u73B0\uFF0C\u91D1\u5E93\u8D8A\u6EE1\uFF0C\u60F3\u5B88\u4F4F\u7684\u4E1C\u897F\u53CD\u800C\u8D8A\u591A\u3002\u300D\u5979\u62AC\u773C\u770B\u4F60\uFF0C\u300C\u56E2\u957F\uFF0C\u5982\u679C\u6709\u4E00\u5929\u91D1\u5E01\u4E0D\u503C\u94B1\u4E86\uFF0C\u4F60\u4F1A\u7559\u4E0B\u4EC0\u4E48\uFF1F\u300D",
      "\u4F60\u6CA1\u6709\u7ACB\u523B\u56DE\u7B54\u3002\u83F2\u5A1C\u628A\u94DC\u5E01\u6536\u56DE\u53BB\uFF0C\u5634\u89D2\u5F2F\u4E86\u4E00\u4E0B\uFF1A\u300C\u8FD9\u4E2A\u516C\u4F1A\uFF0C\u6682\u65F6\u7B97\u6211\u7684\u8D44\u4EA7\u3002\u522B\u5F04\u4E22\u4E86\u3002\u300D"
    ]
  },
  evelyn: {
    title: "\u5DF2\u7ECF\u7184\u706D\u7684\u661F",
    threshold: 60,
    paragraphs: [
      "\u4F0A\u8299\u7433\u5C55\u5F00\u4E00\u5F20\u65E7\u661F\u56FE\uFF0C\u6307\u5C16\u505C\u5728\u4E00\u4E2A\u7A7A\u767D\u7684\u5750\u6807\u4E0A\u3002",
      "\u300C\u8FD9\u9897\u661F\u5DF2\u7ECF\u7184\u706D\u5F88\u591A\u5E74\u4E86\u3002\u300D\u5979\u8BF4\uFF0C\u300C\u6211\u5C0F\u65F6\u5019\u7B2C\u4E00\u6B21\u89C2\u6D4B\u5230\u7684\u5C31\u662F\u5B83\u3002\u540E\u6765\u6BCF\u6B21\u770B\u661F\uFF0C\u90FD\u4F1A\u5148\u770B\u8FD9\u4E2A\u4F4D\u7F6E\u3002\u660E\u77E5\u9053\u5B83\u4E0D\u5728\u4E86\u3002\u300D",
      "\u300C\u4F60\u80FD\u770B\u5230\u547D\u8FD0\uFF0C\u5374\u6539\u4E0D\u4E86\uFF0C\u4F1A\u4E0D\u4F1A\u5F88\u96BE\u53D7\uFF1F\u300D\u4F60\u95EE\u3002",
      "\u300C\u4F1A\u3002\u300D\u5979\u6536\u56DE\u624B\uFF0C\u8BED\u6C14\u5F88\u8F7B\uFF0C\u300C\u6240\u4EE5\u6211\u66F4\u60F3\u770B\u770B\uFF0C\u660E\u77E5\u9053\u7ED3\u679C\u7684\u4EBA\uFF0C\u4E3A\u4EC0\u4E48\u8FD8\u8981\u7EE7\u7EED\u3002\u300D\u5979\u770B\u5411\u4F60\uFF0C\u300C\u4F60\u7EE7\u7EED\u7ECF\u8425\u516C\u4F1A\u7684\u6837\u5B50\uFF0C\u6211\u8FD8\u633A\u60F3\u770B\u7684\u3002\u300D"
    ]
  },
  hoshiori: {
    title: "\u6CA1\u6709\u8BF4\u5B8C\u7684\u63D0\u9192",
    threshold: 60,
    paragraphs: [
      "\u8FDC\u5F81\u961F\u51FA\u53D1\u524D\uFF0C\u661F\u7EC7\u5728\u95E8\u53E3\u7AD9\u4E86\u5F88\u4E45\u3002\u5979\u6CA1\u6709\u62E6\u4EBA\uFF0C\u53EA\u628A\u4E00\u5F20\u6539\u8FC7\u7684\u8DEF\u7EBF\u56FE\u653E\u5728\u684C\u4E0A\u3002",
      "\u300C\u8FD9\u6761\u8DEF\u7EBF\u4E0D\u5BF9\u3002\u518D\u5F80\u524D\u8D70\uFF0C\u4F1A\u7ED5\u56DE\u539F\u70B9\u3002\u300D\u5979\u8BF4\u5B8C\u5C31\u9000\u5F00\uFF0C\u50CF\u662F\u6015\u81EA\u5DF1\u591A\u8BF4\u4E00\u53E5\uFF0C\u522B\u4EBA\u5C31\u4F1A\u628A\u8FD9\u53E5\u8BDD\u5F53\u6210\u547D\u4EE4\u3002",
      "\u961F\u957F\u770B\u4E86\u56FE\uFF0C\u51B3\u5B9A\u6539\u8D70\u65E7\u8DEF\u3002\u539F\u6765\u7684\u8DEF\u5728\u5348\u540E\u88AB\u843D\u77F3\u5835\u4F4F\u3002\u6CA1\u4EBA\u53D7\u4F24\uFF0C\u4F46\u59D4\u6258\u8FDF\u4E86\u4E00\u5929\uFF0C\u8FDD\u7EA6\u91D1\u4ECE\u8D26\u4E0A\u5212\u8D70\u3002",
      "\u665A\u4E0A\uFF0C\u661F\u7EC7\u628A\u90A3\u5F20\u8DEF\u7EBF\u56FE\u6536\u8FDB\u62BD\u5C49\uFF0C\u95EE\u56E2\u957F\u8981\u4E0D\u8981\u628A\u5979\u8C03\u79BB\u8FDC\u5F81\u8BB0\u5F55\u3002",
      "\u4F60\u8BF4\u4E0D\u7528\u3002\u5979\u6C89\u9ED8\u4E86\u4E00\u4F1A\u513F\uFF0C\u628A\u660E\u5929\u7684\u8DEF\u7EBF\u4E5F\u6807\u4E86\u51FA\u6765\u3002",
      "\u300C\u53EA\u662F\u6807\u51FA\u6765\u3002\u300D\u5979\u8865\u5145\uFF0C\u300C\u8D70\u4E0D\u8D70\uFF0C\u4F60\u4EEC\u51B3\u5B9A\u3002\u300D",
      "\u5979\u6CA1\u6709\u8BF4\u8C22\u8C22\uFF0C\u4E5F\u6CA1\u6709\u7B11\u3002\u53EA\u662F\u628A\u684C\u4E0A\u7684\u706F\u5F80\u4F60\u8FD9\u8FB9\u632A\u4E86\u4E00\u70B9\u3002"
    ]
  }
};
var GACHA = {
  singleCost: 10,
  tenCost: 100,
  urRate: 1e-3,
  ssrRate: 0.01,
  srRate: 0.089,
  ssrSoftPity: 55,
  ssrHardPity: 60,
  urHardPity: 120,
  srSoftPity: 10,
  urShards: 100,
  ssrShards: 60,
  srShards: 20,
  rShards: 10
};
var WEEKLY_GOAL_TIERS = [
  { id: "spark", label: "\u661F\u706B", threshold: 300, gold: 200, contracts: 2, starlight: 2 },
  { id: "tide", label: "\u661F\u6F6E", threshold: 700, gold: 300, contracts: 3, starlight: 3 },
  { id: "sea", label: "\u661F\u6D77", threshold: 1200, gold: 500, contracts: 5, starlight: 5 }
];
var PERSONAL_WEEKLY_TIERS = [
  { id: "personal-300", label: "\u6D3B\u8DC3 I", threshold: 300, gold: 100, contracts: 1, starlight: 0 },
  { id: "personal-900", label: "\u6D3B\u8DC3 II", threshold: 900, gold: 200, contracts: 2, starlight: 1 },
  { id: "personal-1800", label: "\u6D3B\u8DC3 III", threshold: 1800, gold: 300, contracts: 3, starlight: 2 }
];
function bannerIsEnded(banner, now) {
  return Boolean(banner.endsAt && now >= Date.parse(banner.endsAt));
}
var STANDARD_UR = [];
var STANDARD_SSR = ["fina", "evelyn"];
var STANDARD_SR = ["lysia", "noelle", "coco"];
var BANNERS = [
  {
    id: "standard",
    name: "\u661F\u964D\u7684\u5951\u7EA6",
    subtitle: "\u5E38\u9A7B\u62DB\u52DF",
    description: "\u6240\u6709\u5E38\u9A7B\u89D2\u8272\u90FD\u5728\u8FD9\u91CC\u3002SSR \u4E0D\u5206\u9650\u5B9A\uFF1B\u5E38\u9A7B\u6C60\u4E0D\u51FA UR\uFF0CUR \u4EC5\u5728\u9650\u5B9A UR \u6C60\u83B7\u53D6\u3002\u62DB\u52DF\u5951\u7EA6\u53EF\u4ECE\u6BCF\u65E5\u767B\u5F55\u3001\u6BCF\u65E5\u59D4\u6258\u548C\u56FE\u9274\u5956\u52B1\u83B7\u5F97\u3002",
    currency: "contract",
    costSingle: GACHA.singleCost,
    costTen: GACHA.tenCost,
    featuredCharacterId: "fina",
    bannerArt: "/art/fina/fina-banner.webp",
    allowUR: false,
    urPool: STANDARD_UR,
    ssrPool: STANDARD_SSR,
    srPool: STANDARD_SR
  },
  {
    id: "limited-ur",
    name: "\u661F\u6D77\u9082\u9005",
    subtitle: "\u9650\u5B9A UR \xB7 \u661F\u7EC7",
    description: "\u9650\u5B9A UR \u661F\u7EC7\u767B\u573A\u3002\u6D3B\u52A8\u671F\u95F4 UR \u547D\u4E2D\u65F6\u5FC5\u5B9A\u4E3A\u661F\u7EC7\uFF0C\u9650\u5B9A UR \u4FDD\u5E95\u4E0E\u5E38\u9A7B\u6C60\u72EC\u7ACB\uFF1B\u6D3B\u52A8\u7ED3\u675F\u540E\u9650\u5B9A\u6C60\u4E0B\u67B6\uFF0C\u661F\u7EC7\u4E0D\u8FDB\u5165\u5E38\u9A7B\u6C60\u3002",
    currency: "starlight",
    costSingle: GACHA.singleCost,
    costTen: GACHA.tenCost,
    featuredCharacterId: "hoshiori",
    allowUR: true,
    up: { urId: "hoshiori" },
    urPool: ["hoshiori"],
    ssrPool: STANDARD_SSR,
    srPool: STANDARD_SR,
    period: "\u9650\u5B9A UR \xB7 3 \u5468",
    endsAt: "2027-01-18T23:59:59.000Z"
  }
];
var BANNER_BY_ID = new Map(
  BANNERS.map((banner) => [banner.id, banner])
);
var MONSTER_MILESTONES = [
  { count: 5, gold: 100, contracts: 1 },
  { count: 10, gold: 200, contracts: 1 },
  { count: 15, gold: 350, contracts: 2 },
  { count: 21, gold: 500, contracts: 2 }
];
var EVENT_STORIES = {
  "hoshiori-banner": {
    id: "hoshiori-banner",
    bannerId: "limited-ur",
    characterId: "hoshiori",
    title: "\u661F\u6D77\u7684\u5F7C\u7AEF",
    subtitle: "\u661F\u7EC7\u9650\u5B9A\u5267\u60C5",
    chapters: [
      {
        id: "hoshiori-banner-01",
        title: "\u843D\u5728\u5C4B\u9876\u7684\u661F",
        paragraphs: [
          "\u591C\u91CC\uFF0C\u516C\u4F1A\u5927\u5385\u53EA\u5269\u67DC\u53F0\u4E0A\u7684\u4E00\u76CF\u706F\u3002\u4F60\u4E0A\u6765\u5173\u7A97\uFF0C\u770B\u89C1\u661F\u7EC7\u7AD9\u5728\u5C4B\u9876\u7684\u74E6\u7247\u4E0A\u3002",
          "\u5979\u9762\u524D\u60AC\u7740\u4E00\u9897\u5F88\u5C0F\u7684\u661F\uFF0C\u53EA\u6709\u62C7\u6307\u5927\uFF0C\u5149\u5F88\u5F31\u3002\u5979\u4F38\u51FA\u98DF\u6307\uFF0C\u6307\u5C16\u78B0\u5230\u661F\u9762\u7684\u90A3\u4E00\u523B\uFF0C\u661F\u58F3\u88C2\u5F00\u4E00\u6761\u7EC6\u7F1D\u3002\u7F1D\u91CC\u6CA1\u6709\u706B\uFF0C\u53EA\u6709\u4E00\u7EBF\u51B0\u84DD\u7684\u5149\u3002",
          "\u4F60\u770B\u89C1\u4E00\u4E2A\u4E0D\u8BE5\u51FA\u73B0\u5728\u5C4B\u9876\u7684\u753B\u9762\uFF1A\u4E00\u9897\u5DE8\u5927\u7684\u84DD\u8272\u884C\u661F\uFF0C\u8868\u9762\u88C2\u5F00\uFF0C\u788E\u5C51\u6D6E\u5728\u771F\u7A7A\u4E2D\u3002\u753B\u9762\u53EA\u6301\u7EED\u4E86\u4E00\u77AC\uFF0C\u50CF\u6709\u4EBA\u5728\u706F\u7F69\u91CC\u5212\u4E86\u4E00\u6839\u706B\u67F4\u3002",
          "\u201C\u522B\u770B\u592A\u4E45\u3002\u201D\u661F\u7EC7\u6536\u56DE\u624B\uFF0C\u201C\u5B83\u53EA\u662F\u544A\u8BC9\u6211\uFF0C\u6709\u4E00\u6761\u7EBF\u8981\u65AD\u4E86\u3002\u201D",
          "\u201C\u54EA\u6761\u7EBF\uFF1F\u201D",
          "\u201C\u8FD8\u6CA1\u786E\u8BA4\u3002\u201D\u5979\u628A\u90A3\u9897\u5C0F\u661F\u6536\u8FDB\u8896\u53E3\uFF0C\u201C\u786E\u8BA4\u4E86\u518D\u8BF4\u3002\u201D"
        ]
      },
      {
        id: "hoshiori-banner-02",
        title: "\u6539\u9053",
        paragraphs: [
          "\u7B2C\u4E8C\u5929\u65E9\u4E0A\uFF0C\u83F2\u5A1C\u628A\u8FDC\u5F81\u961F\u7684\u8DEF\u7EBF\u56FE\u62CD\u5728\u67DC\u53F0\u4E0A\u3002\u65B0\u8DEF\u7EBF\u80FD\u7701\u534A\u5929\uFF0C\u5BA2\u6237\u50AC\u5F97\u6025\u3002",
          "\u661F\u7EC7\u7AD9\u5728\u95E8\u53E3\uFF0C\u624B\u91CC\u634F\u7740\u4E00\u5F20\u6539\u8FC7\u7684\u56FE\u3002\u5979\u6CA1\u6709\u62E6\u4EBA\uFF0C\u53EA\u628A\u56FE\u653E\u5728\u684C\u4E0A\u3002",
          "\u201C\u8FD9\u6761\u8DEF\u7EBF\u4E0D\u5BF9\u3002\u518D\u5F80\u524D\u8D70\uFF0C\u4F1A\u7ED5\u56DE\u539F\u70B9\u3002\u201D",
          "\u83F2\u5A1C\u76B1\u7709\uFF1A\u201C\u4F60\u786E\u5B9A\uFF1F\u201D",
          "\u201C\u4E0D\u786E\u5B9A\u3002\u201D\u661F\u7EC7\u8BF4\uFF0C\u201C\u4F46\u5148\u770B\u4E00\u4E0B\u3002\u201D",
          "\u4F60\u62FF\u8D77\u56FE\u3002\u65E7\u8DEF\u8FDC\uFF0C\u8981\u7ED5\u4E00\u6BB5\u5C71\u810A\uFF1B\u65B0\u8DEF\u8FD1\uFF0C\u7A7F\u8FC7\u4E00\u6761\u5E72\u6DB8\u7684\u6CB3\u5E8A\u3002\u661F\u7EC7\u5728\u56FE\u4E0A\u7684\u6CB3\u5E8A\u4F4D\u7F6E\u753B\u4E86\u4E00\u4E2A\u5F88\u5C0F\u7684\u53C9\u3002",
          "\u4F60\u8BA9\u83F2\u5A1C\u6539\u8D70\u65E7\u8DEF\u3002\u83F2\u5A1C\u9A82\u4E86\u4E00\u53E5\u201C\u803D\u8BEF\u4E8B\u201D\uFF0C\u8FD8\u662F\u5E26\u961F\u51FA\u53D1\u4E86\u3002",
          "\u5348\u540E\uFF0C\u5DE1\u8DEF\u7684\u4EBA\u56DE\u6765\u8BF4\uFF0C\u6CB3\u5E8A\u90A3\u8FB9\u843D\u4E86\u77F3\uFF0C\u6574\u6761\u8DEF\u88AB\u5835\u6B7B\u3002\u8FDC\u5F81\u961F\u6CA1\u4E8B\uFF0C\u53EA\u662F\u665A\u4E86\u4E00\u5929\u3002"
        ]
      },
      {
        id: "hoshiori-banner-03",
        title: "\u8FDD\u7EA6\u91D1",
        paragraphs: [
          "\u5BA2\u6237\u53D6\u6D88\u4E86\u59D4\u6258\u3002\u8FDD\u7EA6\u91D1\u4ECE\u8D26\u4E0A\u5212\u8D70\uFF0C\u6570\u5B57\u4E0D\u5927\uFF0C\u4F46\u8DB3\u591F\u8BA9\u8FD9\u4E2A\u6708\u7684\u62DB\u52DF\u5951\u7EA6\u5C11\u4E00\u8F6E\u3002",
          "\u83F2\u5A1C\u56DE\u6765\u65F6\u8138\u5F88\u9ED1\uFF1A\u201C\u65E9\u77E5\u9053\u5C31\u4E0D\u8BE5\u542C\u4E00\u53E5\u2018\u4E0D\u786E\u5B9A\u2019\u3002\u201D",
          "\u8389\u897F\u4E9A\u60F3\u6253\u5706\u573A\uFF0C\u88AB\u83F2\u5A1C\u77AA\u4E86\u4E00\u773C\u3002\u661F\u7EC7\u7AD9\u5728\u67DC\u53F0\u8FB9\uFF0C\u7B49\u5979\u628A\u8BDD\u8BF4\u5B8C\uFF0C\u624D\u5F00\u53E3\uFF1A",
          "\u201C\u662F\u6211\u5224\u65AD\u9519\u4E86\u3002\u6211\u53EF\u4EE5\u4E0D\u53C2\u4E0E\u8FDC\u5F81\u8BB0\u5F55\u3002\u201D",
          "\u201C\u4F60\u5224\u65AD\u9519\u4EC0\u4E48\u4E86\uFF1F\u201D\u4F60\u95EE\u3002",
          "\u201C\u6211\u6CA1\u6709\u786E\u8BA4\u77F3\u4F1A\u843D\u3002\u201D\u5979\u8BF4\uFF0C\u201C\u6211\u53EA\u770B\u5230\u7EBF\u5728\u5F2F\u3002\u5F2F\u4E86\uFF0C\u4E0D\u4EE3\u8868\u4E00\u5B9A\u4F1A\u65AD\u3002\u201D",
          "\u201C\u90A3\u4F60\u4E3A\u4EC0\u4E48\u8BF4\uFF1F\u201D",
          "\u201C\u56E0\u4E3A\u4F60\u4EEC\u8981\u51FA\u53D1\u4E86\u3002\u201D\u5979\u770B\u7740\u4F60\uFF0C\u201C\u6211\u53EF\u4EE5\u7B49\u786E\u8BA4\uFF0C\u4F46\u4F60\u4EEC\u4E0D\u80FD\u7B49\u3002\u201D",
          "\u4F60\u6C89\u9ED8\u4E86\u4E00\u4F1A\u513F\u3002\u5927\u5385\u91CC\u53EA\u6709\u8D26\u672C\u7FFB\u9875\u7684\u58F0\u97F3\u3002",
          "\u201C\u4F60\u7559\u4E0B\u3002\u201D\u4F60\u8BF4\uFF0C\u201C\u4E0D\u662F\u56E0\u4E3A\u4F60\u7684\u5224\u65AD\u6C38\u8FDC\u5BF9\u3002\u662F\u56E0\u4E3A\u4F60\u4F1A\u628A\u5224\u65AD\u8BF4\u51FA\u6765\uFF0C\u8BA9\u6211\u4EEC\u81EA\u5DF1\u9009\u3002\u201D",
          "\u661F\u7EC7\u6CA1\u6709\u7ACB\u523B\u56DE\u7B54\u3002\u5979\u628A\u90A3\u5F20\u8DEF\u7EBF\u56FE\u6298\u597D\uFF0C\u653E\u56DE\u67DC\u53F0\uFF0C\u50CF\u653E\u4E00\u4EF6\u5F88\u5BB9\u6613\u788E\u7684\u9910\u5177\u3002"
        ]
      },
      {
        id: "hoshiori-banner-04",
        title: "\u661F\u4E1D",
        paragraphs: [
          "\u591C\u91CC\uFF0C\u5979\u53C8\u4E0A\u4E86\u5C4B\u9876\u3002\u4F60\u627E\u5230\u5979\u65F6\uFF0C\u5979\u6B63\u628A\u4E00\u6839\u51B0\u84DD\u7684\u7EC6\u7EBF\u7ED5\u5728\u6307\u95F4\u3002\u7EBF\u7684\u53E6\u4E00\u5934\u8FDE\u7740\u90A3\u9897\u5C0F\u661F\uFF0C\u661F\u58F3\u4E0A\u7684\u88C2\u7F1D\u8FD8\u5728\u3002",
          "\u201C\u5B83\u8FD8\u5728\u88C2\u3002\u201D\u4F60\u8BF4\u3002",
          "\u201C\u55EF\u3002\u201D\u5979\u628A\u7EBF\u62C9\u76F4\uFF0C\u201C\u6211\u6628\u665A\u770B\u89C1\u7684\uFF0C\u662F\u5B83\u6700\u540E\u4F1A\u53D8\u6210\u7684\u6837\u5B50\u3002\u4E0D\u662F\u73B0\u5728\u3002\u201D",
          "\u201C\u6240\u4EE5\u4F60\u771F\u7684\u80FD\u770B\u89C1\u672A\u6765\uFF1F\u201D",
          "\u201C\u4E0D\u662F\u672A\u6765\u3002\u201D\u5979\u7EA0\u6B63\uFF0C\u201C\u662F\u5F88\u591A\u6761\u7EBF\u540C\u65F6\u5F2F\u5411\u54EA\u91CC\u3002\u7EBF\u4F1A\u88AB\u4EBA\u78B0\uFF0C\u4F1A\u88AB\u96E8\u6253\uFF0C\u4F1A\u88AB\u4F60\u4EEC\u6539\u9053\u3002\u770B\u89C1\uFF0C\u4E0D\u7B49\u4E8E\u80FD\u51B3\u5B9A\u3002\u201D",
          "\u5979\u628A\u7EBF\u9012\u7ED9\u4F60\u3002\u7EBF\u5F88\u8F7B\uFF0C\u50CF\u4E00\u6839\u88AB\u98CE\u5439\u76F4\u7684\u5934\u53D1\u3002",
          "\u201C\u6211\u6CA1\u6709\u9884\u6D4B\u672A\u6765\u3002\u6211\u53EA\u662F\u770B\u5230\u4E86\u53D8\u5316\u3002\u201D",
          "\u4F60\u63E1\u4F4F\u90A3\u6839\u7EBF\u3002\u5B83\u6CA1\u6709\u65AD\uFF0C\u53EA\u662F\u5728\u4F60\u638C\u5FC3\u5F2F\u4E86\u4E00\u70B9\u3002",
          "\u201C\u90A3\u4EE5\u540E\u5462\uFF1F\u201D\u4F60\u95EE\u3002",
          "\u201C\u4EE5\u540E\u6211\u4F1A\u5148\u8BF4\u3002\u201D\u5979\u8BF4\uFF0C\u201C\u8BF4\u4E0D\u786E\u5B9A\u4E5F\u53EF\u4EE5\u3002\u4F60\u4EEC\u81EA\u5DF1\u9009\u3002\u201D",
          "\u201C\u4F60\u4F1A\u7559\u4E0B\uFF1F\u201D",
          "\u201C\u6211\u60F3\u518D\u7559\u4E00\u4F1A\u513F\u3002\u201D\u5979\u770B\u7740\u90A3\u9897\u5C0F\u661F\uFF0C\u201C\u8FD8\u6709\u4E00\u6761\u7EBF\u6CA1\u6709\u63A5\u597D\u3002\u201D"
        ]
      },
      {
        id: "hoshiori-banner-05",
        title: "\u660E\u5929\u7684\u8DEF\u7EBF",
        paragraphs: [
          "\u7B2C\u4E8C\u5929\uFF0C\u67DC\u53F0\u4E0A\u591A\u4E86\u4E00\u5F20\u65B0\u7684\u8DEF\u7EBF\u56FE\u3002\u65E7\u8DEF\u3001\u65B0\u8DEF\u3001\u6CB3\u5E8A\u3001\u5C71\u810A\uFF0C\u90FD\u7528\u5F88\u7EC6\u7684\u7EBF\u6807\u4E86\u51FA\u6765\u3002\u65C1\u8FB9\u538B\u7740\u4E00\u5F20\u5C0F\u7EB8\u6761\uFF1A",
          "\u201C\u660E\u5929\u7684\u8DEF\u7EBF\uFF0C\u6211\u4E5F\u6807\u597D\u4E86\u3002\u8D70\u4E0D\u8D70\uFF0C\u4F60\u4EEC\u51B3\u5B9A\u3002\u201D",
          "\u661F\u7EC7\u7AD9\u5728\u7A97\u8FB9\uFF0C\u542C\u89C1\u4F60\u4E0B\u697C\uFF0C\u624D\u56DE\u8FC7\u5934\u3002",
          "\u201C\u4F60\u56DE\u6765\u5F97\u6BD4\u8BB0\u5F55\u91CC\u665A\u3002\u201D\u5979\u8BF4\u3002",
          "\u201C\u8DEF\u4E0A\u803D\u6401\u4E86\u3002\u201D",
          "\u201C\u55EF\u3002\u201D\u5979\u628A\u706F\u5F80\u4F60\u8FD9\u8FB9\u632A\u4E86\u4E00\u70B9\uFF0C\u201C\u5148\u770B\u8BB0\u5F55\u3002\u770B\u5B8C\u518D\u51B3\u5B9A\u3002\u201D",
          "\u7A97\u5916\uFF0C\u90A3\u9897\u5C0F\u661F\u8FD8\u6302\u5728\u5C4B\u6A90\u4E0A\u3002\u88C2\u7F1D\u6CA1\u6709\u6D88\u5931\uFF0C\u4F46\u5149\u6BD4\u6628\u665A\u7A33\u4E86\u4E00\u70B9\u3002"
        ]
      }
    ],
    reward: { gold: 100, starlight: 2 }
  }
};
var EVENT_STORY_BY_BANNER = Object.fromEntries(
  Object.values(EVENT_STORIES).map((story) => [story.bannerId, story])
);
var FAMILY_LABEL = {
  forest: "\u68EE\u6797\u7CFB",
  elemental: "\u5143\u7D20\u7CFB",
  stone: "\u5CA9\u77F3\u7CFB",
  sky: "\u98DE\u884C\u7CFB",
  star: "\u661F\u8FB0\u7CFB"
};
var MONSTER_FAMILY = {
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
  paperkite: "sky"
};
var EXPEDITION_LOCATIONS = [
  {
    id: "forest",
    name: "\u661F\u8F89\u68EE\u6797",
    description: "\u6797\u95F4\u6709\u4F1A\u53D1\u5149\u7684\u6811\u6DB2\u3002\u68EE\u6797\u7CFB\u9B54\u517D\u80FD\u95FB\u5230\u5B89\u5168\u7684\u8DEF\u3002",
    durationHours: 4,
    families: ["forest"],
    roleTargets: ["alchemy", "research"],
    materialId: "starlight-wood",
    materialName: "\u661F\u8F89\u6728\u6599",
    medalBase: 8,
    starlightBase: 0
  },
  {
    id: "ruins",
    name: "\u9057\u5FD8\u9057\u8FF9",
    description: "\u57CB\u5728\u8FB9\u5883\u5730\u4E0B\u7684\u65E7\u516C\u4F1A\u3002\u5CA9\u77F3\u7CFB\u9B54\u517D\u64C5\u957F\u6E05\u7406\u584C\u65B9\u3002",
    durationHours: 6,
    families: ["stone"],
    roleTargets: ["expedition", "guard"],
    materialId: "ancient-gear",
    materialName: "\u8FDC\u53E4\u9F7F\u8F6E",
    medalBase: 10,
    starlightBase: 0
  },
  {
    id: "sky",
    name: "\u6D6E\u7A7A\u7FA4\u5C9B",
    description: "\u4E91\u5C42\u4E4B\u4E0A\u7684\u661F\u7802\u77FF\u8109\u3002\u98DE\u884C\u4E0E\u661F\u8FB0\u7CFB\u9B54\u517D\u80FD\u7A33\u5B9A\u822A\u7EBF\u3002",
    durationHours: 8,
    families: ["sky", "star"],
    roleTargets: ["starlight", "research"],
    materialId: "star-sand",
    materialName: "\u661F\u7802",
    medalBase: 12,
    starlightBase: 2
  }
];
var EXPEDITION = {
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
  exchangeStarlightWeekly: 2
};
var EXPEDITION_CHARACTER_BONUS = {
  evelyn: 15,
  coco: 5
};
var MONSTER_EVOLUTION = {
  maxStage: 3,
  shardCosts: [10, 20, 30],
  materialCosts: [
    { id: "starlight-wood", amount: 5 },
    { id: "ancient-gear", amount: 5 },
    { id: "star-sand", amount: 5 }
  ],
  postBonusPerStage: 0.01,
  expeditionFitPerStage: 2
};
function bannerCharacters(banner, rarity) {
  if (rarity === "UR") return banner.urPool;
  if (rarity === "SSR") return banner.ssrPool;
  if (rarity === "SR") return banner.srPool;
  return CHARACTERS.filter((character) => character.rarity === "R").map(
    (character) => character.id
  );
}

// src/version.ts
var RULES_VERSION = "3.0.0";
var BUILD_ID = "dev";
var CONTENT_HASH = "dev";

// src/economy.ts
var BASE_OFFLINE_CAP_SECONDS = 6 * 60 * 60;
var BASE_OFFLINE_EFFICIENCY = 0.35;
var MAX_OFFLINE_EFFICIENCY = 0.5;
var CLICK_COOLDOWN_MS = 3e4;
var CLICK_REWARD_SECONDS = 10 * 60;
var NEW_PLAYER_GOLD = 1200;
var NEW_PLAYER_CONTRACTS = 100;
var STARLIGHT_GIFT = 320;
var DAILY_CONTRACTS = 3;
function createNewSave(now = Date.now()) {
  let profileId = `profile-${now}-${Math.random().toString(36).slice(2)}`;
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      profileId = crypto.randomUUID();
    }
  } catch {
  }
  return {
    version: 3,
    rulesVersion: RULES_VERSION,
    profileId,
    gold: NEW_PLAYER_GOLD,
    contracts: NEW_PLAYER_CONTRACTS,
    starlightContracts: STARLIGHT_GIFT,
    memoryShards: 0,
    items: {},
    characters: { lysia: { owned: true, stars: 0, shards: 0 } },
    activeCharacter: "lysia",
    gacha: { totalPulls: 0, ssrPity: 0, srPity: 0, urPity: 0 },
    firstTenDone: false,
    lastSettledAt: now,
    lastClickAt: 0,
    lastDailyAt: 0,
    createdAt: now,
    expedition: defaultExpedition(todayKey(now), weekKey(now)),
    stats: {
      totalEarned: 0,
      totalClicks: 0,
      offlineClaims: 0,
      playSeconds: 0
    }
  };
}
function itemOwned(save, itemId) {
  return itemId in save.items;
}
function itemLevel(save, itemId) {
  return save.items[itemId] ?? -1;
}
function facilityRatePerHour(itemId, level) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item?.baseRatePerHour) return 0;
  return item.baseRatePerHour * Math.pow(item.rateGrowthFactor ?? 1.25, level);
}
function activeCharacterDef(save) {
  if (!save.activeCharacter) return null;
  return CHARACTER_BY_ID.get(save.activeCharacter) ?? null;
}
function globalBonusRate(save) {
  let bonus = 0;
  for (const item of ITEMS) {
    if (itemOwned(save, item.id) && item.globalBonus) bonus += item.globalBonus;
  }
  const active = activeCharacterDef(save);
  if (active) bonus += active.globalBonus;
  return bonus;
}
function postBonusFor(save, itemId) {
  const active = activeCharacterDef(save);
  if (!active) return 0;
  if (!active.post.facilities.includes(itemId)) return 0;
  const evolution = active.rarity === "R" ? Math.min(3, save.monsterEvolution?.[active.id] ?? 0) : 0;
  return active.post.bonus + evolution * MONSTER_EVOLUTION.postBonusPerStage;
}
function totalRatePerHour(save) {
  const global = globalBonusRate(save);
  let total = 0;
  for (const item of ITEMS) {
    if (item.type !== "facility") continue;
    const level = itemLevel(save, item.id);
    if (level < 0) continue;
    const base = facilityRatePerHour(item.id, level);
    total += base * (1 + global + postBonusFor(save, item.id));
  }
  return total;
}
function ratePerSecond(save) {
  return totalRatePerHour(save) / 3600;
}
function offlineCapSeconds(save) {
  let cap = BASE_OFFLINE_CAP_SECONDS;
  for (const item of ITEMS) {
    if (itemOwned(save, item.id) && item.offlineCapBonus) {
      cap += item.offlineCapBonus;
    }
  }
  return cap;
}
function offlineEfficiency(save) {
  let efficiency = BASE_OFFLINE_EFFICIENCY;
  const active = activeCharacterDef(save);
  if (active?.id === "noelle") efficiency += 0.05;
  if (active?.id === "hoshiori") efficiency += 0.05;
  if (active?.id === "evelyn") efficiency += 0.03;
  return Math.min(MAX_OFFLINE_EFFICIENCY, efficiency);
}
function upgradeCost(save, itemId, level) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item) return 0;
  const base = item.price * Math.pow(item.upgradeCostFactor ?? 1.65, level);
  const discount = save.characters["noelle"]?.owned ? 0.95 : 1;
  return Math.ceil(base * discount);
}
function canBuy(save, itemId) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item) return false;
  if (itemOwned(save, itemId)) return false;
  if (save.stats.totalEarned < item.unlockAt) return false;
  return save.gold >= item.price;
}
function canUpgrade(save, itemId) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || item.type !== "facility") return false;
  const level = itemLevel(save, itemId);
  if (level < 0) return false;
  if (level >= (item.maxLevel ?? 0)) return false;
  return save.gold >= upgradeCost(save, itemId, level);
}
function buyItem(save, itemId, now = Date.now()) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || !canBuy(save, itemId)) return null;
  return {
    ...save,
    gold: save.gold - item.price,
    items: { ...save.items, [itemId]: 0 },
    lastSettledAt: now
  };
}
function upgradeItem(save, itemId, now = Date.now()) {
  const item = ITEMS.find((entry) => entry.id === itemId);
  if (!item || item.type !== "facility" || !canUpgrade(save, itemId)) return null;
  const level = itemLevel(save, itemId);
  return {
    ...save,
    gold: save.gold - upgradeCost(save, itemId, level),
    items: { ...save.items, [itemId]: level + 1 },
    lastSettledAt: now
  };
}
function settleOffline(save, now = Date.now(), efficiencyOverride) {
  const elapsedMs = Math.max(0, now - save.lastSettledAt);
  const capMs = offlineCapSeconds(save) * 1e3;
  const effectiveMs = Math.min(elapsedMs, capMs);
  const efficiency = efficiencyOverride ?? offlineEfficiency(save);
  const rate = ratePerSecond(save);
  const gain = rate * (effectiveMs / 1e3) * efficiency;
  return {
    save: {
      ...save,
      gold: save.gold + gain,
      lastSettledAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gain,
        offlineClaims: save.stats.offlineClaims + (effectiveMs > 1e3 ? 1 : 0)
      }
    },
    report: {
      elapsedSeconds: elapsedMs / 1e3,
      effectiveSeconds: effectiveMs / 1e3,
      capped: elapsedMs > capMs,
      gain,
      ratePerSecond: rate,
      efficiency
    }
  };
}
function tick(save, now = Date.now()) {
  const elapsedMs = Math.max(0, now - save.lastSettledAt);
  if (elapsedMs <= 0) return save;
  const gain = ratePerSecond(save) * (elapsedMs / 1e3);
  return {
    ...save,
    gold: save.gold + gain,
    lastSettledAt: now,
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + gain,
      playSeconds: save.stats.playSeconds + elapsedMs / 1e3
    }
  };
}
function clickReward(save, now = Date.now()) {
  const remaining = save.lastClickAt + CLICK_COOLDOWN_MS - now;
  if (remaining > 0) return null;
  const active = activeCharacterDef(save);
  const clickBonus = active?.id === "coco" ? 1.1 : 1;
  const gain = Math.max(5, ratePerSecond(save) * CLICK_REWARD_SECONDS) * clickBonus;
  return {
    save: {
      ...save,
      gold: save.gold + gain,
      lastClickAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gain,
        totalClicks: save.stats.totalClicks + 1
      }
    },
    gain,
    cooldownMs: CLICK_COOLDOWN_MS
  };
}
function dailyBonus(save, now = Date.now()) {
  const today = todayKey(now);
  const last = save.lastDailyAt ? todayKey(save.lastDailyAt) : "";
  if (today === last) {
    return { save, claimed: false, contracts: 0, gold: 0 };
  }
  const gold = Math.max(50, Math.round(ratePerSecond(save) * CLICK_REWARD_SECONDS));
  return {
    save: {
      ...save,
      gold: save.gold + gold,
      contracts: save.contracts + DAILY_CONTRACTS,
      lastDailyAt: now,
      stats: {
        ...save.stats,
        totalEarned: save.stats.totalEarned + gold
      }
    },
    claimed: true,
    contracts: DAILY_CONTRACTS,
    gold
  };
}
function todayKey(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}
function ensureDailyTasks(save, now = Date.now()) {
  const date = todayKey(now);
  if (save.dailyTasks?.date === date) return save;
  const hasCharacter = Object.values(save.characters).some(
    (character) => character.owned
  );
  const dayIndex = Math.floor(now / 864e5);
  const rotated = ["buy", "equip", "pull"][dayIndex % 3];
  const third = rotated === "equip" && !hasCharacter || rotated === "pull" && save.contracts < 10 ? "buy" : rotated;
  const ids = ["click", "upgrade", third];
  return {
    ...save,
    dailyTasks: {
      date,
      tasks: ids.map((id) => {
        const def = DAILY_TASKS.find((entry) => entry.id === id) ?? DAILY_TASKS[0];
        return {
          id: def.id,
          progress: 0,
          target: def.target,
          claimed: false
        };
      })
    }
  };
}
function markDailyTask(save, id, now = Date.now()) {
  const current = ensureDailyTasks(save, now);
  const dailyTasks = current.dailyTasks;
  if (!dailyTasks) return current;
  return {
    ...current,
    dailyTasks: {
      ...dailyTasks,
      tasks: dailyTasks.tasks.map(
        (task) => task.id === id && !task.claimed ? { ...task, progress: Math.min(task.target, task.progress + 1) } : task
      )
    }
  };
}
function claimDailyTask(save, id, now = Date.now()) {
  const current = ensureDailyTasks(save, now);
  const dailyTasks = current.dailyTasks;
  if (!dailyTasks) return null;
  const task = dailyTasks.tasks.find((entry) => entry.id === id);
  const def = DAILY_TASKS.find((entry) => entry.id === id);
  if (!task || !def || task.claimed || task.progress < task.target) {
    return null;
  }
  return {
    ...current,
    gold: current.gold + def.rewardGold,
    contracts: current.contracts + def.rewardContracts,
    dailyTasks: {
      ...dailyTasks,
      tasks: dailyTasks.tasks.map(
        (entry) => entry.id === id ? { ...entry, claimed: true } : entry
      )
    },
    stats: {
      ...current.stats,
      totalEarned: current.stats.totalEarned + def.rewardGold
    }
  };
}
function claimWeeklyGoalReward(save, tier, week, progress) {
  if (progress < tier.threshold) return null;
  const claimed = save.weeklyGoal?.week === week ? save.weeklyGoal.claimed ?? [] : [];
  if (claimed.includes(tier.id)) return null;
  return {
    ...save,
    gold: save.gold + tier.gold,
    contracts: save.contracts + tier.contracts,
    starlightContracts: (save.starlightContracts ?? 0) + tier.starlight,
    weeklyGoal: { week, claimed: [...claimed, tier.id] },
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + tier.gold
    }
  };
}
function claimMonsterMilestone(save, milestone) {
  const owned = CHARACTERS.filter(
    (character) => character.rarity === "R" && save.characters[character.id]?.owned
  ).length;
  if (owned < milestone.count) return null;
  if (save.claimedMonsterMilestones?.includes(milestone.count)) return null;
  return {
    ...save,
    gold: save.gold + milestone.gold,
    contracts: save.contracts + milestone.contracts,
    claimedMonsterMilestones: [
      ...save.claimedMonsterMilestones ?? [],
      milestone.count
    ],
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + milestone.gold
    }
  };
}
function randomFloat() {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return array[0] / 2 ** 32;
}
function starCostFor(characterId, stars) {
  const def = CHARACTER_BY_ID.get(characterId);
  const base = def?.rarity === "UR" ? 100 : def?.rarity === "SSR" ? 60 : def?.rarity === "SR" ? 20 : 10;
  return base * (stars + 1);
}
function canStarUp(save, characterId) {
  const current = save.characters[characterId];
  if (!current?.owned) return false;
  if (current.stars >= 3) return false;
  return current.shards >= starCostFor(characterId, current.stars);
}
function starUp(save, characterId) {
  if (!canStarUp(save, characterId)) return null;
  const current = save.characters[characterId];
  return {
    ...save,
    characters: {
      ...save.characters,
      [characterId]: {
        ...current,
        stars: current.stars + 1,
        shards: current.shards - starCostFor(characterId, current.stars)
      }
    }
  };
}
function equipCharacter(save, characterId) {
  if (!save.characters[characterId]?.owned) return null;
  return { ...save, activeCharacter: characterId };
}
function shardsFor(rarity) {
  if (rarity === "UR") return GACHA.urShards;
  if (rarity === "SSR") return GACHA.ssrShards;
  if (rarity === "SR") return GACHA.srShards;
  return GACHA.rShards;
}
function grantBannerCharacter(characters, rarity, banner, forceUp) {
  const pool = bannerCharacters(banner, rarity);
  const upId = rarity === "UR" ? banner.up?.urId : rarity === "SSR" ? banner.up?.ssrId : void 0;
  let characterId;
  if (upId) {
    const others = pool.filter((id) => id !== upId);
    const shouldUp = forceUp || others.length === 0 || randomFloat() < 0.5;
    characterId = shouldUp ? upId : others[Math.floor(randomFloat() * others.length)];
  } else {
    const fallback = CHARACTERS.filter(
      (entry) => entry.rarity === rarity
    ).map((entry) => entry.id);
    const candidates = pool.length > 0 ? pool : fallback;
    characterId = candidates[Math.floor(randomFloat() * candidates.length)];
  }
  const current = characters[characterId] ?? {
    owned: false,
    stars: 0,
    shards: 0
  };
  if (!current.owned) {
    characters[characterId] = { ...current, owned: true };
    return {
      kind: "character",
      characterId,
      rarity,
      isNew: true,
      shards: 0
    };
  }
  const add = shardsFor(rarity);
  characters[characterId] = {
    ...current,
    shards: current.shards + add
  };
  return {
    kind: "character",
    characterId,
    rarity,
    isNew: false,
    shards: add
  };
}
function emptyPity() {
  return {
    pulls: 0,
    ssrPity: 0,
    srPity: 0,
    urPity: 0
  };
}
function bannerPity(save, bannerId) {
  if (bannerId === "standard") {
    return {
      pulls: save.gacha.totalPulls,
      ssrPity: save.gacha.ssrPity,
      srPity: save.gacha.srPity,
      urPity: save.gacha.urPity ?? 0
    };
  }
  return save.banners?.[bannerId] ?? emptyPity();
}
function bannerCurrency(save, banner) {
  return banner.currency === "starlight" ? save.starlightContracts ?? 0 : save.contracts;
}
function ensureBannerSave(save) {
  let next = save;
  const legacy = next.banners?.starlight;
  if (legacy) {
    const banners = { ...next.banners ?? {} };
    delete banners.starlight;
    next = {
      ...next,
      gacha: {
        ...next.gacha,
        totalPulls: next.gacha.totalPulls + legacy.pulls,
        ssrPity: Math.max(next.gacha.ssrPity, legacy.ssrPity),
        srPity: Math.max(next.gacha.srPity, legacy.srPity),
        urPity: Math.max(next.gacha.urPity ?? 0, legacy.urPity)
      },
      banners
    };
  }
  if (typeof next.starlightContracts === "number") return next;
  return { ...next, starlightContracts: STARLIGHT_GIFT };
}
function eventStoryViewedChapters(save, storyId) {
  const story = EVENT_STORIES[storyId];
  if (!story) return [];
  const viewed = save.eventStoriesViewed ?? [];
  return story.chapters.map((chapter) => chapter.id).filter((chapterId) => viewed.includes(chapterId));
}
function completeEventStoryChapter(save, storyId, chapterId) {
  const story = EVENT_STORIES[storyId];
  if (!story) return save;
  const index = story.chapters.findIndex((chapter) => chapter.id === chapterId);
  if (index < 0) return save;
  const viewed = save.eventStoriesViewed ?? [];
  if (viewed.includes(chapterId)) return save;
  if (index > 0 && !viewed.includes(story.chapters[index - 1].id)) return save;
  return {
    ...save,
    eventStoriesViewed: [...viewed, chapterId]
  };
}
function claimEventStoryReward(save, storyId) {
  const story = EVENT_STORIES[storyId];
  if (!story) return save;
  const viewed = save.eventStoriesViewed ?? [];
  if (!story.chapters.every((chapter) => viewed.includes(chapter.id))) {
    return save;
  }
  const claimed = save.eventStoryRewardsClaimed ?? [];
  if (claimed.includes(storyId)) return save;
  return {
    ...save,
    gold: save.gold + story.reward.gold,
    starlightContracts: (save.starlightContracts ?? 0) + (story.reward.starlight ?? 0),
    eventStoryRewardsClaimed: [...claimed, storyId]
  };
}
function pull(save, count, bannerId = "standard", now = Date.now(), random = randomFloat) {
  const banner = BANNER_BY_ID.get(bannerId);
  if (!banner) return { ok: false, error: "\u5361\u6C60\u4E0D\u5B58\u5728" };
  if (bannerIsEnded(banner, now)) {
    return { ok: false, error: "\u672C\u671F\u6D3B\u52A8\u5DF2\u7ED3\u675F" };
  }
  const cost = count === 10 ? banner.costTen : banner.costSingle;
  if (bannerCurrency(save, banner) < cost) {
    return {
      ok: false,
      error: banner.currency === "starlight" ? "\u661F\u7F18\u5951\u7EA6\u4E0D\u8DB3" : "\u62DB\u52DF\u5951\u7EA6\u4E0D\u8DB3"
    };
  }
  const pity = { ...bannerPity(save, bannerId) };
  const characters = { ...save.characters };
  const results = [];
  const roll = () => {
    pity.pulls += 1;
    pity.ssrPity += 1;
    pity.srPity += 1;
    pity.urPity += 1;
    let rarity;
    let fromPity = false;
    const allowUR = banner.allowUR === true;
    const urRate = allowUR ? GACHA.urRate : 0;
    if (allowUR && pity.urPity >= GACHA.urHardPity) {
      rarity = "UR";
      fromPity = true;
    } else if (pity.ssrPity >= GACHA.ssrHardPity) {
      rarity = "SSR";
      fromPity = true;
    } else {
      const baseSsrRate = GACHA.ssrRate + (allowUR ? 0 : GACHA.urRate);
      const ssrChance = pity.ssrPity >= GACHA.ssrSoftPity ? Math.min(
        1 - urRate,
        baseSsrRate + (pity.ssrPity - GACHA.ssrSoftPity + 1) * 0.02
      ) : baseSsrRate;
      const rollValue = random();
      if (rollValue < urRate) {
        rarity = "UR";
      } else if (rollValue < urRate + ssrChance) {
        rarity = "SSR";
      } else if (pity.srPity >= GACHA.srSoftPity) {
        rarity = "SR";
      } else if (rollValue < urRate + ssrChance + GACHA.srRate) {
        rarity = "SR";
      } else {
        rarity = "R";
      }
    }
    if (rarity === "UR") {
      pity.urPity = 0;
      pity.ssrPity = 0;
      pity.srPity = 0;
    } else if (rarity === "SSR") {
      pity.ssrPity = 0;
      pity.srPity = 0;
    } else if (rarity === "SR") {
      pity.srPity = 0;
    }
    return { rarity, fromPity };
  };
  for (let i = 0; i < count; i += 1) {
    const rolled = roll();
    results.push(
      grantBannerCharacter(
        characters,
        rolled.rarity,
        banner,
        rolled.fromPity
      )
    );
  }
  const firstTen = count === 10 && banner.id === "standard" && !save.firstTenDone;
  if (firstTen && !results.some(
    (result) => result.kind === "character" && (result.rarity === "SSR" || result.rarity === "UR")
  )) {
    results.pop();
    results.push(grantBannerCharacter(characters, "SSR", banner, false));
  }
  if (count === 10 && !results.some(
    (result) => result.kind === "character" && (result.rarity === "SR" || result.rarity === "SSR" || result.rarity === "UR")
  )) {
    results.pop();
    results.push(grantBannerCharacter(characters, "SR", banner, false));
  }
  const nextSave = {
    ...save,
    contracts: banner.currency === "contract" ? save.contracts - cost : save.contracts,
    starlightContracts: banner.currency === "starlight" ? (save.starlightContracts ?? 0) - cost : save.starlightContracts,
    characters,
    lastSettledAt: Date.now(),
    ...firstTen ? { firstTenDone: true } : {},
    ...banner.id === "standard" ? {
      gacha: {
        totalPulls: pity.pulls,
        ssrPity: pity.ssrPity,
        srPity: pity.srPity,
        urPity: pity.urPity
      }
    } : {
      banners: {
        ...save.banners ?? {},
        [banner.id]: pity
      }
    }
  };
  return {
    ok: true,
    save: nextSave,
    results,
    cost,
    pityAfter: pity.ssrPity
  };
}
function weekKey(now = Date.now()) {
  const date = new Date(now);
  const d = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() - (day - 1));
  return d.toISOString().slice(0, 10);
}
function defaultExpedition(day, week) {
  return {
    active: null,
    medals: 0,
    materials: {},
    goldDay: day,
    goldToday: 0,
    week,
    starlightThisWeek: 0,
    exchangeWeek: week,
    exchangeContractThisWeek: 0,
    exchangeStarlightThisWeek: 0,
    shopDay: day,
    shopGoldToday: 0,
    shopWeek: week,
    shopContractThisWeek: 0,
    shopStarlightThisWeek: 0
  };
}
function ensureExpeditionSave(save, now = Date.now()) {
  const day = todayKey(now);
  const week = weekKey(now);
  const current = save.expedition ?? defaultExpedition(day, week);
  const sameDay = current.goldDay === day;
  const sameWeek = current.week === week;
  const sameExchangeWeek = current.exchangeWeek === week;
  const sameShopDay = current.shopDay === day;
  const sameShopWeek = current.shopWeek === week;
  return {
    ...save,
    expedition: {
      ...current,
      goldDay: day,
      goldToday: sameDay ? current.goldToday : 0,
      week,
      starlightThisWeek: sameWeek ? current.starlightThisWeek : 0,
      exchangeWeek: week,
      exchangeContractThisWeek: sameExchangeWeek ? current.exchangeContractThisWeek : 0,
      exchangeStarlightThisWeek: sameExchangeWeek ? current.exchangeStarlightThisWeek : 0,
      shopDay: day,
      shopGoldToday: sameShopDay ? current.shopGoldToday : 0,
      shopWeek: week,
      shopContractThisWeek: sameShopWeek ? current.shopContractThisWeek : 0,
      shopStarlightThisWeek: sameShopWeek ? current.shopStarlightThisWeek : 0
    }
  };
}
function expeditionFit(save, locationId, characterId, monsterIds) {
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId
  );
  const character = CHARACTER_BY_ID.get(characterId);
  if (!location || !character) return null;
  if (!save.characters[characterId]?.owned) return null;
  if (monsterIds.length !== 2) return null;
  if (monsterIds[0] === monsterIds[1]) return null;
  const validMonsters = monsterIds.every((id) => {
    const monster2 = CHARACTER_BY_ID.get(id);
    return monster2?.rarity === "R" && Boolean(save.characters[id]?.owned);
  });
  if (!validMonsters) return null;
  let score = EXPEDITION.baseFit;
  const roleMatched = location.roleTargets.includes(character.post.target);
  if (roleMatched) score += EXPEDITION.roleMatchBonus;
  const families = monsterIds.map((id) => MONSTER_FAMILY[id]).filter((family) => Boolean(family));
  const familyMatches = families.filter(
    (family) => location.families.includes(family)
  ).length;
  score += familyMatches * EXPEDITION.familyMatchBonus;
  score += monsterIds.reduce(
    (sum, id) => sum + (save.monsterEvolution?.[id] ?? 0) * 2,
    0
  );
  const sameFamily = families.length === 2 && families[0] === families[1];
  if (sameFamily) score += EXPEDITION.sameFamilyBonus;
  if (familyMatches === 2) score += EXPEDITION.bothMatchBonus;
  score += EXPEDITION_CHARACTER_BONUS[characterId] ?? 0;
  score = Math.min(EXPEDITION.maxFit, score);
  const grade = score >= 80 ? "S" : score >= 60 ? "A" : score >= 40 ? "B" : "C";
  const multiplier = grade === "S" ? 1.35 : grade === "A" ? 1.2 : grade === "B" ? 1.1 : 1;
  return {
    score,
    grade,
    multiplier,
    roleMatched,
    familyMatches,
    sameFamily
  };
}
function bestExpeditionTeam(save, locationId) {
  const girls = CHARACTERS.filter(
    (character) => character.rarity !== "R" && save.characters[character.id]?.owned
  );
  const monsters = CHARACTERS.filter(
    (character) => character.rarity === "R" && save.characters[character.id]?.owned
  );
  let best = null;
  for (const girl of girls) {
    for (let i = 0; i < monsters.length; i += 1) {
      for (let j = i + 1; j < monsters.length; j += 1) {
        const fit = expeditionFit(save, locationId, girl.id, [
          monsters[i].id,
          monsters[j].id
        ]);
        if (!fit) continue;
        if (!best || fit.score > best.fit.score) {
          best = {
            characterId: girl.id,
            monsterIds: [monsters[i].id, monsters[j].id],
            fit
          };
        }
      }
    }
  }
  return best;
}
function startExpedition(save, locationId, characterId, monsterIds, now = Date.now()) {
  const state = ensureExpeditionSave(save, now);
  if (state.expedition?.active) {
    return { ok: false, error: "\u5DF2\u6709\u4E00\u652F\u961F\u4F0D\u5728\u8FDC\u5F81\u4E2D" };
  }
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId
  );
  if (!location) return { ok: false, error: "\u8FDC\u5F81\u5730\u70B9\u4E0D\u5B58\u5728" };
  if (!expeditionFit(state, locationId, characterId, monsterIds)) {
    return { ok: false, error: "\u961F\u4F0D\u914D\u7F6E\u65E0\u6548" };
  }
  const active = {
    locationId,
    characterId,
    monsterIds,
    startedAt: now,
    endsAt: now + location.durationHours * 60 * 60 * 1e3
  };
  return {
    ok: true,
    save: {
      ...state,
      expedition: {
        ...state.expedition,
        active
      }
    }
  };
}
function expeditionRewardPreview(save, locationId, characterId, monsterIds, now = Date.now()) {
  const state = ensureExpeditionSave(save, now);
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.id === locationId
  );
  const expedition = state.expedition;
  const fit = expeditionFit(state, locationId, characterId, monsterIds);
  if (!location || !expedition || !fit) return null;
  const rate = ratePerSecond(state);
  const goldCap = rate * EXPEDITION.goldDailyHours * 3600;
  const gold = Math.max(
    0,
    Math.min(
      rate * EXPEDITION.goldPerRunHours * 3600,
      goldCap - expedition.goldToday
    )
  );
  const medals = Math.round(location.medalBase * fit.multiplier);
  const materialAmount = fit.grade === "S" ? 4 : fit.grade === "A" ? 3 : fit.grade === "B" ? 2 : 1;
  const starlight = location.starlightBase > 0 ? Math.max(
    0,
    Math.min(
      Math.round(location.starlightBase * fit.multiplier),
      EXPEDITION.starlightWeeklyCap - expedition.starlightThisWeek
    )
  ) : 0;
  const explorePoints = fit.grade === "S" ? 120 : fit.grade === "A" ? 90 : fit.grade === "B" ? 70 : 50;
  return {
    gold: Math.floor(gold),
    medals,
    materialId: location.materialId,
    materialName: location.materialName,
    materialAmount,
    starlight,
    explorePoints,
    grade: fit.grade
  };
}
function claimExpedition(save, now = Date.now()) {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition;
  const active = expedition?.active;
  if (!expedition || !active || now < active.endsAt) return null;
  const reward = expeditionRewardPreview(
    state,
    active.locationId,
    active.characterId,
    active.monsterIds,
    now
  );
  if (!reward) return null;
  const week = weekKey(now);
  const weekExplore = state.exploreWeek?.week === week ? state.exploreWeek.score : 0;
  return {
    save: {
      ...state,
      gold: state.gold + reward.gold,
      starlightContracts: (state.starlightContracts ?? 0) + reward.starlight,
      explorePoints: (state.explorePoints ?? 0) + reward.explorePoints,
      exploreWeek: {
        week,
        score: weekExplore + reward.explorePoints
      },
      expedition: {
        ...expedition,
        active: null,
        medals: expedition.medals + reward.medals,
        materials: {
          ...expedition.materials,
          [reward.materialId]: (expedition.materials[reward.materialId] ?? 0) + reward.materialAmount
        },
        goldToday: expedition.goldToday + reward.gold,
        starlightThisWeek: expedition.starlightThisWeek + reward.starlight
      },
      stats: {
        ...state.stats,
        totalEarned: state.stats.totalEarned + reward.gold
      }
    },
    reward
  };
}
function exchangeExpedition(save, kind, now = Date.now()) {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition;
  const isContract = kind === "contract";
  const cost = isContract ? EXPEDITION.exchangeContractCost : EXPEDITION.exchangeStarlightCost;
  const amount = isContract ? EXPEDITION.exchangeContractAmount : EXPEDITION.exchangeStarlightAmount;
  const used = isContract ? expedition.exchangeContractThisWeek : expedition.exchangeStarlightThisWeek;
  const limit = isContract ? EXPEDITION.exchangeContractWeekly : EXPEDITION.exchangeStarlightWeekly;
  if (used >= limit) return { ok: false, error: "\u672C\u5468\u5151\u6362\u6B21\u6570\u5DF2\u7528\u5B8C" };
  if (expedition.medals < cost) return { ok: false, error: "\u8FDC\u5F81\u52CB\u7AE0\u4E0D\u8DB3" };
  return {
    ok: true,
    save: {
      ...state,
      contracts: state.contracts + (isContract ? amount : 0),
      starlightContracts: (state.starlightContracts ?? 0) + (isContract ? 0 : amount),
      expedition: {
        ...expedition,
        medals: expedition.medals - cost,
        ...isContract ? { exchangeContractThisWeek: used + 1 } : { exchangeStarlightThisWeek: used + 1 }
      }
    }
  };
}
function monsterEvolutionStage(save, monsterId) {
  if (CHARACTER_BY_ID.get(monsterId)?.rarity !== "R") return 0;
  return Math.min(
    MONSTER_EVOLUTION.maxStage,
    save.monsterEvolution?.[monsterId] ?? 0
  );
}
function monsterEvolutionCost(save, monsterId) {
  const stage = monsterEvolutionStage(save, monsterId);
  if (stage >= MONSTER_EVOLUTION.maxStage) return null;
  const material = MONSTER_EVOLUTION.materialCosts[stage] ?? MONSTER_EVOLUTION.materialCosts[0];
  const location = EXPEDITION_LOCATIONS.find(
    (entry) => entry.materialId === material.id
  );
  return {
    stage,
    shards: MONSTER_EVOLUTION.shardCosts[stage] ?? 0,
    materialId: material.id,
    materialName: location?.materialName ?? material.id,
    materialAmount: material.amount
  };
}
function canEvolveMonster(save, monsterId) {
  const character = CHARACTER_BY_ID.get(monsterId);
  if (character?.rarity !== "R") {
    return { ok: false, error: "\u53EA\u6709\u9B54\u517D\u53EF\u4EE5\u8FDB\u5316" };
  }
  if (!save.characters[monsterId]?.owned) {
    return { ok: false, error: "\u5C1A\u672A\u83B7\u5F97\u8BE5\u9B54\u517D" };
  }
  const cost = monsterEvolutionCost(save, monsterId);
  if (!cost) return { ok: false, error: "\u5DF2\u7ECF\u6EE1\u9636" };
  if ((save.characters[monsterId]?.shards ?? 0) < cost.shards) {
    return { ok: false, error: `\u9B54\u517D\u4FE1\u7269\u4E0D\u8DB3\uFF08\u9700\u8981 ${cost.shards}\uFF09` };
  }
  const material = save.expedition?.materials?.[cost.materialId] ?? 0;
  if (material < cost.materialAmount) {
    return {
      ok: false,
      error: `${cost.materialName}\u4E0D\u8DB3\uFF08\u9700\u8981 ${cost.materialAmount}\uFF09`
    };
  }
  return { ok: true };
}
function evolveMonster(save, monsterId) {
  const check = canEvolveMonster(save, monsterId);
  const cost = monsterEvolutionCost(save, monsterId);
  const expedition = save.expedition;
  if (!check.ok || !cost || !expedition) return null;
  return {
    ...save,
    characters: {
      ...save.characters,
      [monsterId]: {
        ...save.characters[monsterId],
        shards: (save.characters[monsterId]?.shards ?? 0) - cost.shards
      }
    },
    expedition: {
      ...expedition,
      materials: {
        ...expedition.materials,
        [cost.materialId]: (expedition.materials[cost.materialId] ?? 0) - cost.materialAmount
      }
    },
    monsterEvolution: {
      ...save.monsterEvolution ?? {},
      [monsterId]: cost.stage + 1
    }
  };
}
var AFFECTION_REWARDS = [
  { threshold: 20, gold: 100, contracts: 1 },
  { threshold: 40, gold: 200, contracts: 1 },
  { threshold: 60, gold: 300, contracts: 2 },
  { threshold: 80, gold: 400, contracts: 2 },
  { threshold: 100, gold: 500, contracts: 3 }
];
function affectionRewardReady(save, characterId) {
  const character = save.characters[characterId];
  if (!character?.owned) return false;
  const claimed = save.affectionRewards?.[characterId] ?? [];
  return AFFECTION_REWARDS.some(
    (reward) => (character.affection ?? 0) >= reward.threshold && !claimed.includes(reward.threshold)
  );
}
function claimAffectionReward(save, characterId) {
  const character = save.characters[characterId];
  if (!character?.owned) return null;
  const claimed = save.affectionRewards?.[characterId] ?? [];
  const pending = AFFECTION_REWARDS.filter(
    (reward) => (character.affection ?? 0) >= reward.threshold && !claimed.includes(reward.threshold)
  );
  if (pending.length === 0) return null;
  const gold = pending.reduce((sum, reward) => sum + reward.gold, 0);
  const contracts = pending.reduce(
    (sum, reward) => sum + reward.contracts,
    0
  );
  return {
    ...save,
    gold: save.gold + gold,
    contracts: save.contracts + contracts,
    affectionRewards: {
      ...save.affectionRewards ?? {},
      [characterId]: [
        ...claimed,
        ...pending.map((reward) => reward.threshold)
      ]
    },
    stats: {
      ...save.stats,
      totalEarned: save.stats.totalEarned + gold
    }
  };
}
var EXPEDITION_SHOP = {
  gold: {
    label: "5000 \u91D1\u5E01",
    materialId: "starlight-wood",
    materialAmount: 10,
    limit: 2
  },
  contract: {
    label: "5 \u62DB\u52DF\u5951\u7EA6",
    materialId: "ancient-gear",
    materialAmount: 10,
    limit: 3
  },
  starlight: {
    label: "5 \u661F\u7F18\u5951\u7EA6",
    materialId: "star-sand",
    materialAmount: 10,
    limit: 2
  }
};
function exchangeExpeditionShop(save, kind, now = Date.now()) {
  const state = ensureExpeditionSave(save, now);
  const expedition = state.expedition;
  const def = EXPEDITION_SHOP[kind];
  const material = expedition.materials[def.materialId] ?? 0;
  if (material < def.materialAmount) {
    const location = EXPEDITION_LOCATIONS.find(
      (entry) => entry.materialId === def.materialId
    );
    return {
      ok: false,
      error: `${location?.materialName ?? def.materialId}\u4E0D\u8DB3`
    };
  }
  const used = kind === "gold" ? expedition.shopGoldToday : kind === "contract" ? expedition.shopContractThisWeek : expedition.shopStarlightThisWeek;
  if (used >= def.limit) {
    return { ok: false, error: "\u5151\u6362\u6B21\u6570\u5DF2\u7528\u5B8C" };
  }
  const gold = kind === "gold" ? 5e3 : 0;
  const contracts = kind === "contract" ? 5 : 0;
  const starlight = kind === "starlight" ? 5 : 0;
  return {
    ok: true,
    save: {
      ...state,
      gold: state.gold + gold,
      contracts: state.contracts + contracts,
      starlightContracts: (state.starlightContracts ?? 0) + starlight,
      expedition: {
        ...expedition,
        materials: {
          ...expedition.materials,
          [def.materialId]: material - def.materialAmount
        },
        ...kind === "gold" ? { shopGoldToday: used + 1 } : kind === "contract" ? { shopContractThisWeek: used + 1 } : { shopStarlightThisWeek: used + 1 }
      },
      stats: {
        ...state.stats,
        totalEarned: state.stats.totalEarned + gold
      }
    }
  };
}
function formatNumber(value) {
  if (!Number.isFinite(value)) return "0";
  if (value < 1e4) return Math.floor(value).toString();
  if (value < 1e8) return `${(value / 1e4).toFixed(1)}\u4E07`;
  if (value < 1e12) return `${(value / 1e8).toFixed(2)}\u4EBF`;
  return `${(value / 1e12).toFixed(2)}\u4E07\u4EBF`;
}
function formatPercent(value) {
  return `${Math.round(value * 100)}%`;
}
function formatDuration(seconds) {
  const totalMinutes = Math.floor(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours <= 0) return `${Math.max(0, totalMinutes)} \u5206\u949F`;
  if (minutes <= 0) return `${hours} \u5C0F\u65F6`;
  return `${hours} \u5C0F\u65F6 ${minutes} \u5206`;
}
function characterName(characterId) {
  return CHARACTER_BY_ID.get(characterId)?.name ?? characterId;
}
function affectionLevel(affection = 0) {
  return Math.min(5, Math.floor(affection / 20));
}
function addAffection(save, amount = 1) {
  const activeId = save.activeCharacter;
  if (!activeId) return save;
  const current = save.characters[activeId];
  if (!current?.owned) return save;
  return {
    ...save,
    characters: {
      ...save.characters,
      [activeId]: {
        ...current,
        affection: Math.min(100, (current.affection ?? 0) + amount)
      }
    }
  };
}

// src/actions.ts
var ONLINE_WINDOW_MS = 18e4;
var MAX_CLICK_BATCH = 10;
function reject(code, message) {
  return { ok: false, code, message };
}
function settleForAction(state, now) {
  const elapsed = Math.max(0, now - state.lastSettledAt);
  const efficiency = elapsed <= ONLINE_WINDOW_MS ? 1 : offlineEfficiency(state);
  return settleOffline(state, now, efficiency);
}
function cleanName(value) {
  if (typeof value !== "string") return null;
  const name = value.replace(/[\u0000-\u001f\u007f<>]/g, "").trim().slice(0, 16);
  return name.length >= 2 ? name : null;
}
function applyAction(state, action, ctx) {
  const now = Math.max(ctx.now, state.lastSettledAt);
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return reject("INVALID_ACTION", "\u52A8\u4F5C\u683C\u5F0F\u65E0\u6548");
  }
  const settled = settleForAction(state, now);
  let next = settled.save;
  let result = null;
  switch (action.type) {
    case "session.enter": {
      result = { report: settled.report };
      break;
    }
    case "click.batch": {
      const requested = Math.floor(Number(action.count));
      if (!Number.isFinite(requested) || requested < 1) {
        return reject("INVALID_ACTION", "\u70B9\u51FB\u6B21\u6570\u65E0\u6548");
      }
      const count = Math.min(MAX_CLICK_BATCH, requested);
      const last = next.lastClickAt;
      const available = last <= 0 ? 1 : Math.floor((now - last) / CLICK_COOLDOWN_MS);
      const accepted = Math.min(count, available);
      if (accepted < 1) return reject("ACTION_REJECTED", "\u70B9\u51FB\u51B7\u5374\u4E2D");
      const active = activeCharacterDef(next);
      const bonus = active?.id === "coco" ? 1.1 : 1;
      const gain = Math.max(5, ratePerSecond(next) * CLICK_REWARD_SECONDS) * bonus * accepted;
      next = {
        ...next,
        gold: next.gold + gain,
        lastClickAt: last <= 0 ? now : last + accepted * CLICK_COOLDOWN_MS,
        stats: {
          ...next.stats,
          totalEarned: next.stats.totalEarned + gain,
          totalClicks: next.stats.totalClicks + accepted
        }
      };
      next = markDailyTask(addAffection(next), "click");
      result = { gain, accepted, requested: count };
      break;
    }
    case "item.buy": {
      const bought = buyItem(next, action.itemId, now);
      if (!bought) return reject("ACTION_REJECTED", "\u65E0\u6CD5\u8D2D\u4E70\u8BE5\u7269\u54C1");
      next = markDailyTask(addAffection(bought), "buy");
      result = { itemId: action.itemId };
      break;
    }
    case "item.upgrade": {
      const upgraded = upgradeItem(next, action.itemId, now);
      if (!upgraded) return reject("ACTION_REJECTED", "\u65E0\u6CD5\u5347\u7EA7\u8BE5\u8BBE\u65BD");
      next = markDailyTask(addAffection(upgraded), "upgrade");
      result = { itemId: action.itemId };
      break;
    }
    case "gacha.pull": {
      if (action.count !== 1 && action.count !== 10) {
        return reject("INVALID_ACTION", "\u62BD\u5361\u6B21\u6570\u53EA\u80FD\u662F 1 \u6216 10");
      }
      if (!BANNER_BY_ID.has(action.bannerId)) {
        return reject("ACTION_REJECTED", "\u5361\u6C60\u4E0D\u5B58\u5728");
      }
      const outcome = pull(
        next,
        action.count,
        action.bannerId,
        now,
        ctx.random
      );
      if (!outcome.ok) return reject("ACTION_REJECTED", outcome.error);
      next = markDailyTask(addAffection(outcome.save), "pull");
      result = {
        results: outcome.results,
        cost: outcome.cost,
        pityAfter: outcome.pityAfter
      };
      break;
    }
    case "character.equip": {
      const equipped = equipCharacter(next, action.characterId);
      if (!equipped) return reject("ACTION_REJECTED", "\u5C1A\u672A\u62E5\u6709\u8BE5\u89D2\u8272");
      next = markDailyTask(equipped, "equip");
      result = { characterId: action.characterId };
      break;
    }
    case "character.starUp": {
      const starred = starUp(next, action.characterId);
      if (!starred) return reject("ACTION_REJECTED", "\u65E0\u6CD5\u5347\u661F");
      next = starred;
      result = { characterId: action.characterId };
      break;
    }
    case "daily.claim": {
      const daily = dailyBonus(next, now);
      if (!daily.claimed) return reject("ACTION_REJECTED", "\u4ECA\u65E5\u5956\u52B1\u5DF2\u9886\u53D6");
      next = daily.save;
      result = { gold: daily.gold, contracts: daily.contracts };
      break;
    }
    case "dailyTask.claim": {
      const claimed = claimDailyTask(next, action.taskId, now);
      if (!claimed) return reject("ACTION_REJECTED", "\u4EFB\u52A1\u5C1A\u672A\u5B8C\u6210\u6216\u5DF2\u9886\u53D6");
      next = claimed;
      result = { taskId: action.taskId };
      break;
    }
    case "weekly.claim": {
      const personalTier = PERSONAL_WEEKLY_TIERS.find(
        (entry) => entry.id === action.tierId
      );
      const globalTier = WEEKLY_GOAL_TIERS.find(
        (entry) => entry.id === action.tierId
      );
      const tier = personalTier ?? globalTier;
      if (!tier) return reject("ACTION_REJECTED", "\u5468\u76EE\u6807\u4E0D\u5B58\u5728");
      const week = weekKey(now);
      const personal = Number.isFinite(ctx.personalWeekScore) ? ctx.personalWeekScore : next.exploreWeek?.week === week ? next.exploreWeek.score : 0;
      if (!personalTier && personal < 1) {
        return reject("ACTION_REJECTED", "\u672C\u5468\u5B8C\u6210\u4E00\u6B21\u8FDC\u5F81\u540E\u624D\u80FD\u9886\u53D6\u5168\u670D\u5956\u52B1");
      }
      const progress = personalTier ? personal : ctx.weeklyProgress ?? 0;
      const claimed = claimWeeklyGoalReward(next, tier, week, progress);
      if (!claimed) return reject("ACTION_REJECTED", "\u6761\u4EF6\u672A\u8FBE\u6210\u6216\u5DF2\u9886\u53D6");
      next = claimed;
      result = { tierId: action.tierId };
      break;
    }
    case "monster.milestone": {
      const milestone = MONSTER_MILESTONES.find(
        (entry) => entry.count === action.threshold
      );
      if (!milestone) return reject("ACTION_REJECTED", "\u91CC\u7A0B\u7891\u4E0D\u5B58\u5728");
      const claimed = claimMonsterMilestone(next, milestone);
      if (!claimed) return reject("ACTION_REJECTED", "\u6761\u4EF6\u672A\u8FBE\u6210\u6216\u5DF2\u9886\u53D6");
      next = claimed;
      result = { threshold: action.threshold };
      break;
    }
    case "monster.evolve": {
      const evolved = evolveMonster(next, action.characterId);
      if (!evolved) return reject("ACTION_REJECTED", "\u65E0\u6CD5\u8FDB\u5316\u8BE5\u9B54\u517D");
      next = evolved;
      result = { characterId: action.characterId };
      break;
    }
    case "affection.claim": {
      const claimed = claimAffectionReward(next, action.characterId);
      if (!claimed) return reject("ACTION_REJECTED", "\u6CA1\u6709\u53EF\u9886\u53D6\u7684\u597D\u611F\u5956\u52B1");
      next = claimed;
      result = { characterId: action.characterId };
      break;
    }
    case "character_story.view": {
      const story = CHARACTER_STORIES[action.characterId];
      if (!story) return reject("ACTION_REJECTED", "\u89D2\u8272\u5267\u60C5\u4E0D\u5B58\u5728");
      const character = next.characters[action.characterId];
      if (!character?.owned) {
        return reject("ACTION_REJECTED", "\u5C1A\u672A\u62E5\u6709\u8BE5\u89D2\u8272");
      }
      if ((character.affection ?? 0) < story.threshold) {
        return reject("ACTION_REJECTED", "\u597D\u611F\u5EA6\u4E0D\u8DB3");
      }
      const viewed = Array.isArray(next.viewedStories) ? next.viewedStories : [];
      if (!viewed.includes(action.characterId)) {
        next = { ...next, viewedStories: [...viewed, action.characterId] };
      }
      result = { characterId: action.characterId };
      break;
    }
    case "story.complete": {
      const before = next;
      next = completeEventStoryChapter(
        next,
        action.storyId,
        action.chapterId
      );
      if (next === before) {
        return reject("ACTION_REJECTED", "\u5267\u60C5\u7AE0\u8282\u65E0\u6548\u6216\u5C1A\u672A\u89E3\u9501");
      }
      result = { storyId: action.storyId, chapterId: action.chapterId };
      break;
    }
    case "story.claim": {
      const before = next;
      next = claimEventStoryReward(next, action.storyId);
      if (next === before) {
        return reject("ACTION_REJECTED", "\u5267\u60C5\u5956\u52B1\u6761\u4EF6\u672A\u8FBE\u6210\u6216\u5DF2\u9886\u53D6");
      }
      result = { storyId: action.storyId };
      break;
    }
    case "expedition.start": {
      const started = startExpedition(
        next,
        action.locationId,
        action.characterId,
        action.monsterIds,
        now
      );
      if (!started.ok) return reject("ACTION_REJECTED", started.error);
      next = started.save;
      result = { locationId: action.locationId };
      break;
    }
    case "expedition.claim": {
      const claimed = claimExpedition(next, now);
      if (!claimed) return reject("ACTION_REJECTED", "\u8FDC\u5F81\u5C1A\u672A\u5B8C\u6210");
      next = claimed.save;
      result = { reward: claimed.reward };
      break;
    }
    case "expedition.exchange": {
      const exchanged = exchangeExpedition(next, action.kind, now);
      if (!exchanged.ok) return reject("ACTION_REJECTED", exchanged.error);
      next = exchanged.save;
      result = { kind: action.kind };
      break;
    }
    case "shop.exchange": {
      const exchanged = exchangeExpeditionShop(next, action.kind, now);
      if (!exchanged.ok) return reject("ACTION_REJECTED", exchanged.error);
      next = exchanged.save;
      result = { kind: action.kind };
      break;
    }
    case "onboarding.claim": {
      const totalFacilities = Object.keys(next.items).filter((id) => {
        const item = ITEMS.find((entry) => entry.id === id);
        return item?.type === "facility";
      }).length;
      const upgraded = Object.values(next.items).some((level) => level >= 1);
      const done = totalFacilities > 0 && next.stats.totalClicks > 0 && next.gacha.totalPulls > 0 && upgraded && (next.expedition?.medals ?? 0) > 0;
      if (!done) return reject("ACTION_REJECTED", "\u65B0\u624B\u76EE\u6807\u5C1A\u672A\u5B8C\u6210");
      if (next.onboardingRewarded) {
        return reject("ACTION_REJECTED", "\u65B0\u624B\u5956\u52B1\u5DF2\u9886\u53D6");
      }
      next = {
        ...next,
        gold: next.gold + 500,
        contracts: next.contracts + 20,
        onboardingRewarded: true,
        stats: {
          ...next.stats,
          totalEarned: next.stats.totalEarned + 500
        }
      };
      result = { gold: 500, contracts: 20 };
      break;
    }
    case "profile.rename": {
      const name = cleanName(action.name);
      if (!name) return reject("INVALID_ACTION", "\u6635\u79F0\u9700\u8981 2-16 \u4E2A\u5B57\u7B26");
      next = { ...next, playerName: name };
      result = { name };
      break;
    }
    default:
      return reject("UNKNOWN_ACTION", "\u672A\u77E5\u64CD\u4F5C");
  }
  return {
    ok: true,
    state: next,
    result,
    settledAt: next.lastSettledAt,
    ratePerSecond: ratePerSecond(next),
    report: settled.report
  };
}

// src/migrate.ts
function migrateSave(raw, now = Date.now()) {
  if (!raw || typeof raw !== "object") {
    throw new Error("\u5B58\u6863\u683C\u5F0F\u65E0\u6548");
  }
  const source = raw;
  if (source.version === 3 && typeof source.lastSettledAt === "number") {
    return ensureBannerSave(source);
  }
  if (source.version !== 2) {
    throw new Error("\u5B58\u6863\u7248\u672C\u4E0D\u517C\u5BB9");
  }
  const { lastTickAt, ...rest } = source;
  const lastSettledAt = typeof lastTickAt === "number" && Number.isFinite(lastTickAt) ? lastTickAt : now;
  return ensureBannerSave({
    ...rest,
    version: 3,
    rulesVersion: typeof source.rulesVersion === "string" ? source.rulesVersion : RULES_VERSION,
    lastSettledAt
  });
}
export {
  AFFECTION_REWARDS,
  BANNERS,
  BANNER_BY_ID,
  BASE_OFFLINE_CAP_SECONDS,
  BASE_OFFLINE_EFFICIENCY,
  BUILD_ID,
  CHARACTERS,
  CHARACTER_BY_ID,
  CHARACTER_DIALOGUE,
  CHARACTER_STORIES,
  CLICK_COOLDOWN_MS,
  CLICK_REWARD_SECONDS,
  CONTENT_HASH,
  DAILY_CONTRACTS,
  DAILY_TASKS,
  EVENT_STORIES,
  EVENT_STORY_BY_BANNER,
  EXPEDITION,
  EXPEDITION_CHARACTER_BONUS,
  EXPEDITION_LOCATIONS,
  EXPEDITION_SHOP,
  FAMILY_LABEL,
  GACHA,
  ITEMS,
  ITEM_BY_ID,
  MAX_OFFLINE_EFFICIENCY,
  MONSTER_EVOLUTION,
  MONSTER_FAMILY,
  MONSTER_MILESTONES,
  NEW_PLAYER_CONTRACTS,
  NEW_PLAYER_GOLD,
  PERSONAL_WEEKLY_TIERS,
  RULES_VERSION,
  STARLIGHT_GIFT,
  TYPE_LABEL,
  WEEKLY_GOAL_TIERS,
  activeCharacterDef,
  addAffection,
  affectionLevel,
  affectionRewardReady,
  applyAction,
  bannerCharacters,
  bannerCurrency,
  bannerIsEnded,
  bannerPity,
  bestExpeditionTeam,
  buyItem,
  canBuy,
  canEvolveMonster,
  canStarUp,
  canUpgrade,
  characterName,
  claimAffectionReward,
  claimDailyTask,
  claimEventStoryReward,
  claimExpedition,
  claimMonsterMilestone,
  claimWeeklyGoalReward,
  clickReward,
  completeEventStoryChapter,
  createNewSave,
  dailyBonus,
  ensureBannerSave,
  ensureDailyTasks,
  ensureExpeditionSave,
  equipCharacter,
  eventStoryViewedChapters,
  evolveMonster,
  exchangeExpedition,
  exchangeExpeditionShop,
  expeditionFit,
  expeditionRewardPreview,
  facilityRatePerHour,
  formatDuration,
  formatNumber,
  formatPercent,
  globalBonusRate,
  itemLevel,
  itemOwned,
  markDailyTask,
  migrateSave,
  monsterEvolutionCost,
  monsterEvolutionStage,
  offlineCapSeconds,
  offlineEfficiency,
  postBonusFor,
  pull,
  ratePerSecond,
  settleOffline,
  starCostFor,
  starUp,
  startExpedition,
  tick,
  todayKey,
  totalRatePerHour,
  upgradeCost,
  upgradeItem,
  weekKey
};
