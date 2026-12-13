/**
 * 角色专属剧情的共享类型与写作辅助。
 *
 * 文风约束（写作时遵守）：
 * - 近距离第三人称，允许团长的感官与轻微吐槽；每段 2–4 句，不堆短句。
 * - 对白不问答式推进；角色可以说一半、答非所问，用动作代替回答。
 * - 星织台词减量；沉默、动作、目光承担情绪，不每句都点题。
 * - 每幕最多 1–2 句“金句”，且必须由具体情境自然产生。
 * - 保留生活废笔：天气、食物、纸张、灯油、账本、脚步声、谁在楼下喊。
 * - 避免：否定式深沉（没有笑 / 没有回答）、每段“停了一下”、主题总结、心理咨询式提问。
 */

export type StorySpeaker =
  | "narrator"
  | "player"
  | "hoshiori"
  | "fina"
  | "lysia"
  | "coco"
  | "noelle"
  | "evelyn"
  | "shopkeeper"
  | "clerk";

export type StoryMood = "normal" | "happy" | "troubled" | "surprised";

export interface StoryLine {
  speaker: StorySpeaker | string;
  text: string;
  mood?: StoryMood;
}

export interface StoryChoiceOption {
  id: string;
  /** 选项按钮文案，同时作为玩家行动/台词回显。 */
  label: string;
  /** 选择后的回应；播放器会先回显 label，再播放 response。 */
  response: StoryLine[];
}

export interface StoryChoice {
  id: string;
  /** core：本幕核心选择；light：日常轻量互动。 */
  kind: "core" | "light";
  prompt: string;
  options: StoryChoiceOption[];
  /** 选择结束后的共通台词；没有则直接进入下一 beat。 */
  after?: StoryLine[];
}

export interface StoryBeat {
  id: string;
  /** 场景标题，例如「深夜 · 公会屋顶」。 */
  location: string;
  time: string;
  /** 背景资源 key；当前只有 guild-hall，UI 按 location 加色调。 */
  background: string;
  lines: StoryLine[];
  choice?: StoryChoice;
}

export interface StoryAct {
  id: string;
  index: number;
  title: string;
  subtitle: string;
  /** 0 表示抽到角色即解锁。 */
  unlockAffection: number;
  summary: string;
  reward: { gold: number; starlight?: number };
  beats: StoryBeat[];
}

export interface CharacterStoryArc {
  id: string;
  characterId: string;
  title: string;
  subtitle: string;
  acts: StoryAct[];
}

export const n = (text: string): StoryLine => ({ speaker: "narrator", text });
export const p = (text: string): StoryLine => ({ speaker: "player", text });
export const h = (text: string, mood?: StoryMood): StoryLine => ({
  speaker: "hoshiori",
  text,
  mood,
});
export const f = (text: string, mood?: StoryMood): StoryLine => ({
  speaker: "fina",
  text,
  mood,
});
export const l = (text: string, mood?: StoryMood): StoryLine => ({
  speaker: "lysia",
  text,
  mood,
});
export const c = (text: string, mood?: StoryMood): StoryLine => ({
  speaker: "coco",
  text,
  mood,
});
export const s = (text: string): StoryLine => ({ speaker: "shopkeeper", text });
