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
import {
  SceneBreak,
  StoryDialogue,
  StoryDivider,
  StoryParagraph,
  StoryReader,
  scrollToStoryChoice,
  scrollToStoryEnd,
} from "./StoryReader";

type CompleteResult = {
  reward: { gold: number; starlight: number };
  alreadyCompleted: boolean;
};

const SPEAKER_NAMES: Record<string, string> = {
  narrator: "旁白",
  player: "团长",
  shopkeeper: "店主",
  clerk: "公会职员",
};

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

function joinNarration(current: string, next: string): string {
  const text = next.trim();
  if (!current) return text;
  return /[。！？!?…」』”’]$/.test(current.trim())
    ? `${current}${text}`
    : `${current} ${text}`;
}

/**
 * 连续的旁白合并成一个段落，避免把一行一句的旧播放器文本
 * 渲染成“聊天记录”。对白保持独立，方便看清谁在说话。
 */
function StoryLines({ lines }: { lines: StoryLine[] }) {
  const blocks: Array<
    | { key: string; kind: "narration"; text: string }
    | { key: string; kind: "dialogue"; line: StoryLine }
  > = [];

  lines.forEach((line, index) => {
    if (line.speaker === "narrator") {
      const last = blocks[blocks.length - 1];
      if (last?.kind === "narration") {
        last.text = joinNarration(last.text, line.text);
      } else {
        blocks.push({
          key: `narration-${index}`,
          kind: "narration",
          text: line.text,
        });
      }
      return;
    }
    blocks.push({ key: `dialogue-${index}`, kind: "dialogue", line });
  });

  return (
    <>
      {blocks.map((block) =>
        block.kind === "narration" ? (
          <StoryParagraph key={block.key}>{block.text}</StoryParagraph>
        ) : (
          <StoryDialogue
            key={block.key}
            name={speakerName(block.line.speaker)}
          >
            {block.line.text}
          </StoryDialogue>
        ),
      )}
    </>
  );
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
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [completion, setCompletion] = useState<CompleteResult | null>(null);

  if (!arc) return null;

  const activeAct = activeActId
    ? arc.acts.find((act) => act.id === activeActId) ?? null
    : null;
  const actCompleted = activeAct
    ? progress.completedActs.includes(activeAct.id)
    : false;
  const pendingCoreChoice =
    activeAct && !preview && owned && !actCompleted
      ? activeAct.beats.find(
          (beat) =>
            beat.choice?.kind === "core" && !choices[beat.choice.id],
        )?.choice ?? null
      : null;
  const pendingLightChoice =
    activeAct && !preview && owned && !actCompleted
      ? activeAct.beats.find(
          (beat) =>
            beat.choice?.kind === "light" && !choices[beat.choice.id],
        )?.choice ?? null
      : null;

  function openAct(act: StoryAct) {
    const state = characterStoryActState(save, character.id, act.id);
    const canPreview = preview && !owned && act.index === 1;
    if (state === "locked" && !canPreview) return;
    setActiveActId(act.id);
    setChoices({});
    setCompletion(null);
    setBusy(false);
  }

  function choose(choiceId: string, optionId: string) {
    setChoices((current) => ({ ...current, [choiceId]: optionId }));
  }

  async function completeAct() {
    if (!activeAct || busy) return;
    if (preview || !owned || actCompleted) return;
    setBusy(true);
    const result = await onCompleteAct(activeAct.id, choices);
    setBusy(false);
    if (!result) return;
    setCompletion(result);
  }

  async function skipAct() {
    if (!activeAct || busy) return;
    await completeAct();
    scrollToStoryEnd();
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

  const firstBeat = activeAct.beats[0];
  const heroMeta =
    firstBeat && (firstBeat.location || firstBeat.time)
      ? [firstBeat.location, firstBeat.time].filter(Boolean).join(" · ")
      : undefined;

  return (
    <StoryReader
      storyKey={`${arc.id}:${activeAct.id}`}
      eyebrow={`${arc.title} · 第 ${activeAct.index} 幕`}
      title={activeAct.title}
      meta={heroMeta}
      heroImage={character.art.stage}
      heroAlt={character.name}
      onBack={() => setActiveActId(null)}
      headerExtra={
        !preview && owned && !actCompleted ? (
          <button
            type="button"
            onClick={() => void skipAct()}
            disabled={busy}
            className="min-h-11 rounded-lg border border-white/10 bg-ink/60 px-2.5 text-[10px] text-parchment/45 transition hover:text-parchment disabled:opacity-40 sm:px-3"
          >
            <span className="sm:hidden">结算</span>
            <span className="hidden sm:inline">跳过并结算</span>
          </button>
        ) : undefined
      }
      footer={
        <div id="story-end" className="mt-14 scroll-mt-24">
          {preview || !owned ? (
            <div className="border-t border-gold/10 pt-8 text-center">
              <p className="text-[10px] tracking-[0.3em] text-gold/50">
                试读到此结束
              </p>
              <p className="mx-auto mt-3 max-w-md text-[12px] leading-6 text-parchment/45">
                招募星织后，可在角色详情永久阅读全五幕，并随时重看。
              </p>
              <div className="mx-auto mt-5 flex max-w-sm flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setActiveActId(null)}
                  className="min-h-11 rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
                >
                  返回剧情档案
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 rounded-xl border border-white/10 text-[12px] text-parchment/50 transition hover:text-parchment"
                >
                  关闭
                </button>
              </div>
            </div>
          ) : completion ? (
            <div className="rounded-2xl border border-gold/20 bg-panel/40 p-5 text-center sm:p-6">
              <p className="text-[10px] tracking-[0.3em] text-gold/60">
                第 {activeAct.index} 幕 · {activeAct.title}
              </p>
              <p className="mt-3 text-[13px] leading-6 text-parchment/65">
                {completion.alreadyCompleted
                  ? "本幕此前已完成，这次不重复发放奖励。"
                  : `首通奖励：${rewardLabel(completion.reward)}`}
              </p>
              <button
                type="button"
                onClick={() => setActiveActId(null)}
                className="mt-5 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
              >
                返回剧情档案
              </button>
            </div>
          ) : actCompleted ? (
            <div className="rounded-2xl border border-moss/20 bg-panel/40 p-5 text-center sm:p-6">
              <p className="text-[10px] tracking-[0.3em] text-moss/60">
                本幕已完成
              </p>
              <p className="mt-3 text-[12px] leading-6 text-parchment/45">
                可随时重看，不会重复发放奖励。
              </p>
              <button
                type="button"
                onClick={() => setActiveActId(null)}
                className="mt-5 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
              >
                返回剧情档案
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-gold/15 bg-panel/40 p-5 text-center sm:p-6">
              <p className="text-[10px] tracking-[0.3em] text-gold/55">
                本幕结束
              </p>
              <p className="mt-2 text-[12px] leading-6 text-parchment/50">
                首通奖励：
                {rewardLabel({
                  gold: activeAct.reward.gold,
                  starlight: activeAct.reward.starlight ?? 0,
                })}
              </p>
              {pendingCoreChoice ? (
                <>
                  <p className="mt-1 text-[11px] leading-5 text-parchment/35">
                    本幕的核心选择还没有完成。做出选择后才能领取首通奖励。
                  </p>
                  <button
                    type="button"
                    onClick={() => scrollToStoryChoice(pendingCoreChoice.id)}
                    className="mt-3 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
                  >
                    回到核心选择
                  </button>
                </>
              ) : (
                <>
                  {pendingLightChoice && (
                    <>
                      <p className="mt-1 text-[11px] leading-5 text-parchment/35">
                        还有一处日常互动没有完成，可以回去看看。
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          scrollToStoryChoice(pendingLightChoice.id)
                        }
                        className="mt-3 min-h-11 w-full rounded-xl border border-white/10 text-[12px] text-parchment/55 transition hover:text-parchment"
                      >
                        回到日常互动
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => void completeAct()}
                    disabled={busy}
                    className="mt-3 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20 disabled:opacity-40"
                  >
                    {busy ? "结算中…" : "完成本幕并领取首通奖励"}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setActiveActId(null)}
                className="mt-2 min-h-11 w-full rounded-xl border border-white/10 text-[12px] text-parchment/50 transition hover:text-parchment"
              >
                返回剧情档案
              </button>
            </div>
          )}
        </div>
      }
    >
      {activeAct.beats.map((beat, beatIndex) => {
        const previous = activeAct.beats[beatIndex - 1];
        const sceneChanged =
          !previous ||
          previous.location !== beat.location ||
          previous.time !== beat.time;
        const choice = beat.choice ?? null;
        const sceneLabel = [beat.location, beat.time]
          .filter(Boolean)
          .join(" · ");
        const selected = choice
          ? choice.options.find((option) => choices[choice.id] === option.id) ??
            null
          : null;

        return (
          <section key={beat.id}>
            {beatIndex > 0 &&
              (sceneChanged && sceneLabel ? (
                <SceneBreak label={sceneLabel} />
              ) : (
                <StoryDivider />
              ))}

            <StoryLines lines={beat.lines} />

            {choice && (
              <>
                <section
                  id={`choice-${choice.id}`}
                  aria-label={
                    choice.kind === "core" ? "剧情核心选择" : "日常互动选择"
                  }
                  className="my-10 scroll-mt-24 border-y border-gold/15 py-6 sm:my-12 sm:py-8"
                >
                  <p className="text-[10px] tracking-[0.24em] text-gold/60">
                    {choice.kind === "core" ? "你的选择" : "日常互动"}
                  </p>
                  <p className="mt-2.5 text-[15px] leading-7 text-parchment/75">
                    {choice.prompt}
                  </p>
                  <div
                    role="group"
                    aria-label={choice.prompt}
                    className="mt-4 grid gap-2"
                  >
                    {choice.options.map((option) => {
                      const active = selected?.id === option.id;
                      const locked = selected !== null;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          aria-disabled={locked && !active}
                          tabIndex={locked && !active ? -1 : 0}
                          onClick={() => {
                            if (!locked) choose(choice.id, option.id);
                          }}
                          className={`min-h-12 rounded-lg border px-4 py-3 text-left text-[14px] leading-6 transition ${
                            active
                              ? "border-gold/40 bg-gold/10 text-gold"
                              : locked
                                ? "cursor-default border-white/5 text-parchment/35"
                                : "border-white/10 bg-white/[0.02] text-parchment/75 hover:border-gold/30 hover:bg-gold/5 hover:text-parchment"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                  <p
                    className={`mt-3 text-[10px] text-parchment/35 ${
                      selected ? "" : "sr-only"
                    }`}
                    aria-live="polite"
                  >
                    {selected
                      ? "已记录你的选择，其他选项已锁定。"
                      : ""}
                  </p>
                </section>

                {selected && (
                  <>
                    <StoryLines lines={selected.response} />
                    {choice.after && <StoryLines lines={choice.after} />}
                  </>
                )}
              </>
            )}
          </section>
        );
      })}
    </StoryReader>
  );
}
