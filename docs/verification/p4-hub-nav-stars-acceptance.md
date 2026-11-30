# T-021 导航星光与首屏星点验收

> 日期：2026-11-26
> 结论：**通过，转 DONE**。

## 验收环境

- `npm run build` 产物 + standalone，临时预览库 `.tmp/preview-t021.db`（验收后删除），端口 3102。
- 浏览器：Playwright Chromium。
- 个人站直接访问 `http://127.0.0.1:3102/site`；软导航测试用 `http://site.localhost:3102/`（Playwright 可访问，PowerShell 直连会被系统代理拦）。

## 结果

| 检查项 | 结果 |
|---|---|
| 首页 `aria-current` | `/site` → Home，唯一 |
| 子页面 `aria-current` | `/site/projects` → Projects |
| 前缀匹配 | `/site/projects/youju` → Projects |
| 软导航 | 点击 Projects：`/` → `/projects`，title 变 `Projects · Kacyraho`，`aria-current` 从 Home 切到 Projects，无溢出 |
| 星标视觉 | 3px `#b8a7e8` + 6px 柔光，字重仍 400；不抢标题 |
| 1440 星点 | 10 颗可见；`scrollWidth === clientWidth` |
| 375 星点 | 总 10、可见 3；导航 44px；无溢出 |
| 子页面星点 | 0（保持安静） |
| T-013 回归 | 焦点态仍是紫色 2px/3px；未发现颜色回退 |

## 截图

- `docs/verification/deep-space-1440-t021.png`
- `docs/verification/deep-space-375-t021.png`

## 未验证

- 生产 Caddy rewrite 下的软导航（本次用 `site.localhost` 模拟，行为一致）。
- 真机触控与屏幕阅读器。

## 结论

导航当前项星光标记、前缀匹配和软导航均正常；首屏星点 7→10 颗，未破坏克制感；移动端仍 3 颗；子页面保持稀疏。T-021 通过。
