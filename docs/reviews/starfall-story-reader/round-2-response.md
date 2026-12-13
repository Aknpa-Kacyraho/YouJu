ChatGPT 说：
星渡公会 · 阅读器改版 Round 2 评审

整体方向通过 仍有 P1/P2 风险

这轮比上一轮完整得多。尤其是阅读进度独立封装、选择后不卸载按钮、核心选择与日常互动分开结算，这些修复都解决了实际问题。

但我不会给无条件通过。

目前最值得关注的不是排版，而是阅读器的状态生命周期、无障碍语义，以及剧情选择的交互反馈。

下面只谈仍然存在的问题。

1. useStoryProgress：三个边界问题
① ResizeObserver + rAF 清理：基本正确，但有一个竞态

当前：

TypeScript
return () => {
  observer.disconnect();
  if (frameRef.current !== null) {
    window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }
};

正常情况下没有问题。

但考虑以下时序：

旧 storyKey 的 observer 触发。

scheduleUpdate 安排 rAF。

storyKey 改变，effect cleanup 取消 rAF。

新 effect 建立 observer。

React StrictMode 执行额外的 setup/cleanup。

目前代码依靠 frameRef 保证同一时刻只有一个任务，逻辑成立。

不过有一个值得修正的细节：scheduleUpdate 本身没有生命周期标识。如果将来回调来源增加，旧任务可能与新故事的更新共享同一个调度状态。

我建议增加一个局部有效性标记，或者在 cleanup 后确保调度状态彻底归零。

这不是当前必现的 P1，但属于生命周期防御。

② storyKey 重置：有一个真正的视觉问题
TypeScript
useEffect(() => {
  const element = scrollRef.current;
  if (!element) return;
  element.scrollTop = 0;
  element.focus({ preventScroll: true });
  updateProgress();

问题是 useEffect 在浏览器绘制之后执行。

切换章节时，React 可能先提交新章节内容，浏览器短暂显示旧滚动位置，随后才回到顶部。

长章节、快速切换时尤其明显。

建议将重置操作放入 useLayoutEffect。

它适合这种需要在绘制前同步调整 DOM 的场景。

注意：不需要把整个 ResizeObserver 生命周期都迁移过去。这里只是滚动位置和焦点初始化值得考虑。

③ 短内容初始 100%：逻辑成立，但语义不够准确
TypeScript
const max = element.scrollHeight - element.clientHeight;

const next =
  max <= 1
    ? 100
    : Math.round(
        Math.min(1, Math.max(0, element.scrollTop / max)) * 100,
      );

这里存在一个产品语义问题：

短剧情没有滚动需求，却显示 100% 阅读进度。

这在数学上可以解释为「已经到达内容底部」，但玩家可能理解成「剧情已经阅读完成」。

而这两件事并不相同。

建议区分：

不可滚动：进度条隐藏，或者使用中性完成状态。

可滚动但处于顶部：0%。

正常滚动：根据滚动位置计算。

我倾向于短内容隐藏进度条，而不是直接显示 100%。

2. 连续旁白合并：方向正确，但不要过度合并

我赞成 joinNarration。

原本每句旁白单独形成段落，容易让剧情呈现出 AI 生成文本逐句排列的感觉。

但这里需要避免另一个极端：

把同一 beat 的所有旁白全部合成一个段落。

推荐分组策略：

内容关系



排版




连续叙述同一动作



合并




同一人物连续心理活动



合并




时间、地点明显变化



分段




镜头切换、动作转折



分段




对白



独立显示




对白之后的独立反应



独立显示

例如：

推开门、看见屋内情况、注意到桌上的物品：可以合并。

发现物品异常、意识到有人来过：应该考虑分段。

人物说话后出现明显动作反应：不应该机械地并入前一段。

不要求修改数据结构。

只需要让 joinNarration 在现有 StoryLine[] 上识别说话人与旁白的边界，并保留合理的自然段。

另外，注意不要让两个独立的旁白句子仅仅因为 speaker 相同就被合并。

最终目标是形成自然阅读节奏，而不是减少 DOM 节点数量。

3. aria-pressed / aria-disabled / tabIndex：有一个语义问题

当前实现：

TypeScript
aria-pressed={active}
aria-disabled={locked && !active}
tabIndex={locked && !active ? -1 : 0}

这里最重要的问题是：

aria-pressed 表示按钮具有按下/未按下状态，通常用于 toggle button。

而你的选项实际是一个单选题。

例如玩家选择：

A：留下

B：离开

C：等待

这不是三个独立的 toggle button，而是一个单选组。

因此，虽然当前实现能够让屏幕阅读器感知选择状态，但语义并不理想。

我的建议

使用原生 radio 语义，或者保留 button，但明确采用单选组语义。

如果坚持当前按钮方案：

外层增加 role="group"。

外层提供 aria-label 或 aria-labelledby。

当前选项使用 aria-current 不合适，因为它表示当前项目，不表示选中状态。

不建议继续依赖 aria-pressed 表达单选状态。

另一个细节：

TypeScript
tabIndex={locked && !active ? -1 : 0}

选择完成后，其他按钮仍然存在，但被排除在 Tab 顺序之外。

这是合理的，但需要考虑：

如果玩家使用屏幕阅读器，选中之后如何知道其他选项已经锁定？

目前只有：

TypeScript
<p aria-live="polite">
  已记录你的选择。
</p>

它没有明确说明选择已经锁定、不能更改。

建议改为：

已记录你的选择，其他选项已锁定。

还有一点：如果 choose() 是异步保存，必须避免玩家在保存尚未成功时就看到永久锁定状态。这个要检查 choose 的具体实现，本次没有提供，不能直接判定。

4. 剩余 P1/P2 问题：按优先级排序

只列四项。

P1：dialog 缺少焦点管理
TypeScript
<div
  className="fixed inset-0 z-[70] ..."
  role="dialog"
  aria-modal="true"
  aria-label={`${eyebrow} · ${title}`}
>

这是目前最值得修复的问题。

声明了 aria-modal="true"，就意味着阅读器是模态对话框。

但代码没有体现：

打开时保存原始焦点并将焦点移入对话框。

Tab / Shift+Tab 焦点限制在对话框内部。

Escape 是否关闭。

关闭后焦点返回打开阅读器的触发元素。

目前你把焦点放到了正文滚动区，这是一个不错的起点，但并不能替代完整的 dialog 焦点管理。

尤其是使用键盘打开剧情后，焦点可能在返回按钮、正文和外部页面之间产生不一致的行为。

建议作为 P1 修复。

P2：ResizeObserver 可能造成不必要的高频 React 更新
TypeScript
const scheduleUpdate = useCallback(() => {
  if (frameRef.current !== null) return;
  frameRef.current = window.requestAnimationFrame(() => {
    frameRef.current = null;
    updateProgress();
  });
}, [updateProgress]);

虽然 updateProgress 做了相同数值判断：

TypeScript
setProgress((current) => (current === next ? current : next));

但 ResizeObserver 仍然可能因为正文布局变化持续触发。

建议保留当前 rAF 合并机制，但观察范围尽可能收敛。

当前同时观察：

TypeScript
observer.observe(element);
observer.observe(contentRef.current);

正文变化通常会反映到滚动容器的 scrollHeight。

因此，优先考虑只观察 content，或者只在确实需要检测容器尺寸变化时观察 scroll 容器。

两者不一定都需要。

P2：SceneBreak 的空 label
TypeScript
<SceneBreak
  label={[beat.location, beat.time].filter(Boolean).join(" · ")}
/>

如果两个字段都是空字符串，就会产生一个没有文字的 separator。

视觉上可能出现两条装饰线，但屏幕阅读器只会得到一个没有有效名称的分隔区域。

建议：

TypeScript
const sceneLabel = [beat.location, beat.time]
  .filter(Boolean)
  .join(" · ");

如果为空，使用普通的 StoryDivider，不要生成空的 SceneBreak。

P2：footer 没有明确的阅读结束语义
TypeScript
{children}
{footer}

footer 目前直接位于正文 article 内。

这不算 HTML 错误，但剧情结束、奖励领取、返回档案等操作已经属于阅读器的操作区域，而不是剧情正文。

建议把正文和结算区域在语义上分开。

例如正文 article 结束后，再放置独立的结算区域。

这样对辅助技术用户更容易理解，也避免正文内容和操作按钮混在一起。

5. 最值得修改的一段代码

如果只能改一段，我选择 useStoryProgress。

它是整个阅读器的底层基础，角色剧情、活动剧情、好感事件都会受到影响。

下面是我建议的实现方向：

TypeScript
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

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
        ? 0
        : Math.round(
            Math.min(1, Math.max(0, element.scrollTop / max)) * 100,
          );

    setProgress((current) => current === next ? current : next);
  }, []);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    element.scrollTop = 0;
    element.focus({ preventScroll: true });
    setProgress(0);
  }, [storyKey]);

  useEffect(() => {
    const element = scrollRef.current;
    const content = contentRef.current;

    if (!element) return;

    let disposed = false;

    const scheduleUpdate = () => {
      if (disposed || frameRef.current !== null) return;

      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;

        if (!disposed) {
          updateProgress();
        }
      });
    };

    const observer = new ResizeObserver(scheduleUpdate);

    observer.observe(element);

    if (content) {
      observer.observe(content);
    }

    element.addEventListener("scroll", scheduleUpdate, {
      passive: true,
    });

    scheduleUpdate();

    return () => {
      disposed = true;
      observer.disconnect();

      element.removeEventListener("scroll", scheduleUpdate);

      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [storyKey, updateProgress]);

  return {
    scrollRef,
    contentRef,
    progress,
  };
}

