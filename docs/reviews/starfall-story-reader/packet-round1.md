# 星渡公会 · 剧情阅读器改造：设计讨论与代码评审

## 0. 这是什么

这是给一个已上线的小游戏《星渡公会》的剧情阅读界面做重构。不是正式发布门禁；想请你作为独立设计/前端评审者，直接指出问题、给可采用的代码例子。

## 1. 背景与用户反馈

- 技术栈：React 19 + Vite + Tailwind CSS 4，纯前端 SPA；剧情数据在共享 game-core 包，前端只读。
- 现状：角色剧情《星海的彼端》五幕，每幕 4 个 beat，第一幕约 389 行台词。旧播放器是视觉小说式：全屏背景 + 居中 3:4 不透明插画（不是透明立绘）+ 底部对话框 + 每句点“继续”。
- 素材现实：只有一个 guild-hall 背景；没有透明立绘、没有表情差分、没有多场景背景。把整张插画当立绘贴在全屏暗背景上，边缘生硬，看起来像海报浮在屏幕上。
- 用户原话：“这太狗屎了，你做成一章章读的小说算了。” 已确认方向：章首彩页 + 纯文字正文；对白用“角色名：台词”接排；活动剧情/角色事件也统一成同一套阅读器。
- 机制不能动：五幕解锁、选项记录、首通奖励、跳过结算、存档/服务端动作都保持；只换呈现。

## 2. 设计目标

1. 一幕 = 一页连续滚动的小说，不再逐句点击。
2. 章首用现有 stage 图裁成横版彩页，正文不再出现大图。
3. 旁白成段；对白“星织：躲一下。”接排；场景切换用细分隔线。
4. 选项内嵌在正文流中；选择后回应接排；读完在文末结算。
5. 顶部固定返回/标题/阅读进度；375px 可读，键盘可滚动，按钮 ≥44px，尊重 reduced motion。
6. 活动剧情与好感短事件复用同一个 StoryReader。

## 3. 当前实现代码

### 3.1 StoryReader.tsx（新增，完整）

