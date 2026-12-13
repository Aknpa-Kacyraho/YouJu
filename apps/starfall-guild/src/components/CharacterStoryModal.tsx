import { useMemo, useState } from "react";
import {
  CHARACTER_BY_ID,
  CHARACTER_STORY_ARCS,
  type CharacterDef,
  type StoryAct,
  type StoryLine,
} from "../game/content";
import {
  characterStoryActState,
  characterStoryProgress,
} from "../game/economy";
import type { SaveState } from "../game/types";

type CompleteResult = {
  reward: { gold: number; starlight: number };
  alreadyCompleted: boolean;
};

type PlayerSegment = "lines" | "choice" | "response" | "after";

const SPEAKER_NAMES: Record<string, string> = {
  narrator: "旁白",
  player: "团长",
  shopkeeper: "店主",
  clerk: "公会职员",
};

const SCENE_TONE: Array<{ match: string; tone: string }> = [
  { match: "屋顶", tone: "from-[#08101f] via-[#101a33] to-[#04060c]" },
  { match: "档案", tone: "from-[#1d1510] via-[#2a1e14] to-[#0a0705]" },
  { match: "地图", tone: "from-[#1d1510] via-[#2a1e14] to-[#0a0705]" },
  { match: "观测", tone: "from-[#141321] via-[#1d1a2e] to-[#07060c]" },
  { match: "仓库", tone: "from-[#1a1410] via-[#241b14] to-[#080605]" },
  { match: "街", tone: "from-[#131b23] via-[#1b2733] to-[#070b0f]" },
  { match: "小店", tone: "from-[#131b23] via-[#1b2733] to-[#070b0f]" },
];

function sceneTone(location: string): string {
  return (
    SCENE_TONE.find((entry) => location.includes(entry.match))?.tone ??
    "from-[#19110d] via-[#241811] to-[#080505]"
  );
}

function speakerName(speaker: string): string {
  return SPEAKER_NAMES[speaker] ?? CHARACTER_BY_ID.get(speaker)?.name ?? speaker;
}

function rewardLabel(reward: { gold: number; starlight: number }): string {
  const parts = [`金币 +${reward.gold}`];
  if (reward.starlight > 0) parts.push(`星缘契约 +${reward.starlight}`);
  return parts.join(" · ");
}

function lockedLabel(
  act: StoryAct,
  owned: boolean,
  affection: number,
  previousTitle: string | null,
): string {
  if (!owned) return "招募星织后解锁";
  if (affection < act.unlockAffection) return `好感 ${act.unlockAffection} 解锁`;
  if (previousTitle) return `完成「${previousTitle}」后解锁`;
  return "未解锁";
}