这里有几个变化：

useLayoutEffect 保证章节切换时先重置滚动位置，再绘制。

disposed 防止清理后的旧回调继续更新状态。

统一由 effect 管理 scroll 事件和 ResizeObserver。

rAF 在 cleanup 时取消。

短内容显示 0，而不是虚假的 100%。

注意：这个版本仍然保留了双 observer。它是偏保守的兼容方案，不是说双 observer 一定有问题。后续确认布局行为后，可以再收敛。

另外，短内容进度条隐藏需要在 StoryReader 层配合处理，不能仅靠这个 Hook 实现。

6. 最终验收意见

Round 2 评审结论

有条件通过

项目



结论




ResizeObserver / rAF



基本正确，建议加防御




storyKey 重置



建议 useLayoutEffect




短内容进度



需要调整语义




旁白合并



通过，注意自然段边界




选项无障碍



需要修正单选语义




对话框焦点管理



P1，必须补




场景分隔



P2




正文与结算区域



P2

我的实际建议：不要再大改阅读器架构。

这轮已经从结构性改造进入收尾阶段。

接下来只做三件事：

补齐 dialog 焦点管理。

修正进度条和选择控件的语义。

修复场景空标签与正文结算区域的边界。

最后进行一次真实键盘验收：

Tab 打开剧情。

打开后焦点进入阅读器。

Tab / Shift+Tab 不离开阅读器。

PageDown 正常阅读。

选择一个选项后，屏幕阅读器能知道选择已锁定。

Escape 关闭后焦点返回原来的触发按钮。

连续切换不同章节，进度不会继承上一幕。

做到这些，我认为这套 StoryReader 就可以作为星渡后续剧情的统一阅读组件冻结，不必继续在基础阅读体验上反复投入。