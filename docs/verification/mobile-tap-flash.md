# 移动端触屏闪烁排查

- 日期：2026-11-30
- 状态：**DEPLOYED（生产 `youju:0.1.21` healthy；真机确认待完成）**
- 症状：手机触屏操作时，页面偶尔“闪一下”

## 1. 排查结论

本机 Chromium 移动端上下文（390×844、touch、coarse pointer）不能稳定复现瞬时闪烁，但找到三个高概率来源：

1. **iOS Safari 默认 tap highlight**  
   站点从未设置 `-webkit-tap-highlight-color`。iOS 会对链接/大卡片加一层点击高亮，视觉上像闪一下。Chromium headless 计算值可能是透明，不代表 Safari。

2. **`html` 背景透明**  
   `body` 是 `#0a0b12`，但 `html` 计算背景为透明。iOS 回弹、地址栏收放或重绘时可能露出浏览器白底。

3. **移动端仍启用全屏混合模式颗粒层**  
   `.hub-atmosphere-grain` 是 fixed 全屏层，`mix-blend-mode: soft-light`；iOS WebKit 在触摸/滚动时对全屏 blend 层合成容易出现闪烁。颗粒本身 opacity 仅 0.03，移动端移除视觉损失很小。

服务端、TOTP、路由和图片均无关；不是 M2 媒体链路问题。

## 2. 修复

`src/app/site/hub.css`：

- `.hub-shell` 加 `-webkit-tap-highlight-color: transparent`。
- `html:has(.hub-shell)` 设 `background-color: #0a0b12`，并同样关闭 tap highlight。
- `@media (pointer: coarse)` 下 `.hub-atmosphere-grain { display: none; }`。

`src/app/site/layout.tsx`：

- 新增 `viewport`：`themeColor: "#0a0b12"`、`colorScheme: "dark"`，避免浏览器 UI/表单露出白色。

## 3. 验证

移动端 Chromium 上下文（390×844、isMobile、hasTouch、coarse）：

- `html` 与 `body` 背景均为 `rgb(10, 11, 18)`；
- `.hub-atmosphere-grain` 的 `display: none`；
- `<meta name="theme-color" content="#0a0b12">` 存在；
- viewport meta 为 `width=device-width, initial-scale=1`；
- 控制台无 error。
- 截图：`mobile-flash-after.png`（修复后）；`mobile-flash-baseline.png`（修复前）。

全量 `verify`：64 文件 / 349 项通过。

生产：`youju:0.1.21` healthy；`/music` 200、`/studio/media` 307；HTML 含 `theme-color`。`0.1.20` 保留为回滚镜像。

## 4. 限制

- 没有真实 iPhone/Safari 真机，无法 100% 证明闪烁消失；当前是按 iOS WebKit 常见合成问题做低风险修复。
- 如果仍闪烁，下一步依次测试：关闭 aurora 的 `filter: blur(28px)`、关闭 nebula 动画、把 `.hub-atmosphere` 从 fixed 改 absolute；不要同时改多项。
- 不改布局、颜色、媒体功能或鉴权。
