ChatGPT 说：
星渡公会 · 剧情阅读器独立评审
整体方向成立
建议修复后收尾

我的总体判断：这次重构是正确的，而且比继续修补旧视觉小说播放器更符合现有素材条件。

旧播放器的问题不是 CSS 不够精致，而是表现形式与素材能力不匹配：没有透明立绘、没有表情差分、没有多场景背景，却使用需要这些素材支撑的视觉小说布局。结果自然像一张插画被强行放在对话框后面。

新方案把视觉重心交还给文字，是合理的产品决策。

不过，当前实现还有几个值得在上线前修正的地方。尤其是：

阅读进度的计算和初始化。

对话与旁白的视觉层级。

选择状态与结算状态的关系。

Modal 的焦点管理和滚动容器语义。

多种剧情共用阅读器时的内容宽度与页首策略。

我不建议再扩大重构范围。下面按严重度排列。

一、Findings（按严重度排序）
P1：必须修复

1. StoryReader 没有真正解决 Modal 的焦点管理问题

位置：StoryReader.tsx

TypeScript
role="dialog"
aria-modal="true"

目前只是声明了对话框语义，但没有看到：

打开时保存原焦点。

关闭时恢复原焦点。

Tab 焦点限制在对话框内部。

Escape 关闭行为。

关闭时防止焦点落在已经卸载的元素上。

更值得注意的是：

TypeScript
element.focus({ preventScroll: true });

这里把焦点放在滚动容器上，但没有给用户明确的焦点入口。

建议：

阅读器打开时，将焦点放到标题或正文容器。

正文容器使用 tabIndex={0}，并设置清晰的 aria-label。

Escape 触发 onBack，但要避免跳过结算确认。

关闭时将焦点还给打开阅读器的按钮。

如果没有完整实现焦点陷阱，不要仅凭 aria-modal="true" 宣称这是完整模态对话框。

如果外层已有统一 Modal 管理器，应直接复用，不要在 StoryReader 里重复实现。

2. 无依赖 useEffect 是不必要的，而且会产生额外更新

位置：

TypeScript
useEffect(() => {
  updateProgress();
});

这是每次 React commit 都执行的 Effect。

而 updateProgress() 内部又调用：

TypeScript
setProgress(...)

虽然 React 对相同 primitive state 通常会进行 bailout，不一定形成无限循环，但这是不必要的更新路径。

更重要的是：内容高度发生变化时，进度不一定会重新计算。

例如：

选择选项后，回应文本插入正文。

字体加载后，文字重新排版。

图片加载后，正文高度变化。

窗口尺寸变化。

这些变化不一定伴随滚动事件。

建议改为 ResizeObserver 监听滚动内容和容器尺寸，滚动事件只负责更新当前位置。

另外，updateProgress 可以使用 useCallback，但这不是核心修复；真正需要的是明确的事件触发机制。

3. 选项尚未完成时，仍然允许直接结算，存在产品语义冲突

位置：CharacterStoryModal.tsx

当前逻辑：

TypeScript
{pendingChoice && (
  <button onClick={() => scrollToStoryChoice(pendingChoice.id)}>
    回到未完成的选择
  </button>
)}
<button onClick={() => void completeAct()}>
  完成本幕并领取首通奖励
</button>

这里实际上提供了两条路线：

补完选择。

不补选择，直接领取奖励。

这未必是错误，但需要确认业务规则。

如果选择属于剧情必需步骤，那么当前实现会让用户误以为选择是可选的。

如果允许不选，那么按钮文案就应该明确表达：

跳过未完成的选择并结算

我的建议是：

核心选择：必须完成。

日常互动：允许跳过。

结算前显示未完成选择数量。

不要让玩家必须滚回长篇正文寻找遗漏项。

这里不需要修改数据结构，只需要基于现有 kind 和 choices 做状态判断。

如果服务端本来就允许缺失选择，则前端也必须尊重这一规则，不能擅自把它升级为强制要求。

P2：强烈建议修复

4. 对白目前虽然接排，但视觉上仍然可能像一份聊天记录

