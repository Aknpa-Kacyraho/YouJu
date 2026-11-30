# T-009 首页 Deep Space 视觉验收

> 日期：2026-11-26
> 任务：个人站首页 Deep Space 视觉升级（仅 `kacyraho.site` 首页）
> 结论：**通过，转 DONE**；不阻塞发布，遗留两项 P2 小卡。

## 1. 验收环境

- 代码级验证由 `team/ui` 执行：`typecheck` / `lint` / `test`（35 文件 / 179 项）/ `build` 全部通过。
- 总设计师独立视觉验收：`npm run build` 产物 + standalone，指向**临时预览库** `.tmp/preview-deepspace.db`（`prisma migrate deploy` 创建，验收后删除），端口 3100。
- 浏览器：Playwright Chromium，访问 `http://site.localhost:3100/`（走正式 Host rewrite，避免 `localhost/site` 的导航 404）。
- 开发库 `data/youju.db` 未被读写；未执行开发库 migration。

## 2. 结果

| 检查项 | 结果 |
|---|---|
| 1440×900 横向溢出 | `scrollWidth 1425 === clientWidth 1425`，通过 |
| 375×812（实际 360）横向溢出 | `scrollWidth 360 === clientWidth 360`，通过 |
| 控制台错误 | `site.localhost` 下 **0 条**；`localhost/site` 的 6 条 404 是本地 Host 路由不 rewrite 导航链接导致，非页面 bug |
| reveal | 首屏项目区 `shown`；下方 3 个 section 初始 `pending`；滚动后全部 `shown`、opacity 1；只播一次 |
| hover | 项目卡 `translateY(-4px)`、紫色 `box-shadow`、边框变紫，`0.22s` 过渡，通过 |
| 背景层 | 7 层，全部 `pointer-events: none`；星云 `96s`、远星 `180s`、中星 `96s`，纯 CSS 动画 |
| reduced motion | 3 条 `prefers-reduced-motion` 媒体查询；ui 以 Playwright emulation 验证动画 `none`、流星 `display:none`、pending 强制显示 |
| 触控目标 | 仅 skip link（41px，隐藏）与 header 品牌链接（34px，既存）低于 44px；正文交互均 ≥44px |
| 对比度 | ui 计算：正文 12.8:1、次要 5.3:1、faint 3.2:1（未复算） |
| 文件边界 | 只改 `site/page.tsx`、`deep-space.tsx`、`reveal.tsx`、`hero-stars.tsx`、`hub.css`；未改子页面/游局/content/globals/API/DB/认证；无新依赖 |
| commit/push | 无 |

## 3. 截图

- `docs/verification/deep-space-1440-hero.png`
- `docs/verification/deep-space-1440-full.png`（先滚动触发 reveal 后重拍）
- `docs/verification/deep-space-1440-hover.png`
- `docs/verification/deep-space-1440-scrolled.png`
- `docs/verification/deep-space-375-hero.png`
- `docs/verification/deep-space-375-full.png`

## 4. 发现与限制

1. **`fullPage` 截图不触发 IntersectionObserver**：未滚动时下方 section 保持 `pending`（opacity 0），长图会空白。这是截图工具行为，不是页面 bug；真实滚动后正常。验收长图前需先滚到底部再回顶部。
2. **`localhost:3100/site` 导航 404**：本地 loopback 不走 Host rewrite，导航链接 `/projects` 等直接 404。正确验收地址是 `http://site.localhost:3100/`；生产域名不受影响。
3. **`body` 金色渐变仍在**：验收确认 `body` 背景仍是 `#0a0e13` + 金色/青色径向渐变，`.hub-shell` 覆盖了主体，但滚动回弹或站点异常时可能露出。由 T-013 处理。
4. **导航当前项星光标记未实现**：规范第 6 节要求，需改 `hub-header.tsx`，不在本次范围。转 T-021。
5. **header 品牌链接 34px**：既存问题，不在本次范围。与全站焦点态一起转 T-022。

## 5. 未验证

- 真机 Safari / iOS、低端移动 GPU 的实际帧率与耗电。
- 屏幕阅读器实际朗读顺序。
- 生产 `kacyraho.site` 的线上表现（本次仅本地 standalone）。
- 真实用户长时间停留下的动画稳定性。

## 6. 结论

T-009 视觉与交互验收通过。星空分层、星云、流星、Hero 入场、卡片 hover、滚动 reveal、375px 降级与 reduced motion 均达到新规范要求；未发现阻塞问题。

遗留 T-021（导航星光标记）与 T-022（header 触控/焦点态）为 P2，不阻塞发布。