export function CharacterStoryModal({
  save,
  character,
  preview = false,
  onClose,
  onCompleteAct,
}: {
  save: SaveState;
  character: CharacterDef;
  preview?: boolean;
  onClose: () => void;
  onCompleteAct: (
    actId: string,
    choices: Record<string, string>,
  ) => Promise<CompleteResult | null>;
}) {
  const arc = CHARACTER_STORY_ARCS[character.id] ?? null;
  const owned = save.characters[character.id]?.owned ?? false;
  const affection = save.characters[character.id]?.affection ?? 0;
  const progress = useMemo(
    () => characterStoryProgress(save, character.id),
    [save, character.id],
  );
  const [activeActId, setActiveActId] = useState<string | null>(null);
  const [beatIndex, setBeatIndex] = useState(0);
  const [lineIndex, setLineIndex] = useState(0);
  const [segment, setSegment] = useState<PlayerSegment>("lines");
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [finished, setFinished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [completion, setCompletion] = useState<CompleteResult | null>(null);

  if (!arc) return null;

  const activeAct = activeActId
    ? arc.acts.find((act) => act.id === activeActId) ?? null
    : null;
  const beat = activeAct?.beats[beatIndex] ?? null;
  const choice = beat?.choice ?? null;
  const option = choice?.options.find((entry) => entry.id === selectedOptionId) ?? null;
  const currentLine: StoryLine | null =
    segment === "lines"
      ? beat?.lines[lineIndex] ?? null
      : segment === "response"
        ? option?.response[lineIndex] ?? null
        : segment === "after"
          ? choice?.after?.[lineIndex] ?? null
          : null;
  const actCompleted = activeAct
    ? progress.completedActs.includes(activeAct.id)
    : false;

  function openAct(act: StoryAct) {
    const state = characterStoryActState(save, character.id, act.id);
    const canPreview = preview && !owned && act.index === 1;
    if (state === "locked" && !canPreview) return;
    setActiveActId(act.id);
    setBeatIndex(0);
    setLineIndex(0);
    setSegment("lines");
    setSelectedOptionId(null);
    setChoices({});
    setFinished(false);
    setCompletion(null);
  }

  function nextBeat() {
    if (!activeAct) return;
    if (beatIndex + 1 < activeAct.beats.length) {
      setBeatIndex((value) => value + 1);
      setLineIndex(0);
      setSegment("lines");
      return;
    }
    setFinished(true);
  }

  function advance() {
    if (!activeAct || !beat || finished || busy) return;
    if (segment === "lines") {
      if (lineIndex + 1 < beat.lines.length) {
        setLineIndex((value) => value + 1);
        return;
      }
      if (beat.choice) {
        setSegment("choice");
        return;
      }
      nextBeat();
      return;
    }
    if (segment === "response") {
      if (option && lineIndex + 1 < option.response.length) {
        setLineIndex((value) => value + 1);
        return;
      }
      if (choice?.after?.length) {
        setSegment("after");
        setLineIndex(0);
        return;
      }
      nextBeat();
      return;
    }
    if (segment === "after") {
      if (choice?.after && lineIndex + 1 < choice.after.length) {
        setLineIndex((value) => value + 1);
        return;
      }
      nextBeat();
    }
  }

  function choose(optionId: string) {
    if (!choice) return;
    setSelectedOptionId(optionId);
    setChoices((current) => ({ ...current, [choice.id]: optionId }));
    setSegment("response");
    setLineIndex(0);
  }

  async function completeAct() {
    if (!activeAct || busy) return;
    if (preview || !owned) {
      setFinished(true);
      return;
    }
    if (actCompleted) {
      setFinished(true);
      return;
    }
    setBusy(true);
    const result = await onCompleteAct(activeAct.id, choices);
    setBusy(false);
    if (!result) return;
    setCompletion(result);
    setFinished(true);
  }

  function skipAct() {
    if (!activeAct || busy) return;
    void completeAct();
  }

  if (!activeAct) {
    return (
      <div
        className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`${character.name}剧情档案`}
      >
        <div className="gold-frame max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-panel">
          <div className="relative h-44 overflow-hidden">
            <img
              src={character.art.card}
              alt=""
              className="absolute inset-0 h-full w-full object-cover object-[50%_18%]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-panel via-ink/30 to-transparent" />
            <div className="absolute bottom-4 left-5 flex items-end gap-3">
              <img
                src={character.art.avatar}
                alt=""
                className="h-14 w-14 rounded-full border border-fuchsia-200/40 object-cover"
              />
              <div>
                <p className="text-[10px] tracking-[0.25em] text-fuchsia-100/70">
                  {arc.subtitle} · 永久开放
                </p>
                <p className="font-display text-2xl text-parchment">{arc.title}</p>
                <p className="mt-0.5 text-[10px] text-parchment/45">
                  {preview && !owned
                    ? "试读第一幕 · 招募星织后解锁完整剧情"
                    : `已完成 ${progress.completedActs.length}/${arc.acts.length} 幕`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 min-h-9 rounded-lg border border-white/10 bg-ink/60 px-3 text-xs text-parchment/60 transition hover:text-parchment"
            >
              关闭
            </button>
          </div>

          <div className="space-y-2 p-5">
            {arc.acts.map((act, index) => {
              const state = owned
                ? characterStoryActState(save, character.id, act.id)
                : preview && act.index === 1
                  ? "available"
                  : "locked";
              const previous = index > 0 ? arc.acts[index - 1].title : null;
              const completed = progress.completedActs.includes(act.id);
              return (
                <button
                  key={act.id}
                  type="button"
                  disabled={state === "locked"}
                  onClick={() => openAct(act)}
                  className={`flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                    state === "locked"
                      ? "cursor-not-allowed border-white/5 bg-ink/20"
                      : "border-white/10 bg-ink/40 hover:border-fuchsia-200/30 hover:bg-fuchsia-200/5"
                  }`}
                >
                  <span
                    className={`mt-0.5 font-display text-lg ${
                      completed ? "text-moss/70" : "text-gold/70"
                    }`}
                  >
                    {String(act.index).padStart(2, "0")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-display text-[15px] ${
                          state === "locked"
                            ? "text-parchment/35"
                            : "text-parchment/90"
                        }`}
                      >
                        {act.title}
                      </span>
                      {completed && (
                        <span className="rounded-full border border-moss/25 bg-moss/10 px-2 py-0.5 text-[9px] text-moss/80">
                          已完成
                        </span>
                      )}
                      {!owned && act.index === 1 && (
                        <span className="rounded-full border border-fuchsia-200/25 bg-fuchsia-200/10 px-2 py-0.5 text-[9px] text-fuchsia-100/80">
                          试读
                        </span>
                      )}
                    </span>
                    <span className="mt-1 block text-[11px] leading-5 text-parchment/45">
                      {act.summary}
                    </span>
                    <span className="mt-1 block text-[10px] text-parchment/30">
                      {state === "locked"
                        ? lockedLabel(act, owned, affection, previous)
                        : completed
                          ? "可随时重看 · 不重复发放奖励"
                          : `首通奖励：${rewardLabel({
                              gold: act.reward.gold,
                              starlight: act.reward.starlight ?? 0,
                            })}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col overflow-hidden bg-ink"
      role="dialog"
      aria-modal="true"
      aria-label={`${arc.title} · ${activeAct.title}`}
    >
      <div
        className={`absolute inset-0 bg-gradient-to-b ${sceneTone(activeAct.beats[beatIndex]?.location ?? "")}`}
      />
      <img
        src="/art/backgrounds/guild-hall.webp"
        alt=""
        className="absolute inset-0 h-full w-full object-cover opacity-20 blur-[1px]"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-ink/60" />

      <div className="relative z-10 flex items-center justify-between gap-3 px-4 pt-4 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-[10px] tracking-[0.22em] text-gold/60">
            {arc.title} · 第 {activeAct.index} 幕
          </p>
          <p className="mt-0.5 truncate font-display text-lg text-parchment/90">
            {beat?.location ?? activeAct.title}
            <span className="ml-2 text-[10px] text-parchment/40">
              {beat?.time}
            </span>
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden text-[10px] text-parchment/40 sm:inline">
            {beatIndex + 1}/{activeAct.beats.length}
          </span>
          {!preview && owned && !actCompleted && (
            <button
              type="button"
              onClick={skipAct}
              disabled={busy}
              className="hidden min-h-9 rounded-lg border border-white/10 bg-ink/50 px-3 text-[10px] text-parchment/55 transition hover:text-parchment disabled:opacity-40 sm:inline-flex sm:items-center"
            >
              跳过并结算
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveActId(null)}
            className="min-h-9 rounded-lg border border-white/10 bg-ink/50 px-2.5 text-[10px] text-parchment/60 transition hover:text-parchment sm:px-3"
          >
            <span className="sm:hidden">目录</span>
            <span className="hidden sm:inline">返回目录</span>
          </button>
        </div>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 items-end justify-center overflow-hidden px-3 pb-[38dvh] pt-20 sm:pb-[36dvh] sm:pt-16">
        <img
          src={
            character.art.expressions?.[currentLine?.mood ?? "normal"] ??
            character.art.stage
          }
          alt={character.name}
          className="max-h-[30dvh] w-auto max-w-full object-contain object-bottom drop-shadow-[0_20px_60px_rgba(0,0,0,0.65)] sm:max-h-[48dvh]"
        />
      </div>

      {choice && segment === "choice" && (
        <div className="relative z-20 mx-auto w-full max-w-2xl px-4 pb-3">
          <div className="rounded-2xl border border-fuchsia-200/20 bg-ink/90 p-4 backdrop-blur">
            <p className="text-[11px] tracking-[0.18em] text-fuchsia-100/60">
              {choice.kind === "core" ? "你的选择" : "日常互动"}
            </p>
            <p className="mt-1 text-[13px] text-parchment/80">{choice.prompt}</p>
            <div className="mt-3 grid gap-2">
              {choice.options.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => choose(entry.id)}
                  className="min-h-11 rounded-xl border border-white/12 bg-panel/70 px-3 py-2 text-left text-[12px] leading-5 text-parchment/75 transition hover:border-gold/40 hover:bg-gold/10 hover:text-parchment"
                >
                  {entry.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="relative z-20 mx-auto w-full max-w-2xl px-3 pb-4 sm:px-4 sm:pb-6">
        <div className="gold-frame rounded-2xl bg-ink/90 px-4 py-3 backdrop-blur sm:px-5 sm:py-4">
          {segment === "response" && option && (
            <p className="mb-2 border-b border-white/5 pb-2 text-[10px] leading-5 text-fuchsia-100/55">
              你的选择：{option.label}
            </p>
          )}
          {currentLine ? (
            <>
              <div className="flex items-center gap-2">
                {currentLine.speaker !== "narrator" && (
                  <span className="rounded-full border border-gold/20 bg-gold/10 px-2 py-0.5 text-[10px] text-gold/80">
                    {speakerName(currentLine.speaker)}
                  </span>
                )}
                {currentLine.speaker === "narrator" && (
                  <span className="text-[10px] tracking-[0.2em] text-parchment/30">
                    旁白
                  </span>
                )}
              </div>
              <p className="mt-2 min-h-[3.5rem] text-[13px] leading-7 text-parchment/80 sm:text-sm sm:leading-7">
                {currentLine.text}
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-[9px] text-parchment/25">
                  {beatIndex + 1}/{activeAct.beats.length} · {lineIndex + 1}
                </span>
                <button
                  type="button"
                  onClick={advance}
                  className="min-h-11 rounded-xl border border-gold/30 bg-gold/10 px-4 text-[12px] font-medium text-gold transition hover:bg-gold/20"
                >
                  继续
                </button>
              </div>
            </>
          ) : segment === "choice" ? (
            <div className="py-3 text-center text-[11px] tracking-[0.18em] text-parchment/35">
              选择后继续
            </div>
          ) : (
            <div className="py-2 text-center">
              <p className="text-[12px] text-parchment/60">本幕结束</p>
              <button
                type="button"
                onClick={() => void completeAct()}
                disabled={busy}
                className="mt-2 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20 disabled:opacity-40"
              >
                {preview || !owned
                  ? "结束试读"
                  : actCompleted
                    ? "本幕已完成 · 返回目录"
                    : busy
                      ? "结算中…"
                      : "完成本幕"}
              </button>
            </div>
          )}
        </div>
      </div>

      {finished && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/80 p-4">
          <div className="gold-frame w-full max-w-md rounded-3xl bg-panel p-6 text-center">
            <p className="text-[10px] tracking-[0.3em] text-gold/60">
              第 {activeAct.index} 幕 · {activeAct.title}
            </p>
            {completion && (
              <p className="mt-3 text-[13px] text-parchment/70">
                {completion.alreadyCompleted
                  ? "本幕此前已完成，这次不重复发放奖励。"
                  : `首通奖励：${rewardLabel(completion.reward)}`}
              </p>
            )}
            {!completion && (preview || !owned) && (
              <p className="mt-3 text-[13px] leading-6 text-parchment/60">
                试读到此结束。招募星织后，可在角色详情永久阅读全五幕，并随时重看。
              </p>
            )}
            {completion && (
              <p className="mt-2 text-[11px] text-parchment/40">
                之后可随时从「剧情档案」重看本幕，不会重复发奖。
              </p>
            )}
            {!completion && !preview && owned && !actCompleted && (
              <button
                type="button"
                onClick={() => void completeAct()}
                disabled={busy}
                className="mt-4 min-h-11 w-full rounded-xl border border-gold/40 bg-gold/15 text-sm font-medium text-gold transition hover:bg-gold/25 disabled:opacity-40"
              >
                {busy ? "结算中…" : "完成本幕并领取首通奖励"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveActId(null);
                setFinished(false);
                setCompletion(null);
              }}
              className="mt-2 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
            >
              返回剧情档案
            </button>
            {preview && !owned && (
              <button
                type="button"
                onClick={onClose}
                className="mt-2 min-h-10 w-full rounded-xl border border-white/10 text-[12px] text-parchment/50 transition hover:text-parchment"
              >
                关闭
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