位置：

TypeScript
export function StoryDialogue({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <p>
      <span>{name}</span>
      <span>：</span>
      {children}
    </p>
  );
}

当前所有对白都是同一种文字样式，只靠名字颜色区分。

389 行台词的长篇剧情里，这会出现两个问题：

旁白和对白的视觉节奏太接近。

连续对白容易形成机械的聊天记录感。

我建议保留「角色名：台词」格式，不要重新引入头像和对话框。

但可以加强三个细节：

角色名使用固定强调色，正文保持统一颜色。

旁白段落与对白之间有明显的段距差异。

连续同一角色发言时，不要每一句都产生很大的视觉间隔。

特别是旁白，不应该每一句都拆成独立的段落。

你的数据已经支持 n() 和 p() 这样的内容表达，UI 不需要改变数据结构，但需要避免把所有旁白都处理成相同的段距。

5. 章首彩页的尺寸和裁切策略不够稳

位置：

TypeScript
className="h-52 w-full object-cover object-[50%_16%] sm:h-72"

我认为这里有潜在的素材浪费。

不同角色的 stage 图可能有不同构图：

主体偏左或偏右。

人物占据画面上半部分。

画面本身已有文字或装饰。

主体靠近画面底部。

统一使用 object-position: 50% 16%，可能让部分角色的脸部或关键构图被裁掉。

另外，手机上 208px 的高度并不算很宽裕，标题和遮罩会进一步占用视觉空间。

建议：

手机端彩页高度约 180–210px。

桌面端约 260–300px。

标题区域增加底部渐变，而不是用过重的整图遮罩。

继续使用 object-cover，但不同素材允许通过现有资源配置指定裁切位置；不需要为此修改剧情数据结构。

还有一点：如果同一张图在角色五幕中重复出现，视觉上会很像重复的封面。

可以接受，但要让彩页有明确的章节标题和幕次信息，不能仅仅是重复展示角色图。

6. 场景分隔线的语义和视觉权重需要调整

位置：

TypeScript
<SceneBreak label={...} />

以及：

TypeScript
<StoryDivider />

现在场景变化和普通 beat 变化有两套分隔符，这个思路正确。

但有一个边界：

TypeScript
const sceneChanged =
  !previous ||
  previous.location !== beat.location ||
  previous.time !== beat.time;

第一段也会进入场景分隔判断，不过因为 beatIndex > 0，实际不会显示。

真正的问题在于：如果两个 beat 的地点和时间相同，但内容已经明显跨越了一段时间或叙事阶段，UI 不会给任何场景提示。

不建议让 UI 猜测剧情。

可以继续使用现有字段判断场景变化，把普通 beat 分隔弱化成较小的留白，不必每个 beat 都出现装饰符号。

我的建议：

场景切换：显示地点、时间和细线。

普通 beat：仅用留白。

✦ ✦ ✦ 不要高频出现。

7. 滚动容器和正文的高度关系需要修正

位置：

TypeScript
<div className="relative z-10 min-h-0 flex-1 overflow-y-auto ...">

这一段本身没问题。

但当前外层使用：

TypeScript
<div className="fixed inset-0 z-[70] flex h-dvh flex-col">

在移动端，需要考虑动态视口和软键盘。

建议至少：

保留 h-dvh。

正文使用 min-h-0。

滚动区域使用 overscroll-contain。

测试浏览器地址栏收缩、展开以及软键盘弹出后的可视区域。

不要在 body 和正文滚动区域同时允许独立滚动。

特别是顶部固定栏，应始终留在可视区域内。

8. 阅读进度条的边界条件与初始化时机不够可靠

位置：

TypeScript
if (max <= 1) {
  setProgress(100);
  return;
}

短内容直接显示 100% 是合理的，但它有一个语义问题：

刚打开时正文只有一屏，用户还没有阅读，就显示 100%。

这在短事件里会尤其明显。

我建议：

内容不足一屏：显示 100%，但把它解释为阅读进度已到达末尾。

