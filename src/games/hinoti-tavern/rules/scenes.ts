import type { ActionType, SceneChoice } from "./types";

const SCENES: Record<ActionType, string[]> = {
  investigate: [
    "你绕到旧校舍背面，墙缝里有新鲜的蓝色魔力痕迹。",
    "东区的封锁线被人动过。你在路灯下捡到一小片烧焦的金属。",
    "旧设施的门上刻着二十年前的演算纹路，和课本里的不一样。",
    "装置还在运转，屏幕上闪着一行不属于现代 DiveGear 的代码。",
    "你把手按在门边，蓝色魔力顺着指尖爬上来，像在确认你是谁。",
  ],
  "ask-mira": [
    "美禄在公告板前站了很久，最后把一份没有署名的委托递给你。",
    "她压低声音说，学生会内部有人不想让东区的事继续查下去。",
    "她把旧校舍的借阅记录摊在桌上，指尖停在一个被涂掉的名字上。",
    "她问你，如果真相会让一些人失去现在的生活，你还要继续吗。",
    "她没有催你回答，只把一杯温热的茶推到你面前。",
  ],
  "ask-mizuori": [
    "水织把你拉进训练场，说先学会活着回来再谈调查。",
    "她带你沿东区边缘跑了一圈，指给你看哪条路最适合撤退。",
    "她替你挡下一次失控的魔力冲击，自己却笑着说没事。",
    "她把 DiveGear 的备用电池塞给你，说别死在奇怪的地方。",
    "她难得没有大声说话，只问了一句：明天还去吗？",
  ],
  "ask-shiel": [
    "希耶儿头也不抬，把掌机往旁边一放，开始调波形。",
    "她把屏幕转给你看：蓝色魔力的频率和现有装备对不上。",
    "她翻出一份二十年前的旧档案，里面有一页被整页涂黑。",
    "她盯着装置的数据看了很久，说这不是迷宫，是有人在门外敲门。",
    "她关掉屏幕，第一次认真看着你：你确定想知道答案吗？",
  ],
  rest: [
    "你在酒馆角落睡了一会儿，梦里全是蓝色的光。",
    "你被楼下碰杯的声音吵醒，体力恢复了一些。",
    "你梦见旧校舍的门自己打开了，门后站着另一个你。",
    "你睡得很浅，醒来时手里还攥着没写完的笔记。",
    "这是第五天前最后一个安稳的夜晚。",
  ],
  work: [
    "你在后厨帮忙到深夜，赚到一笔不多不少的工资。",
    "委托板上的短期工作很抢手，你抢到了一份跑腿。",
    "你帮酒馆搬了一整晚的货，老板多给了你一点小费。",
    "你接了一份整理旧档案的零工，顺便记住几个名字。",
    "酒馆今晚很忙，你用疲惫换来了明天的行动资金。",
  ],
  share: [
    "你把听到的传闻整理成几句话，写在酒馆的公共便签上。",
    "你把蓝色魔力的波形分享给队伍，至少大家现在知道该看哪里。",
    "你把旧设施的位置画在纸上，推到桌子中央。",
    "你把装置的照片放在桌上，等别人先开口。",
    "你把这几天所有线索摊开，决定不再一个人扛着。",
  ],
};

export function privateScene(action: ActionType, day: number): string {
  const lines = SCENES[action];
  return lines[Math.max(0, Math.min(lines.length - 1, day - 1))] ?? "";
}

export type SceneCharacter = "mira" | "mizuori" | "shiel";

export interface SceneOption {
  id: string;
  label: string;
  hint: string;
  text: string;
  effects: {
    rel: number;
    intel?: number;
    clues?: number;
    stamina?: number;
    funds?: number;
  };
}

export interface CharacterScene {
  day: number;
  character: SceneCharacter;
  title: string;
  body: string;
  options: SceneOption[];
}

const REL = (rel: number, extra: Partial<SceneOption["effects"]> = {}) => ({
  rel,
  ...extra,
});