```tsx
import { useEffect, useRef, useState, type ReactNode } from "react";

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * 长文本阅读器外壳：固定顶栏 + 可滚动正文 + 章首横幅。
 *
 * 不负责剧情状态，只负责“读”的排版与滚动进度；
 * 角色剧情、活动剧情、好感短事件共用这一套阅读体验。
 */
export function StoryReader({
  eyebrow,
  title,
  meta,
  heroImage,
  heroAlt = "",
  backLabel = "返回目录",
  onBack,
  headerExtra,
  children,
  footer,
}: {
  eyebrow: string;
  title: string;
  meta?: ReactNode;
  heroImage?: string;
  heroAlt?: string;
  backLabel?: string;
  onBack: () => void;
  headerExtra?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [progress, setProgress] = useState(0);

  function updateProgress() {
    const element = scrollRef.current;
    if (!element) return;
    const max = element.scrollHeight - element.clientHeight;
    if (max <= 1) {
      setProgress(100);
      return;
    }
    const ratio = Math.min(1, Math.max(0, element.scrollTop / max));
    setProgress(Math.round(ratio * 100));
  }

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    element.scrollTop = 0;
    element.focus({ preventScroll: true });
    updateProgress();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eyebrow, title]);

  useEffect(() => {
    updateProgress();
  });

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
            <span className="w-0 shrink-0 sm:w-px" aria-hidden="true" />
          )}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5">
          <div
            className="h-full bg-gradient-to-r from-gold/40 via-gold/70 to-gold transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
      </header>

      <div
        ref={scrollRef}
        tabIndex={-1}
        onScroll={updateProgress}
        className="relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain outline-none"
      >
        <article className="mx-auto w-full max-w-[46rem] px-5 pb-24 pt-5 sm:px-8 sm:pt-9">
          {heroImage ? (
            <div className="relative overflow-hidden rounded-2xl border border-gold/15 bg-panel">
              <img
                src={heroImage}
                alt={heroAlt}
                className="h-52 w-full object-cover object-[50%_16%] sm:h-72"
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
    <p className="mt-5 text-[15px] leading-7 text-parchment/80 sm:text-base sm:leading-[1.8]">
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
    <p className="mt-2.5 text-[15px] leading-7 text-parchment/85 sm:text-base sm:leading-[1.8]">
      <span className="mr-1 text-gold/75">{name}</span>
      <span className="mr-1 text-parchment/30">：</span>
      {children}
    </p>
  );
}

export function SceneBreak({ label }: { label: string }) {
  return (
    <div
      className="mt-12 flex items-center gap-3"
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
    <div
      className="mt-10 text-center text-[9px] tracking-[0.6em] text-gold/25"
      aria-hidden="true"
    >
      ✦ ✦ ✦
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

### 3.2 CharacterStoryModal.tsx（只贴阅读态部分，目录态未改）

```tsx
const firstBeat = activeAct.beats[0];
  const heroMeta =
    firstBeat && (firstBeat.location || firstBeat.time)
      ? [firstBeat.location, firstBeat.time].filter(Boolean).join(" · ")
      : undefined;

  return (
    <StoryReader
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
              {pendingChoice && (
                <>
                  <p className="mt-1 text-[11px] leading-5 text-parchment/35">
                    上方还有一处选择没有完成，可以回去补上。
                  </p>
                  <button
                    type="button"
                    onClick={() => scrollToStoryChoice(pendingChoice.id)}
                    className="mt-3 min-h-11 w-full rounded-xl border border-white/10 text-[12px] text-parchment/55 transition hover:text-parchment"
                  >
                    回到未完成的选择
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

            {beat.lines.map((line, index) => (
              <StoryLineView key={`${beat.id}-line-${index}`} line={line} />
            ))}

            {beat.choice && (
              <>
                <div
                  id={`choice-${beat.choice.id}`}
                  className="my-9 scroll-mt-24 rounded-2xl border border-gold/15 bg-panel/40 p-4 sm:p-5"
                >
                  <p className="text-[10px] tracking-[0.24em] text-gold/60">
                    {beat.choice.kind === "core" ? "你的选择" : "日常互动"}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-6 text-parchment/60">
                    {beat.choice.prompt}
                  </p>
                  {selected ? (
                    <p className="mt-4 border-l-2 border-gold/35 pl-4 text-[15px] leading-7 text-parchment/90 sm:text-base sm:leading-[1.8]">
                      {selected.label}
                    </p>
                  ) : (
                    <div className="mt-3 grid gap-2">
                      {beat.choice.options.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => choose(beat.choice!.id, option.id)}
                          className="min-h-11 rounded-xl border border-white/10 bg-ink/50 px-3 py-2 text-left text-[13px] leading-6 text-parchment/75 transition hover:border-gold/35 hover:bg-gold/10 hover:text-parchment"
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {selected && (
                  <>
                    {selected.response.map((line, index) => (
                      <StoryLineView
                        key={`${beat.id}-response-${index}`}
                        line={line}
                      />
                    ))}
                    {beat.choice.after?.map((line, index) => (
                      <StoryLineView
                        key={`${beat.id}-after-${index}`}
                        line={line}
                      />
                    ))}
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

### 3.3 ShortStoryModal.tsx（新增，完整）

```tsx
import type { CharacterDef, CharacterStory } from "../game/content";
import { StoryParagraph, StoryReader } from "./StoryReader";

export function ShortStoryModal({
  character,
  story,
  onClose,
}: {
  character: CharacterDef;
  story: CharacterStory;
  onClose: () => void;
}) {
  return (
    <StoryReader
      eyebrow={`角色事件 · 好感 ${story.threshold}`}
      title={story.title}
      meta={`${character.name} · ${character.title}`}
      heroImage={character.art.stage}
      heroAlt={character.name}
      backLabel="关闭"
      onBack={onClose}
      footer={
        <div className="mt-14 border-t border-gold/10 pt-8 text-center">
          <p className="text-[11px] text-parchment/35">记录已归入角色档案。</p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 min-h-11 w-full rounded-xl border border-gold/30 bg-gold/10 text-sm font-medium text-gold transition hover:bg-gold/20"
          >
            收下记录
          </button>
        </div>
      }
    >
      {story.paragraphs.map((paragraph, index) => (
        <StoryParagraph key={index}>{paragraph}</StoryParagraph>
      ))}
    </StoryReader>
  );
}
```

### 3.4 剧情数据形态（节选）

```ts
// StoryAct / StoryBeat / StoryChoice / StoryLine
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

// 第一幕开头几行
beats: [
    {
      id: "hoshiori-act-1-beat-1",
      location: "公会屋顶",
      time: "深夜",
      background: "guild-hall",
      lines: [
        n("莉西亚在楼下喊了三遍，说账本还在阁楼窗台上。你上去的时候，雨还没下透，瓦片上一层潮气，踩上去有点滑。"),
        n("账本果然在。旁边还坐着个人。"),
        n("星织缩在屋脊后面，裙摆掖在膝盖底下，手里抱着一摞纸。她看见你，先做了个噤声的手势。"),
        p("……你在这儿干嘛？"),
        h("躲一下。"),
        p("躲谁？"),
        h("可可。"),
        p("她又做新菜了？"),
        h("嗯。"),
        p("这次是什么？"),
        h("鱼。"),
        p("鱼怎么了？"),
        h("还在动。"),
        n("你想象了一下可可用锅铲追着鱼满厨房跑的样子，觉得她躲上来也合理。"),
        n("星织往旁边挪了挪，给你让出一块瓦。她面前浮着一点冰蓝的光，只有拇指大，暗得像随时会灭。"),
        p("这什么？"),
        h("公会招牌上的那颗星。"),
        p("招牌上的星会掉下来？"),
        h("不是掉。"),
        n("她想了想。"),
        h("是快没了。"),
        p("星星也会没？"),
        h("会。"),
        n("她低头在纸上写了两笔，又停住。"),
        h("我在想它叫什么。"),
        p("它还有名字？"),
        h("没有。"),
        p("那你现在取？"),
        h("嗯。"),
```

## 4. 我想请你重点看

1. 形态：这个“章首彩页 + 连续滚动 + 角色名接排”的方向是否成立？排版上具体哪里会显得廉价或不专业（字号、行高、段距、对白标识、场景分隔、章尾结算）？
2. 代码：`StoryReader` 的滚动进度实现有一个无依赖 `useEffect` + `onScroll` 双路径；`element.focus()` 自动聚焦；`updateProgress` 每次渲染定义。有没有更稳/更简单的写法？会不会有循环渲染、焦点抢走、短内容进度条 100% 的边界问题？
3. 选项：内嵌在正文中、选中后原地展开回应；未选时文末允许直接结算。这样处理是否比底部浮层好？有没有更好的“小说里的选择”交互？
4. 移动端/可访问性：375px、软键盘、屏幕阅读器、键盘 PageDown/Space、`prefers-reduced-motion`、`scrollIntoView` 的平滑滚动。有哪些必须修的？
5. 共享抽象：StoryReader 只负责外壳，三个调用方各自拼内容。这个 API 是否合理？有没有更值得的拆分？
6. 代码示例：请给 2-3 段可直接采用的代码（例如滚动进度 hook、章节排版/对白组件、选项块），用 React + Tailwind，不要引入新依赖。

## 5. 输出要求

- 中文；先给 6-10 条 findings，按严重度 P0/P1/P2/P3 排序，每条写清楚“哪里、为什么、怎么改”。
- 再给 2-3 段代码示例；只给最值得改的部分，不要重写整个文件。
- 不要泛泛而谈“注意可访问性”；请具体到选择器、属性、状态或代码结构。
- 不要建议引入新依赖、不要建议改数据结构或服务端协议。
- 这是设计讨论，不需要输出 JSON 门禁格式。