初始滚动位置为 0 且内容超过一屏：显示 0%。

正文高度变化后重新计算。

不要在每次 render 后计算。

另外，当前 useEffect 只依赖 eyebrow 和 title，如果切换到另一个章节恰好标题相同，滚动位置可能不会重置。

最好显式传入稳定的章节标识，或者让阅读器在切换章节时由父组件 remount。

P3：体验打磨

9. StoryReader 的 API 基本合理，但缺少章节身份和阅读模式配置

目前 API：

TypeScript
<StoryReader
  eyebrow={...}
  title={...}
  heroImage={...}
  footer={...}
>
  {children}
</StoryReader>

我赞成这种设计：阅读器只管理外壳，调用方负责剧情内容和业务结算。

不要把 choose()、completeAct()、奖励展示等业务逻辑塞进 StoryReader。

但建议增加一个很小的抽象：

TypeScript
storyKey: string;

用它明确标识当前阅读内容，负责章节切换时重置滚动。

此外，三个调用方的页首信息不完全相同：

角色主线：幕次、标题、地点、时间。

活动剧情：活动名称、章节信息。

好感事件：角色名称、好感门槛。

目前 eyebrow/title/meta 足以表达这些差异，不需要再引入复杂的配置系统。

10. prefers-reduced-motion 目前只覆盖了部分滚动行为

当前：

TypeScript
behavior: prefersReducedMotion() ? "auto" : "smooth"

这比完全不处理要好，但还有两个遗漏：

CSS 进度条仍然有 duration-150。

系统偏好变化后，代码没有主动监听。

建议使用 CSS 媒体查询统一处理动画：

CSS
@media (prefers-reduced-motion: reduce) {
  .story-progress {
    transition: none !important;
  }

  .story-reader * {
    scroll-behavior: auto !important;
  }
}

另外，PageDown、方向键和 Space 应当交给原生滚动容器处理，不要额外实现翻页监听。

尤其不要监听 Space 后调用 preventDefault()，否则会破坏按钮和原生键盘操作。

二、代码示例

下面给三段我认为最值得直接替换的代码。

示例 1：重写阅读进度逻辑

这是最值得先改的部分。

目标：

不再每次 render 都运行 Effect。

滚动事件和尺寸变化分别处理。

使用 ResizeObserver 处理选项回应展开、字体排版变化。

使用 requestAnimationFrame 合并滚动更新。

章节切换时重置位置。

TypeScript
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

function useStoryProgress(storyKey: string) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const frameRef = useRef<number | null>(null);

  const [progress, setProgress] = useState(0);

  const updateProgress = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const max = el.scrollHeight - el.clientHeight;

    const next =
      max <= 1
        ? 100
        : Math.round(
            Math.min(1, Math.max(0, el.scrollTop / max)) * 100
          );

    setProgress((prev) => prev === next ? prev : next);
  }, []);

  const scheduleUpdate = useCallback(() => {
    if (frameRef.current !== null) return;

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      updateProgress();
    });
  }, [updateProgress]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    el.scrollTop = 0;
    updateProgress();

    const observer = new ResizeObserver(scheduleUpdate);

    observer.observe(el);

    if (contentRef.current) {
      observer.observe(contentRef.current);
    }

    return () => {
      observer.disconnect();

      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [storyKey, scheduleUpdate, updateProgress]);

  return {
    scrollRef,
    contentRef,
    progress,
    onScroll: scheduleUpdate,
  };
}

StoryReader 中：

TypeScript
const {
  scrollRef,
  contentRef,
  progress,
  onScroll,
} = useStoryProgress(storyKey);

对应结构：

TypeScript
<div
  ref={scrollRef}
  tabIndex={0}
  aria-label="剧情正文，可使用键盘滚动阅读"
  onScroll={onScroll}
  className="relative z-10 min-h-0 flex-1
    overflow-y-auto overscroll-contain
    outline-none"
>
  <article
    ref={contentRef}
    className="mx-auto w-full max-w-[46rem]
      px-5 pb-24 pt-5 sm:px-8 sm:pt-9"
  >
    {children}
    {footer}
  </article>
