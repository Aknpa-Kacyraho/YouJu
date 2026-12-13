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
{{StoryReader}}
```

### CharacterStoryModal.tsx（阅读态部分）

```tsx
{{CharacterAct}}
```

### 剧情数据形态（未改）

```ts
{{Types}}
```

## 请回答

1. 这些修复是否引入新问题？特别看 `useStoryProgress` 的 `ResizeObserver`/`rAF` 清理、`storyKey` 重置、短内容初始 100% 的边界。
2. 连续旁白合并是否合理？有没有更好的分组策略（不要求改数据结构）？
3. 选项的 `aria-pressed` / `aria-disabled` / `tabIndex` 组合是否正确？键盘和屏幕阅读器有没有坑？
4. 还有没有 P1/P2 级问题？只列 3-6 条，必须具体到代码、属性或行为。
5. 如果只给一段代码示例，最值得改的是哪段？React + Tailwind，不引入依赖。

不要泛泛而谈；不要建议改数据结构、服务端协议或引入新依赖。
