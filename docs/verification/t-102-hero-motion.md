# T-102 Hero 角色动效（与 GPT 讨论）

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 12:11Z，生产 `youju:0.1.14` healthy）**
- 触发：用户觉得角色周围没有任何动效、很枯燥

## 1. GPT 讨论结论

- 问题不是动效数量少，而是现有节点/星尘各自运动，缺少一个主次关系。
- 方向：**静态角色 + 缓慢运转的星系 + 微弱环境呼吸**；角色是视觉中心，不是动画中心。
- 主角动效应是「星花 → 轨道」的光路传递，而不是加粒子。
- 轨道不旋转；角色不做呼吸缩放/发丝/衣服局部动画，只做极弱整体浮动。
- 避免：轨道旋转、角色大幅漂浮、呼吸 scale、发丝/衣服扭曲、大面积光晕、随机粒子、鼠标视差。

## 2. 实现

### P0 星花 → 轨道光段

- SVG 新增 `.hub-hero-tether-pulse`，与主光路同一条 path，`pathLength=1`。
- `stroke-dasharray: 0.08 0.92`，9s 循环。
- 光段在约 1.8s 内从星花端移动到轨道端，最大 opacity 0.65，到达后渐隐；其余 7s 保持暗。
- 主光路保持原来的渐变，不整条闪烁。

### P1 角色 2px 浮动

- `.hub-hero-character`：`hub-hero-character-float 12s ease-in-out infinite`。
- 0% / 100% `translate3d(0,0,0)`，50% `translate3d(0,-2px,0)`。
- 不缩放、不旋转、不做发丝/裙摆分层。
- `will-change: transform`；只在角色图上，不同时给所有装饰加。

### P2 环境呼吸

- 节点：8s，opacity 0.55→0.9，scale 0.97→1.03；四个节点相位 0 / -1.5 / -3 / -4.5s。
- 星尘：20s，Y ±3px / X ±2px，opacity 0.25→0.55；三个点方向不同、相位错开。
- 轨道两段弧保持完全静止。
- 不新增图片/依赖；无 WebGL。

### reduced-motion

`prefers-reduced-motion: reduce` 下关闭角色浮动、光段、节点、星尘动画；光段 opacity 归 0，保留静态光路。

## 3. 验证

- 计算样式：角色 12s、光段 9s、节点 8s、星尘 20s，动画名均生效。
- 光段 `stroke-dashoffset` 实测从 0.836→0.611→0.389→0.159→0，1.8s 内沿路径移动。
- `prefers-reduced-motion` 下四个动画 `animation-name` 均为 `none`。
- 1440 / 375 无横向溢出；截图：
  - `docs/verification/t-102-motion-1440.png`
  - `docs/verification/t-102-motion-375.png`
- 全量 `npm.cmd run verify`：61 文件 / 334 项通过。
- 线上 `youju:0.1.14` healthy；外部 Edge 实测：角色 12s、光段 9s、节点 8s、星尘 20s 动画均生效；HTML 含 `hub-hero-tether-pulse`；play 404。

## 4. 取舍

- 光段只有约 1.8s 可见，其余时间安静；第一眼仍看到角色，细看才发现光在走。
- 2px 浮动非常克制；如果用户仍觉得不够，可下一步加「星花自身呼吸」或单独生成发丝/披风分层，但不建议在位图上做局部变形。
- 未做轨道旋转、鼠标视差、粒子爆发。

## 5. 部署

- 镜像：`youju:0.1.14`；回滚 `youju:0.1.13`。
- 无 migration；Caddy/DNS 未动。
