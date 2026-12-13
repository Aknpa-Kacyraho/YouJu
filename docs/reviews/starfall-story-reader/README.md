# 星渡剧情阅读器改版 · 独立评审记录

> 日期：2026-12-13
> 对象：`apps/starfall-guild` 角色剧情/活动剧情/好感短事件的阅读界面。
> 评审方式：用户要求与 GPT 讨论；使用已登录的 ChatGPT 网页做一轮设计 + 前端代码评审。不是正式发布门禁。

## 文件

| 文件 | 内容 |
|---|---|
| `packet-template.md` | 评审包模板（背景、目标、重点问题、输出要求） |
| `build-packet.mjs` | 从当前源码拼出 `packet-round1.md` |
| `packet-round1.md` | 第一轮评审包（含 StoryReader 全文、阅读态代码、数据形态） |
| `round-1-response.md` | 第一轮 ChatGPT 原始回复（12,705 字符） |
| `packet-round2-template.md` / `packet-round2.md` | 第二轮评审包（只列已修复项与剩余风险） |
| `build-packet-round2.mjs` | 生成第二轮评审包 |
| `round-2-response.md` | 第二轮 ChatGPT 原始回复（7,471 字符） |
| `save-response.js` | 从网页读取 `[data-final-response]` 并写入临时目录的小工具 |

## 结论摘要

ChatGPT 认为：

- “章首彩页 + 连续滚动 + 角色名接排”的方向成立，比继续修补视觉小说播放器更符合现有素材。
- 主要问题：滚动进度不应每次 render 都计算；选项未完成与结算语义含糊；旁白逐句成段会像聊天记录；Modal 焦点/进度条边界；章首裁切策略。
- 建议保留 `StoryReader` 外壳 + 三个调用方的职责划分，不要把剧情状态塞进阅读器。
- 不建议引入新依赖或改数据结构。

## 本轮落地

- `StoryReader` 改用 `ResizeObserver` + `requestAnimationFrame` 的 `useStoryProgress`，按 `storyKey` 重置；移除无依赖 `useEffect`。
- 连续旁白合并成段；对白保留「角色名：台词」；正文 15/16px、行高 1.9/1.95，首行缩进 2em。
- 核心选择未完成时禁止领取首通奖励，日常互动可跳过；页首保留「跳过并结算」。
- 选项保持渲染、用 `aria-pressed`/`aria-disabled` 标记，避免选中后焦点丢失；`aria-live` 提示已记录。
- 阅读进度条加 `role="progressbar"` 与 `aria-valuenow`；正文滚动区可聚焦并带标签。
- `prefers-reduced-motion` 下关闭进度条过渡与平滑滚动。

## Round 2（有条件通过）

第二轮只问“修完还有没有 P1/P2”。ChatGPT 的判断：

- `useStoryProgress` 基本正确，但建议用 `useLayoutEffect` 重置滚动位置、加 `disposed` 防御、短内容不要显示虚假的 100%。
- 旁白合并方向正确，但不要机械地把同一 beat 的所有旁白都并成一段。
- 选项的 `aria-pressed` 不是理想的单选语义，建议补组标签与“其他选项已锁定”的提示。
- 声明 `aria-modal` 就必须有完整的焦点陷阱与焦点归还；场景空标签、正文与结算区域的语义边界也要处理。

已落地：

- `useLayoutEffect` 在绘制前重置滚动；`disposed` 标记防止旧回调更新；短内容隐藏进度条。
- 场景标签为空时退回普通分隔线。
- 选项容器加 `role="group"` + `aria-label`；提示改为“已记录你的选择，其他选项已锁定。”
- 发现并修复 App 层焦点陷阱的真实 bug：固定定位弹窗的 `offsetParent` 为 `null`，导致 Tab 会逃出对话框；改用 `getClientRects()` 后 Tab/Shift+Tab 正常循环，关闭阅读器后焦点回到触发按钮。
- 结算区包进 `<footer aria-label="章节结算">`，与正文分开。

## 未验证 / 下一轮

- 活动剧情入口当前未挂载，`EventStoryModal` 只做 typecheck/build 覆盖。
- 真机 Safari 软键盘与动态视口。
- 不同角色 `stage` 图在章首统一裁切下的构图。
- 若继续迭代，应把真实玩家试玩反馈作为主要依据，而不是继续增加装饰或组件。