</div>

进度条：

TypeScript
<div
  role="progressbar"
  aria-label="剧情阅读进度"
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={progress}
  className="absolute inset-x-0 bottom-0 h-[2px] bg-white/5"
>
  <div
    className="story-progress h-full bg-gold"
    style={{ width: `${progress}%` }}
  />
</div>

注意两个细节：

ResizeObserver 监听的是 article 和滚动容器，不需要观察每一个段落。

storyKey 必须在切换章节时变化，不能直接使用标题，因为标题不保证唯一。

另外，React StrictMode 下 Effect 可能执行额外的开发期清理和重新建立，因此 observer 和 RAF 的清理不能省略。

示例 2：把旁白和对白的视觉层级拉开

我建议正文整体采用接近纸本文学阅读的排版，而不是游戏 UI 的紧凑排版。

TypeScript
export function StoryParagraph({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <p className="mt-5 text-[15px] leading-[1.95]
      tracking-[0.015em] text-parchment/75
      sm:text-base sm:leading-[2]">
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
    <p className="mt-2 text-[15px] leading-[1.85]
      text-parchment/90
      sm:text-base sm:leading-[1.9]">
      <span className="font-medium text-gold/85">
        {name}
      </span>
      <span className="mx-1.5 text-parchment/30">
        ：
      </span>
      {children}
    </p>
  );
}

这套参数的意图：

元素



手机端



桌面端




正文



15px



16px




正文行高



1.95



2




对白



15px



16px




对白行高



1.85



1.9




正文段距



20px



20px




对白段距



8px



8px

为什么对白比旁白稍微紧凑？

因为对白本身已经有角色名作为视觉锚点，不需要再依靠很大的段距区分。

还有一个建议：不要把角色名做成彩色徽章，也不要给每个角色分配一套鲜艳颜色。你目前的暗色、金色视觉体系足够了。

重要：段落分组比单纯调整 CSS 更重要。 如果 389 行剧情全部是一个个独立短句，即使行高调整得很好，也依然像聊天记录。内容制作时应该让连续的叙述自然组成段落，而不是机械地一行一个旁白。

示例 3：更明确的小说内嵌选择块

目前选项框整体方向没问题，但选择后的展示略显突兀。

建议让选项像正文中的一个叙事节点，而不是突然弹出一个独立功能卡片。