export const CHARACTER_SCENES: Record<SceneCharacter, CharacterScene[]> = {
  mira: [
    {
      day: 1,
      character: "mira",
      title: "公告板前的会长",
      body: "美禄把一份没有署名的委托按在公告板上，指尖停了几秒。她看见你，先露出一个很浅的笑。",
      options: [
        {
          id: "work",
          label: "谈正事",
          hint: "美禄关系 +1 · 情报 +2",
          text: "你没有寒暄，直接问起委托的细节。美禄愣了一下，随后把学生会的记录推给你。",
          effects: REL(1, { intel: 2 }),
        },
        {
          id: "care",
          label: "问她累不累",
          hint: "美禄关系 +2",
          text: "你问她是不是又在替所有人收拾残局。她沉默了一会儿，说「被你看出来了」。",
          effects: REL(2),
        },
      ],
    },
    {
      day: 2,
      character: "mira",
      title: "被压下去的报告",
      body: "学生会室只剩一盏灯。美禄把东区的报告合上，像是已经做过很多次这个动作。",
      options: [
        {
          id: "work",
          label: "追问报告",
          hint: "美禄关系 +1 · 情报 +2",
          text: "你指出报告里被删掉的段落。美禄看了你很久，最后把原始版本从抽屉里拿出来。",
          effects: REL(1, { intel: 2 }),
        },
        {
          id: "care",
          label: "陪她坐一会儿",
          hint: "美禄关系 +2",
          text: "你没有追问，只在她对面坐下。她终于把笔放下，说「就一会儿」。",
          effects: REL(2),
        },
      ],
    },
    {
      day: 3,
      character: "mira",
      title: "被涂掉的名字",
      body: "借阅记录上有一个被涂黑的名字。美禄的手指停在那一行，没有立刻解释。",
      options: [
        {
          id: "work",
          label: "查这个名字",
          hint: "美禄关系 +1 · 线索 +1",
          text: "你记下名字的笔画，美禄没有阻止，只提醒你别让第三个人知道。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "care",
          label: "先问她还好吗",
          hint: "美禄关系 +2 · 情报 +1",
          text: "你问她是不是认识这个人。美禄说「曾经认识」，然后把剩下的记录都推给了你。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 4,
      character: "mira",
      title: "真相的重量",
      body: "美禄问你，如果真相会让一些人失去现在的生活，你还要继续吗。",
      options: [
        {
          id: "work",
          label: "继续查下去",
          hint: "美禄关系 +1 · 线索 +1",
          text: "你说要查。美禄闭上眼，像是早就知道答案，却还是把旧设施的钥匙给了你。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "care",
          label: "先听她的答案",
          hint: "美禄关系 +2 · 情报 +1",
          text: "你反问她。美禄说，她希望你选一个不会后悔的答案，而不是她想要的答案。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 5,
      character: "mira",
      title: "最后一杯茶",
      body: "酒馆的灯比平时暗。美禄把一杯茶推到你面前，没有问今晚会不会有答案。",
      options: [
        {
          id: "work",
          label: "把结果告诉她",
          hint: "美禄关系 +1 · 线索 +1",
          text: "你把所有线索摊开。美禄安静地听完，说「至少这次，不是你一个人」。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "care",
          label: "先问她之后想做什么",
          hint: "美禄关系 +2 · 情报 +1",
          text: "美禄愣了一下，随后笑了：「我想先把这杯茶喝完。」",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
  ],
  mizuori: [
    {
      day: 1,
      character: "mizuori",
      title: "训练场的邀请",
      body: "水织把木刀扔给你，说先学会活着回来再谈调查。她的语气像在挑衅，眼睛却在看你的手腕。",
      options: [
        {
          id: "train",
          label: "认真训练",
          hint: "水织关系 +1 · 体力 +2",
          text: "你接住木刀。水织笑了，下手比刚才轻了一点。",
          effects: REL(1, { stamina: 2 }),
        },
        {
          id: "ask",
          label: "问她为什么在意东区",
          hint: "水织关系 +2 · 情报 +1",
          text: "水织收起笑，说东区的魔力让她想起一个不想再见到的人。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 2,
      character: "mizuori",
      title: "东区边缘",
      body: "水织带你沿东区边缘跑了一圈，指给你看哪条路最适合撤退。她跑在前面，偶尔回头确认你跟上了。",
      options: [
        {
          id: "train",
          label: "跟上她的节奏",
          hint: "水织关系 +1 · 体力 +2",
          text: "你咬牙跟上。水织在终点等你，递给你一瓶水，说「还行」。",
          effects: REL(1, { stamina: 2 }),
        },
        {
          id: "ask",
          label: "问她刚才在找什么",
          hint: "水织关系 +2 · 线索 +1",
          text: "水织沉默了一会儿，指向旧校舍背面：「那里有一道不该存在的门。」",
          effects: REL(2, { clues: 1 }),
        },
      ],
    },
    {
      day: 3,
      character: "mizuori",
      title: "挡下的冲击",
      body: "失控的魔力冲过来时，水织把你推开，自己硬接了一下。她甩甩手，说「没事」。",
      options: [
        {
          id: "train",
          label: "拉她去处理伤口",
          hint: "水织关系 +1 · 体力 +1",
          text: "你把她按在椅子上。水织嘴上抱怨，最后还是没有挣开。",
          effects: REL(1, { stamina: 1 }),
        },
        {
          id: "ask",
          label: "问她为什么总挡在前面",
          hint: "水织关系 +2 · 情报 +1",
          text: "水织说，S 级不是称号，是别人可以躲在她身后的理由。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 4,
      character: "mizuori",
      title: "备用电池",
      body: "水织把 DiveGear 的备用电池塞给你，说别死在奇怪的地方。她的手停了一下才松开。",
      options: [
        {
          id: "train",
          label: "收下并道谢",
          hint: "水织关系 +1 · 体力 +2",
          text: "你把电池收好，说会活着回来。水织哼了一声，转身时嘴角是翘的。",
          effects: REL(1, { stamina: 2 }),
        },
        {
          id: "ask",
          label: "问她明天会不会一起去",
          hint: "水织关系 +2 · 线索 +1",
          text: "水织没有立刻回答，只把训练场的钥匙扔给你：「明天别迟到。」",
          effects: REL(2, { clues: 1 }),
        },
      ],
    },
    {
      day: 5,
      character: "mizuori",
      title: "明天还去吗",
      body: "水织难得没有大声说话，只问了一句：明天还去吗。",
      options: [
        {
          id: "train",
          label: "说会去",
          hint: "水织关系 +1 · 体力 +2",
          text: "你说会。水织伸手揉了一下你的头发，说「那就别死」。",
          effects: REL(1, { stamina: 2 }),
        },
        {
          id: "ask",
          label: "反问她希望你去吗",
          hint: "水织关系 +2 · 情报 +1",
          text: "水织看了你很久，说：「我希望你去，但更希望你能回来。」",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
  ],
  shiel: [
    {
      day: 1,
      character: "shiel",
      title: "掌机与波形",
      body: "希耶儿头也不抬，把掌机往旁边一放，开始调波形。屏幕的蓝光映在她的绿发上。",
      options: [
        {
          id: "analyze",
          label: "看数据",
          hint: "希耶儿关系 +1 · 情报 +2",
          text: "你凑过去看屏幕。希耶儿没有躲，只把波形放大了一点。",
          effects: REL(1, { intel: 2 }),
        },
        {
          id: "play",
          label: "问她刚才在玩什么",
          hint: "希耶儿关系 +2",
          text: "希耶儿报了一个很长的手游名字，然后说：「你也玩？」",
          effects: REL(2),
        },
      ],
    },
    {
      day: 2,
      character: "shiel",
      title: "对不上的频率",
      body: "希耶儿把屏幕转给你看：蓝色魔力的频率和现有装备对不上。",
      options: [
        {
          id: "analyze",
          label: "继续分析",
          hint: "希耶儿关系 +1 · 情报 +2",
          text: "你们把频率拆成三段。希耶儿说，这像是二十年前的旧式演算。",
          effects: REL(1, { intel: 2 }),
        },
        {
          id: "play",
          label: "先让她休息一下",
          hint: "希耶儿关系 +2 · 体力 +1",
          text: "你把掌机塞回她手里。希耶儿看了你一眼，说「十分钟」。",
          effects: REL(2, { stamina: 1 }),
        },
      ],
    },
    {
      day: 3,
      character: "shiel",
      title: "被涂黑的档案",
      body: "希耶儿翻出一份二十年前的旧档案，里面有一页被整页涂黑。",
      options: [
        {
          id: "analyze",
          label: "试着还原",
          hint: "希耶儿关系 +1 · 线索 +1",
          text: "你们用魔力残留还原出半行字。希耶儿盯了很久，说「这不是人的名字」。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "play",
          label: "问她怕不怕",
          hint: "希耶儿关系 +2 · 情报 +1",
          text: "希耶儿说，她更怕的是这些东西再次被当成玩具。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 4,
      character: "shiel",
      title: "门外的人",
      body: "希耶儿盯着装置的数据看了很久，说这不是迷宫，是有人在门外敲门。",
      options: [
        {
          id: "analyze",
          label: "继续追下去",
          hint: "希耶儿关系 +1 · 线索 +1",
          text: "你们把最后一段数据跑完。希耶儿说，门后的人已经等了很久。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "play",
          label: "问她要不要一起去看",
          hint: "希耶儿关系 +2 · 情报 +1",
          text: "希耶儿把掌机收进兜里，说：「只此一次。」",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
    {
      day: 5,
      character: "shiel",
      title: "你确定吗",
      body: "希耶儿关掉屏幕，第一次认真看着你：你确定想知道答案吗。",
      options: [
        {
          id: "analyze",
          label: "确定",
          hint: "希耶儿关系 +1 · 线索 +1",
          text: "你说确定。希耶儿把最后一份数据发给你，说「别后悔」。",
          effects: REL(1, { clues: 1 }),
        },
        {
          id: "play",
          label: "先陪她打完这一局",
          hint: "希耶儿关系 +2 · 情报 +1",
          text: "希耶儿愣了一下，把掌机分给你一半。屏幕上跳出一行「双人模式」。",
          effects: REL(2, { intel: 1 }),
        },
      ],
    },
  ],
};

export function getCharacterScene(
  character: SceneCharacter,
  day: number,
  choices: readonly SceneChoice[] = [],
): CharacterScene {
  const list = CHARACTER_SCENES[character];
  const base = list[Math.max(0, Math.min(list.length - 1, day - 1))]!;
  const warmth = warmthFor(character, choices);

  if (day >= 5 && warmth >= 2) {
    const warm = WARM_DAY_FIVE[character];
    return {
      ...base,
      title: warm.title,
      body: warm.body,
      options: base.options.map((option, index) => ({
        ...option,
        label: warm.labels[index] ?? option.label,
        text: warm.texts[index] ?? option.text,
      })),
    };
  }

  const previous = latestChoice(character, choices);
  if (previous && day >= 2) {
    return {
      ...base,
      body: `${base.body}${memoryLine(character, previous.choice)}`,
    };
  }
  return base;
}

export function isWarmChoice(character: SceneCharacter, choice: string): boolean {
  if (character === "mira") return choice === "care";
  if (character === "mizuori") return choice === "ask";
  return choice === "play";
}

export function warmthFor(
  character: SceneCharacter,
  choices: readonly SceneChoice[],
): number {
  return choices.filter(
    (entry) => entry.character === character && isWarmChoice(character, entry.choice),
  ).length;
}

function latestChoice(
  character: SceneCharacter,
  choices: readonly SceneChoice[],
): SceneChoice | undefined {
  return [...choices].reverse().find((entry) => entry.character === character);
}

function memoryLine(character: SceneCharacter, choice: string): string {
  const line = MEMORY_LINES[character];
  return isWarmChoice(character, choice) ? line.warm : line.task;
}

const MEMORY_LINES: Record<SceneCharacter, { warm: string; task: string }> = {
  mira: {
    warm: "她给你留了上次你喝过的那种茶。",
    task: "她把上次的委托记录翻到新的一页。",
  },
  mizuori: {
    warm: "她把你上次用过的木刀放在手边。",
    task: "她默认你会跟上她的训练节奏。",
  },
  shiel: {
    warm: "掌机屏幕上还留着上次的双人模式记录。",
    task: "她把上次的波形图放在最上面。",
  },
};

const WARM_DAY_FIVE: Record<
  SceneCharacter,
  { title: string; body: string; labels: [string, string]; texts: [string, string] }
> = {
  mira: {
    title: "最后一杯茶，给你留的",
    body: "美禄把两杯茶都倒好，像是在等你先坐下。她说，这几天你问过她累不累，她一直记得。",
    labels: ["告诉她，你一直记得那杯茶", "问她，闭馆之后能不能一起走"],
    texts: [
      "你说起第一天那杯茶。美禄怔了一下，随后笑得很轻：「原来你也记得。」",
      "美禄把杯子握在手里，过了几秒才说：「闭馆之后，我本来也没有什么安排。」",
    ],
  },
  mizuori: {
    title: "明天还去吗（她已经知道答案）",
    body: "水织把两把木刀都放在桌上。她记得你每次都没有逃，也记得你问过她为什么总挡在前面。",
    labels: ["告诉她，明天也会来", "把训练场的钥匙收进兜里"],
    texts: [
      "你说会来。水织伸手揉了一下你的头发，这次没有马上收回去。",
      "你把钥匙收好。水织看着你的动作，说：「那就别弄丢了。」",
    ],
  },
  shiel: {
    title: "双人模式的存档",
    body: "希耶儿没有关掉掌机。屏幕上是你和她上次没打完的那一局，存档停在只有你们知道的地方。",
    labels: ["告诉她，这次不是只此一次", "把双人模式的存档留在这里"],
    texts: [
      "希耶儿把掌机往你这边推了推：「那就再打一局。」",
      "希耶儿看着存档，过了一会儿才说：「留着吧。下次继续。」",
    ],
  },
};

export function bondEpilogue(
  character: SceneCharacter,
  relationship: number,
  warmth: number,
): string {
  const strong = relationship >= 4 && warmth >= 2;
  const warm = relationship >= 3 && warmth >= 1;
  if (strong) {
    if (character === "mira") {
      return "闭馆后，美禄把最后一盏灯留给你，说这盏灯以后也为你留着。";
    }
    if (character === "mizuori") {
      return "水织把训练场的钥匙塞进你手里，说下次别迟到。她没松手。";
    }
    return "希耶儿把掌机分给你一半，屏幕上跳出「双人模式 · 存档已共享」。";
  }
  if (warm) {
    if (character === "mira") {
      return "美禄把学生会的备用钥匙交给你，说明天也在酒馆等你。";
    }
    if (character === "mizuori") {
      return "水织把训练场的钥匙扔给你，约你明天再打一场。";
    }
    return "希耶儿把掌机递给你，屏幕上是一段只属于你们的波形。";
  }
  if (relationship >= 3) {
    if (character === "mira") return "美禄记住了你今晚的选择。";
    if (character === "mizuori") return "水织记住了你今晚的选择。";
    return "希耶儿记住了你今晚的选择。";
  }
  return "酒馆的灯还亮着，但没有人特别为你停留。";
}
