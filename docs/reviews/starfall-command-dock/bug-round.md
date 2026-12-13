# 星渡 v1.3.0 功能坞 · Bug 评审

> 当前生产：v1.3.0 前端已上线（左侧功能坞 + 抽屉/全屏 Sheet）
> 目标：找出真实 bug，最小修复后收尾。

## 1. 已实现

- 顶部 4 tab：公会/招募/角色/远征。
- 角色卡下方 CommandDock：背包/每日委托/排行榜。
- `FeaturePanelHost`：桌面右侧抽屉、移动端全屏 Sheet；遮罩、Esc、焦点陷阱、关闭后焦点返回、body 滚动锁定。
- 复用 `InventoryPanel`、`DailyTasksPanel`、`LeaderboardPanel`。
- 每日委托「去完成」先关面板再跳转；新手手册「每日委托」打开面板。

## 2. 我怀疑的 bug

### P0/P1

1. **每日委托在非公会 tab 打开时，“强化一次设施”跳转失效**
   - `handleDailyTaskAction` 只关闭面板并 `scrollIntoView("#facilities-panel")`，但该元素只在公会 tab 渲染；如果玩家在远征/招募 tab 打开每日委托，点击后什么都不发生。
   - 建议：设施类动作先 `setTab("guild")`，再延时滚动。

2. **背景可访问性**
   - `FeaturePanelHost` 视觉遮罩了背景，但没有给 `main` 加 `aria-hidden`/`inert`；屏幕阅读器仍能读到背景内容。
   - 建议：面板打开时给 `main` 加 `aria-hidden="true"`，关闭恢复；或使用 `inert`。

3. **未知/已下架收藏品在背包中不可见**
   - `paidExpedition.collectibles` 保留未知 ID，但 `InventoryPanel` 只渲染 `PAID_COLLECTIBLES` 中仍存在的定义；旧 ID 会静默消失。
   - 建议：对未知 ID 显示“旧版本收藏品”占位卡/列表，不删除数据。

### P2

4. **标题重复**
   - 抽屉 header 已写「背包/每日委托/全服探索榜」，面板内部又写一遍同名小标题，视觉重复、浪费移动端空间。
   - 建议：面板内改为「今日进度」「S1 赛季」或移除小标题。

5. **切换面板时的滚动位置**
   - `FeaturePanelHost` 的滚动容器在 feature 变化时复用，可能继承上一面板的 scrollTop；当前背景被遮罩，直接切换场景少，但建议用 `key={feature}` 重置。

6. **Toast 与 Sheet 层级**
   - toast 与 host 同为 `z-50`，且 DOM 在 host 之后；移动端可能盖在 Sheet 底部内容上。
   - 建议：明确 toast 层级，或打开面板时把 toast 提到 Sheet 上方但避开主操作区。

7. **焦点返回目标被卸载**
   - 每日委托跳转会先关面板再切 tab；如果触发按钮在移动端紧凑 dock 中因切 tab 被卸载，焦点返回会落到 body。
   - 建议：接受（用户主动导航）或把焦点移到新 tab 的主标题。

### 其他待确认

8. 功能坞按钮是否需要徽标（每日可领数量、排行榜未领奖励）？首版没做，我倾向保持简单。
9. 是否需要给功能坞按钮加 `aria-haspopup="dialog"` / `aria-expanded`？
10. 打开面板时是否需要暂停排行榜 10/60 秒轮询？现在面板关闭即卸载，没问题；但面板打开时轮询继续。
11. 移动端 Sheet 的 `100dvh`、safe-area、横屏切换是否有布局风险？

## 3. 请输出

- 对 1–11 逐项判断：真 bug / 可接受 / 建议改；给优先级。
- 是否还有我遗漏的 P0/P1（焦点、滚动、嵌套弹窗、图片、登录/游客、每日任务状态、排行榜请求、移动端）。
- 给最小修复清单（按文件/行为），不要重写整个功能坞。
- 修复后最小回归测试清单。
