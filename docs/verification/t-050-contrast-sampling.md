# T-050 danger / success 实际对比度采样

> 日期：2026-11-27
> 状态：只读采样，不修改 token/业务颜色
> 方法：本机 standalone + 临时库 `.tmp/preview-batch2.db`、端口 3117；Playwright 在真实页面注入**与组件相同的 Tailwind class**，读取 computed color/background，并用 Canvas 按最近不透明父背景合成实际像素颜色；服务结束后已停止、临时库已删除。
> 说明：未跑真实 4 人局；注入法使用实际浏览器 CSS 解析与合成，非纯变量手算。C4 最终验收的 375px 截图取样也作为基线引用。

## 1. 采样结果

| 组合 | 文本色 | 元素背景（computed） | 父背景 | 合成背景 | 对比度 |
|---|---|---|---|---|---|
| danger / `bg-danger/5` on `surface` | `rgb(224,91,91)` | `oklab(... / 0.05)` | `rgb(17,24,33)` | `rgb(27,27,36)` | **4.734:1** |
| danger / `bg-danger/5` on `canvas` | `rgb(224,91,91)` | `oklab(... / 0.05)` | `rgb(10,14,19)` | `rgb(21,18,23)` | **5.144:1** |
| success / `bg-success/15` on `surface-raised` | `rgb(79,174,134)` | `oklab(... / 0.15)` | `rgb(23,33,44)` | `rgb(31,54,57)` | **4.700:1** |
| danger / `bg-danger/10` on `canvas`（关闭房间按钮） | `rgb(224,91,91)` | `oklab(... / 0.1)` | `rgb(10,14,19)` | `rgb(31,22,26)` | **4.897:1** |

- 普通文本目标 ≥4.5:1：四项全部通过。
- 最小余量：success 状态 pill 4.700:1（约 +0.20）；danger banner on surface 4.734:1（约 +0.23）。
- 关闭房间按钮仍为 `bg-danger/10`，未在本轮改；4.897:1 通过。

## 2. 与既有基线

- `docs/verification/play-ui-p1-c4-final-acceptance.md` 的 375px 截图取样：
  - C1 登录错误横幅（surface）4.698:1；
  - C2 房间错误横幅（canvas + 渐变）4.83:1；
  - C3 出牌结果未知横幅（canvas）4.83:1。
- 本轮 computed + Canvas 合成值与截图基线同向，差异来自 body 背景渐变/采样点；均 ≥4.5。
- success pill 这次为新增采样，4.700:1。

## 3. 结论

- 当前 `danger/5` 错误/不确定横幅、`success/15` 状态 pill、`danger/10` 关闭按钮均满足普通文本对比度。
- 未修改 `--color-danger` / `--color-success` 或任何组件颜色；仅记录，供后续 token 调整前复测。
- 后续若调整 token、背景透明度或字体字重，需重新采样这四组组合。

## 4. 边界

- 注入元素与真实组件使用相同 class，但未覆盖真实页面所有渐变叠层；真实截图基线仍以 C4 验收为准。
- 未启动真实 4 人局；success pill 的实际 DOM 父背景 `surface-raised` 已按组件结构模拟。
- 未改业务/规则/API/SSE/权限；未提交。
