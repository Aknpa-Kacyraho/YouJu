# 星渡公会 · 阅读器改版 Round 2：确认修复与剩余风险

上一轮你评审了旧版“章首彩页 + 连续滚动”方案。我们按建议改了。这一轮请只关注**仍然存在的问题**，不要重复已经修好的项。

## 上一轮 → 本轮改动

- 移除无依赖 `useEffect`；改为 `useStoryProgress(storyKey)` + `ResizeObserver` + `requestAnimationFrame`，按 `storyKey` 重置。
- 连续旁白合并成段（`joinNarration`），对白保留「角色名：台词」。
- 核心选择未完成时禁止领取首通奖励；日常互动可跳过；页首保留「跳过并结算」。
- 选项保持渲染，用 `aria-pressed` / `aria-disabled` / `tabIndex` 标记，避免选中后按钮卸载导致焦点丢失；`aria-live` 提示已记录。
- 正文滚动区 `tabIndex=0` + `aria-label`；进度条 `role="progressbar"` + `aria-valuenow`；`prefers-reduced-motion` 下关闭过渡。
- 章首彩页保留 `50% 16%`，但开放 `heroPosition` 覆盖。
- `StoryReader` / 角色剧情 / 活动剧情 / 好感短事件共用；`storyKey` 标识章节。
- 正文 15/16px、行高 1.9/1.95，首行缩进 2em。

## 新代码

### StoryReader.tsx（完整）

```tsx
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function useStoryProgress(storyKey: string) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const [progress, setProgress] = useState(0);

  const updateProgress = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const max = element.scrollHeight - element.clientHeight;
    const next =
      max <= 1
        ? 100
        : Math.round(
            Math.min(1, Math.max(0, element.scrollTop / max)) * 100,
          );
    setProgress((current) => (current === next ? current : next));
  }, []);

  const scheduleUpdate = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      updateProgress();
    });
  }, [updateProgress]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    element.focus({ preventScroll: true });
    updateProgress();

    const observer = new ResizeObserver(scheduleUpdate);
    observer.observe(element);
    if (contentRef.current) observer.observe(contentRef.current);

    return () => {
      observer.disconnect();
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [storyKey, scheduleUpdate, updateProgress]);

  return { scrollRef, contentRef, progress, onScroll: scheduleUpdate };
}

/**
 * 长文本阅读器外壳：固定顶栏 + 可滚动正文 + 章首横幅。
 *
 * 不负责剧情状态，只负责“读”的排版与滚动进度；
 * 角色剧情、活动剧情、好感短事件共用这一套阅读体验。
 */
export function StoryReader({
  storyKey,
  eyebrow,
  title,
  meta,
  heroImage,
  heroAlt = "",
  heroPosition = "50% 16%",
  backLabel = "返回目录",
  onBack,
  headerExtra,
  children,
  footer,
}: {
  storyKey: string;
  eyebrow: string;
  title: string;
  meta?: ReactNode;
  heroImage?: string;
  heroAlt?: string;
  heroPosition?: string;
  backLabel?: string;
  onBack: () => void;
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const { scrollRef, contentRef, progress, onScroll } =
    useStoryProgress(storyKey);

  return (
    <div
      className="fixed inset-0 z-[70] flex h-dvh flex-col bg-ink"
      role="dialog"
      aria-modal="true"
      aria-label={`${eyebrow} · ${title}`}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% -12%, rgba(216,181,106,0.10), transparent 55%), radial-gradient(circle at 88% 8%, rgba(120,170,255,0.05), transparent 42%), linear-gradient(180deg, rgba(20,17,13,0) 40%, rgba(10,8,6,0.55) 100%)",
        }}
      />

      <header className="relative z-20 shrink-0 border-b border-white/5 bg-ink/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-2 px-2.5 sm:h-16 sm:gap-4 sm:px-6">
          <button
            type="button"
            onClick={onBack}
            className="flex min-h-11 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-ink/60 px-2.5 text-[11px] text-parchment/60 transition hover:border-gold/25 hover:text-parchment sm:px-3"
          >
            <span aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </button>
          <p className="min-w-0 flex-1 truncate text-center text-[10px] tracking-[0.2em] text-gold/55 sm:text-[11px]">
            {eyebrow}
          </p>
          {headerExtra ? (
            <div className="flex shrink-0 items-center">{headerExtra}</div>
          ) : (
            <span className="w-9 shrink-0 sm:w-0" aria-hidden="true" />
          )}
        </div>
        <div
          className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5"
          role="progressbar"
          aria-label="剧情阅读进度"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div
            className="story-progress h-full bg-gradient-to-r from-gold/40 via-gold/70 to-gold transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </header>

      <div
        ref={scrollRef}
        tabIndex={0}
        aria-label="剧情正文，可使用方向键或 PageDown 滚动阅读"
        onScroll={onScroll}
        className="story-scroll relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold/35"
      >
        <article
          ref={contentRef}
          className="mx-auto w-full max-w-[46rem] px-5 pb-24 pt-5 sm:px-8 sm:pt-9"
        >
          {heroImage ? (
            <div className="relative overflow-hidden rounded-2xl border border-gold/15 bg-panel">
              <img
                src={heroImage}
                alt={heroAlt}
                className="h-52 w-full object-cover sm:h-72"
                style={{ objectPosition: heroPosition }}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/35 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
                <p className="text-[10px] tracking-[0.28em] text-gold/75">
                  {eyebrow}
                </p>
                <h1 className="mt-1.5 font-display text-[26px] leading-tight text-parchment sm:text-4xl">
                  {title}
                </h1>
                {meta && (
                  <p className="mt-2 text-[11px] tracking-[0.08em] text-parchment/50">
                    {meta}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="border-b border-gold/15 pb-7">
              <p className="text-[10px] tracking-[0.28em] text-gold/70">
                {eyebrow}
              </p>
              <h1 className="mt-2 font-display text-[26px] leading-tight text-parchment sm:text-4xl">
                {title}
              </h1>
              {meta && (
                <p className="mt-2 text-[11px] tracking-[0.08em] text-parchment/50">
                  {meta}
                </p>
              )}
            </div>
          )}

          <div className="mt-2 sm:mt-4">{children}</div>
          {footer}
        </article>
      </div>
    </div>
  );
}

export function StoryParagraph({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 text-[15px] leading-[1.9] tracking-[0.01em] text-parchment/80 [text-indent:2em] sm:text-base sm:leading-[1.95]">
      {children}
    </p>
  );
}

export function StoryDialogue({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <p className="mt-2 text-[15px] leading-[1.85] text-parchment/90 [text-indent:2em] sm:text-base sm:leading-[1.9]">
      <span className="font-medium text-gold/85">{name}</span>
      <span className="mx-1 text-parchment/30">：</span>
      {children}
    </p>
  );
}

export function SceneBreak({ label }: { label: string }) {
  return (
    <div
      className="mt-10 flex items-center gap-3"
      role="separator"
      aria-label={label}
    >
      <span className="h-px flex-1 bg-gradient-to-r from-transparent to-gold/20" />
      <span className="shrink-0 text-[10px] tracking-[0.25em] text-gold/45">
        {label}
      </span>
      <span className="h-px flex-1 bg-gradient-to-l from-transparent to-gold/20" />
    </div>
  );
}

export function StoryDivider() {
  return (
    <div className="mt-9 flex justify-center" aria-hidden="true">
      <span className="h-px w-10 bg-gold/15" />
    </div>
  );
}

export function scrollToStoryEnd() {
  window.requestAnimationFrame(() => {
    document.getElementById("story-end")?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });
  });
}

export function scrollToStoryChoice(choiceId: string) {
  document.getElementById(`choice-${choiceId}`)?.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "center",
  });
}
```

