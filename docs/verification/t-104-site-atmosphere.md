# T-104 整站氛围与微动效

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 12:45Z，生产 `youju:0.1.16` healthy）**
- 触发：用户认为「不仅角色周围，整个网页都太朴素、没什么特效」

## 1. 方向

不把整站做成粒子爆炸，而是给所有页面补一层**可见但不抢内容**的氛围：

- 固定星云 / 极光 / 星场 / 浮尘 / 流星
- 桌面端柔和光标光晕
- 页面 intro 星环、section 渐变线、kicker 星花呼吸
- 卡片/行的 hover 光扫、封面缩放、行位移
- About 内容改为半透明面板

Home 原来单独的 `DeepSpace` 被统一的 `SiteAtmosphere` 取代，避免两套背景叠加。

## 2. 实现

### 2.1 整站氛围

`src/components/hub/site-atmosphere.tsx` + `src/app/site/layout.tsx`

- 固定层 `.hub-atmosphere`：不占文档流，所有页面共用。
- `.hub-atmosphere-nebula`：四组紫/蓝径向渐变，140s 缓慢漂移。
- `.hub-atmosphere-aurora`：两层斜向极光带，28px blur，90s 漂移；blur 是静态滤镜，只动画 transform。
- `.hub-atmosphere-field--far / --mid`：两套重复星点，220s / 150s 漂移。
- `.hub-atmosphere-near`：8 颗近星，7s 错相位闪烁。
- `.hub-atmosphere-motes`：10 个浮尘，32–42s 上升漂移，低透明度。
- `.hub-atmosphere-meteors`：3 条流星，16–25s 循环。
- `.hub-atmosphere-grain`：SVG feTurbulence 细颗粒，soft-light，opacity 0.04。
- 移动端隐藏部分近星/流星，颗粒降到 0.03。

### 2.2 光标光晕

`src/components/hub/cursor-glow.tsx`

- 仅 `(pointer: fine)` 且非 reduced-motion 启用。
- 640×640 径向渐变，`requestAnimationFrame` + `translate3d` 跟随指针。
- 首次移动后 opacity 1；粗指针/减少动态时 `display:none`。

### 2.3 页面细节

- `.hub-page-intro::after`：右侧 240px 星环，低透明度 + 内阴影；<900px 隐藏。
- `.hub-page-intro`：左上淡紫径向光。
- `.hub-section`：顶部渐变线，22s 缓慢扫过；kicker 星花 7s 呼吸。
- H1 / section title：极弱紫色 text-shadow。
- `.hub-project-card`：hover 光扫 + 封面 scale 1.025。
- `.hub-game-card` / `.hub-music-row` / `.hub-journal-row`：hover 渐变背景 + 2px 位移；音乐封面 scale 1.04。
- `.hub-about-grid`：半透明面板 + 1px 边框 + 18px 圆角 + 阴影。

所有动画只使用 transform/opacity（极光 blur 为静态），不改变布局。

## 3. 验证

- 6 个页面（/、/projects、/about、/games、/music、/journal）：200，无横向溢出，控制台无 error。
- 计算样式：nebula/aurora 动画生效；section `::before` 动画生效；10 个 motes。
- 光标光晕：pointermove 后 transform `translate3d(x-320, y-320, 0)`，opacity 1。
- `prefers-reduced-motion: reduce`：光晕 `display:none`，nebula/aurora/field/near/motes/meteors/section line 全部 `animation:none`。
- 1440 截图：
  - `docs/verification/t-104-v2-home.png`
  - `t-104-v2-about.png`
  - `t-104-v2-projects.png`
  - `t-104-v2-games.png`
  - `t-104-v2-music.png`
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 性能（生产 standalone）：
  - 1440：首页 LCP 376ms、About 164ms、CLS 0；
  - 375：首页 LCP 224ms、About 140ms、CLS 0；
  - 无横向溢出。
- 线上 `youju:0.1.16` healthy；HTML 含 `hub-atmosphere`、`hub-cursor-glow`、`hub-atmosphere-motes`；play 404。

## 4. 取舍

- 氛围层固定，不随页面滚动消失；不同页面共享同一片天空。
- 动效整体仍偏慢，避免变成游戏登录界面；如果用户还觉得不够，下一步可加滚动视差或更密的星尘，而不是提高闪烁频率。
- 首页原来的 `DeepSpace` 组件/CSS 保留未删，便于回滚；当前未被引用。

## 5. 部署

- 镜像：`youju:0.1.16`；回滚 `youju:0.1.15`。
- 无 migration；Caddy/DNS 未动。