TypeScript
function StoryChoiceBlock({
  prompt,
  options,
  selected,
  onChoose,
}: {
  prompt: string;
  options: {
    id: string;
    label: string;
  }[];
  selected: string | null;
  onChoose: (id: string) => void;
}) {
  return (
    <section
      aria-label="剧情选择"
      className="my-10 border-y border-gold/15
        py-6 sm:my-12 sm:py-8"
    >
      <p className="text-[10px] tracking-[0.24em]
        text-gold/60">
        你的选择
      </p>

      <p className="mt-3 text-[15px] leading-7
        text-parchment/80">
        {prompt}
      </p>

      <div className="mt-5 grid gap-2.5">
        {options.map((option) => {
          const active = selected === option.id;

          return (
            <button
              key={option.id}
              type="button"
              disabled={selected !== null}
              aria-pressed={active}
              onClick={() => onChoose(option.id)}
              className={[
                "min-h-12 rounded-lg border px-4 py-3",
                "text-left text-sm leading-6 transition-colors",
                active
                  ? "border-gold/40 bg-gold/10 text-gold"
                  : "border-white/10 bg-white/[0.02] text-parchment/70 hover:border-gold/30 hover:bg-gold/5",
                "disabled:cursor-default",
              ].join(" ")}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {selected !== null && (
        <p
          className="mt-4 border-l-2 border-gold/40
            pl-4 text-[12px] text-gold/60"
          aria-live="polite"
        >
          已记录你的选择。
        </p>
      )}
    </section>
  );
}

这里展示的是选择块本身，实际调用时仍然使用你已有的 choose() 和 choices 状态。

注意：不要在选择后立即禁用所有选项，除非你的业务明确规定本次阅读不允许修改选择。重看剧情时，最好保留原有选择记录的展示逻辑。

另外，回应文本应该紧跟选择块之后正常进入正文流，而不是塞进选择卡片内部。这样读起来才像小说，而不是表单。

三、几个容易遗漏的实现细节
1. 选项回应的顺序是对的，但要避免重复表达

你现在的顺序：

显示玩家选择的 selected.label。

显示 selected.response。

显示 choice.after。

我赞成。

它符合小说的阅读逻辑：玩家做出行动，然后看到角色如何回应，最后进入共通叙事。

但有一个内容制作问题：

label 同时是选项按钮文案和玩家行动回显。这意味着它不能只是抽象的选项标题。

例如：

不太好：「温柔地回应」

更好：「我把伞往她那边挪了挪。」

后者自然能够接在对白后面。

2. scrollIntoView 应当考虑滚动容器和固定栏

你现在：

TypeScript
document.getElementById(`choice-${choiceId}`)?.scrollIntoView({
  behavior: prefersReducedMotion() ? "auto" : "smooth",
  block: "center",
});

功能上可以工作，但建议补上：

TypeScript
scrollMarginTop:

更简单的方式是在目标元素上设置：

TypeScript
className="scroll-mt-24"

另外，建议避免用全局 ID 查找后直接操作 DOM。可以逐步改成由阅读器内部维护选择节点引用，但这不是本次必须做的事情。

3. 375px 屏幕的实际排版

我对目前的 max-w-[46rem] 没意见。

建议最终采用：

项目



建议




正文最大宽度



46rem




手机左右边距



20px




桌面左右边距



32px




手机字号



15px




正文行高



1.9–2




正文段距



20–24px




选项按钮高度



至少 48px




章首图片



手机 180–210px




正文底部留白



80–96px

尤其不要为了显示更多文字，把手机端字号压到 13px。

剧情阅读器的目标是阅读，不是提高单位屏幕的信息密度。

四、共享抽象最终建议

我建议保持现在的组件关系：

StoryReader

滚动、进度、页首、阅读区域、焦点管理

Character

主线剧情

Event

活动剧情

Short

好感事件

共享内容组件

StoryParagraph / StoryDialogue / SceneBreak / StoryChoiceBlock

职责划分：

组件



负责



不负责




StoryReader



阅读容器、进度、页首



剧情状态




StoryParagraph



旁白排版



剧情解析




StoryDialogue



对白排版



角色业务




SceneBreak



场景转换



判断剧情转场




StoryChoiceBlock



选择交互展示



奖励结算




CharacterStoryModal



主线状态、选择、结算



底层排版




ShortStoryModal



好感事件展示



重复实现阅读器

活动剧情直接复用，不需要单独做第三套阅读界面。

五、最终修改优先级

我不建议继续增加组件，也不建议重新设计一套剧情 DSL。

P1

必须处理

移除无依赖 useEffect。
使用尺寸观察处理正文高度变化。
明确未完成选择的结算规则。
补足 Modal 焦点管理。
P2

建议处理

拉开旁白与对白的排版层级。
调整章首图裁切和手机高度。
降低普通 beat 分隔符的存在感。
处理动态视口和 reduced motion。
P3

有余力再处理

增加 storyKey。
统一选择块组件。
优化选择定位和键盘体验。

最终结论：通过设计方向，不建议推翻现有实现。

我认为这次最重要的不是把阅读器做得多华丽，而是让它真正像一本小说：

插画只负责建立章节氛围。

旁白负责叙事。

对白负责人物关系。

选择负责玩家参与。

结算负责明确反馈。

尤其是第一幕那段屋顶对话。它本身已经有生活细节、人物互动和自然的叙事节奏，不需要传统视觉小说播放器不断打断阅读。

我会把这次重构的验收重点放在连续阅读体验，而不是动画、装饰和组件数量上。 只要手机端能舒适地读完一整幕，选项不会打断阅读，结算不会丢失状态，这个版本就已经达到了重构目的。