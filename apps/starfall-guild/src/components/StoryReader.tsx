import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
  const [scrollable, setScrollable] = useState(false);

  const updateProgress = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    const max = element.scrollHeight - element.clientHeight;
    if (max <= 1) {
      setScrollable(false);
      setProgress(0);
      return;
    }
    setScrollable(true);
    const next = Math.round(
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

  // 章节切换先重置滚动位置，再绘制，避免短暂显示上一幕的滚动位置。
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    element.focus({ preventScroll: true });
    setProgress(0);
    setScrollable(false);
    updateProgress();
  }, [storyKey, updateProgress]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    let disposed = false;
    const schedule = () => {
      if (!disposed) scheduleUpdate();
    };

    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    if (contentRef.current) observer.observe(contentRef.current);
    schedule();

    return () => {
      disposed = true;
      observer.disconnect();
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [storyKey, scheduleUpdate, updateProgress]);

  return {
    scrollRef,
    contentRef,
    progress,
    scrollable,
    onScroll: scheduleUpdate,
  };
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
  const { scrollRef, contentRef, progress, scrollable, onScroll } =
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
        {scrollable && (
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
        )}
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
          {footer && <footer aria-label="章节结算">{footer}</footer>}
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