### CharacterStoryModal.tsx（阅读态部分）

```tsx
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
        const selected = choice
          ? choice.options.find((option) => choices[choice.id] === option.id) ??
            null
          : null;

        return (
          <section key={beat.id}>
            {beatIndex > 0 &&
              (sceneChanged ? (
                <SceneBreak
                  label={[beat.location, beat.time].filter(Boolean).join(" · ")}
                />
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
                  <div className="mt-4 grid gap-2">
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
                  {selected && (
                    <p
                      className="mt-3 text-[10px] text-parchment/35"
                      aria-live="polite"
                    >
                      已记录你的选择。
                    </p>
                  )}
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
```

### 剧情数据形态（未改）

```ts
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
```

## 请回答

1. 这些修复是否引入新问题？特别看 `useStoryProgress` 的 `ResizeObserver`/`rAF` 清理、`storyKey` 重置、短内容初始 100% 的边界。
2. 连续旁白合并是否合理？有没有更好的分组策略（不要求改数据结构）？
3. 选项的 `aria-pressed` / `aria-disabled` / `tabIndex` 组合是否正确？键盘和屏幕阅读器有没有坑？
4. 还有没有 P1/P2 级问题？只列 3-6 条，必须具体到代码、属性或行为。
5. 如果只给一段代码示例，最值得改的是哪段？React + Tailwind，不引入依赖。

不要泛泛而谈；不要建议改数据结构、服务端协议或引入新依赖。
