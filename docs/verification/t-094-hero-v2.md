# T-094 Hero V2：星庭轨道与角色关系

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 10:15Z）** — 生产 app 已切到 `youju:0.1.5` healthy；备份完成；Caddy/DNS 未动；play 仍 404
- 镜像：`youju:0.1.5`；回滚镜像 `youju:0.1.4`、`youju:0.1.3`、`youju:0.1.2`
- 备份：`/app/backups/daily/youju-20261129T101505863Z-f2a9fd0c.db.gz.age`（11,297 B，manual）
- 范围：只改个人站 Hero 的角色舞台，不扩大全站视觉重构
- 角色：保留 v3（银白短发 / 深靛蓝 / 白裙片 / 过膝袜 / 手持星花枝），未重新生成

## 1. 改动目标

T-092 的 Hero 里，角色、星海背景、CSS 圆形轨道和左侧文案各自成立，但没有因果关系，角色看起来像贴在背景上的立绘。

T-094 只做三件事：

1. 把「装饰圆环」改成「星庭轨道结构」。
2. 让角色手边的星花与轨道产生一条明确的光路。
3. 补低强度环境光与前后景星尘，让角色进入场景，而不是给全身加发光。

## 2. 实现

### 2.1 `src/components/hub/hero-stage.tsx`

- 轨道改为内联 SVG：
  - 外轨拆成两段长弧，缺口落在角色左右两侧，不再用完整圆环框住人物。
  - 内环保留完整椭圆，作为更暗的深度层。
- 四个星花节点保留，位置落在两段弧的端点：
  - Projects（左上）、Games（右上）、Music（右下）、Journal（左下）。
  - 每个节点带 `data-nav`，与主导航的四个内容入口建立显式映射；当前只做语义/视觉映射，不做交互联动。
- 新增星花连接光路：
  - 起点是角色法杖顶端的星花，终点是 Projects 节点。
  - 使用 `linearGradient` 从星花处的亮银白渐隐到轨道处的淡紫。
  - 起点加一个小光点，强调「星花正在向外发送星轨」。
- 新增 `.hub-hero-halo` 环境光层，位于角色后方。
- 新增 `.hub-hero-dust` 三个前景星尘点，只放在角色下半身，不进入文字区。

### 2.2 `src/app/site/hub.css`

- 删除旧轨道：`36s` 整圈旋转、节点绝对定位、`hub-hero-orbit-turn` / `hub-flower-breathe`。
- 新轨道：
  - `.hub-hero-orbit` 宽 `127.8%`、高 `90%`，向角色两侧扩展，保持原轨道外径。
  - 弧线 `stroke` 1px，透明度 16%；内环 9%。
  - 光路主线 1.2px，使用渐变；外层 8px 低透明度 glow。
- 节点：
  - 星花 9–14px，独立 7s 呼吸（不同负延迟），不再整体旋转。
  - 节点外圈 `::before` 径向光晕 + `drop-shadow`，在深色背景上可辨认。
- 环境光：
  - 角色后方三组低透明度径向渐变（头部冷光、肩部紫光、下半身蓝光）。
  - 角色 `drop-shadow` 保留，额外加极弱冷色 `drop-shadow`。
  - 底部 `::after` 星尘光晕，让脚部进入场景。
- 响应式：
  - 桌面 stage 360px、900px 以下 300px、640px 以下 270px。
  - 角色图始终 `width: 100%`，光路起点按图片内法杖坐标（23%, 20.5%）自动对齐。
  - 四个节点在 375px 仍全部保留，不再隐藏 `journal`。
- `prefers-reduced-motion`：关闭节点呼吸与星尘漂移，保留静态轨道和光路。

### 2.3 基线

改动前已保存到 `.tmp/hero-v2-baseline/`：

- `hub.css`
- `hero-stage.tsx`
- `hero.tsx`
- `star-flower.tsx`
- `m-archivist.webp`
- `hero-1440.png`

回滚时把对应文件复制回原位即可；生产回滚仍走 `YOUJU_IMAGE=youju:0.1.4`。

## 3. 验收

### 3.1 构建与测试

- `npm.cmd run verify`：**61 文件 / 332 项通过**，退出码 0。
- ESLint、TypeScript、build 全部通过。

### 3.2 视觉与布局

| 视口 | H1 | CTA | 角色尺寸 | 节点 | 横向溢出 | LCP | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1440×900 | `Kacyra / Garden M` | 查看项目 | 360×526 | 4 | 无 | 212ms | 0 |
| 768×1024 | `Kacyra / Garden M` | 查看项目 | 300×438 | 4 | 无 | 208ms | 0 |
| 375×812 | `Kacyra / Garden M` | 查看项目 | 270×395 | 4 | 无 | 204ms | 0 |

- 无浏览器控制台错误。
- `prefers-reduced-motion: reduce` 下节点/星尘 `animation-name: none`。
- 光路起点与角色图内法杖星花对齐：
  - 1440：起点约 `(923, 264)`，角色图星花约 `(923, 263)`。
  - 375：起点约 `(107, 602)`，角色图星花约 `(107, 602)`。

### 3.3 截图

- `docs/verification/t-094-home-1440.png`
- `docs/verification/t-094-home-768.png`
- `docs/verification/t-094-home-375.png`
- `docs/verification/t-094-home-full-375.png`
- `docs/verification/t-094-hero-1440.png`
- `docs/verification/t-094-hero-768.png`
- `docs/verification/t-094-hero-375.png`

## 4. 对照验收标准

- [x] M 不再像独立贴上去的立绘：轨道缺口、环境光、底部星尘、星花光路共同建立空间关系。
- [x] 星花、轨道和人物形成明确视觉关系：法杖星花 → 弧光 → Projects 节点。
- [ ] 左侧文字与右侧人物属于同一个视觉场景：共享星海/星花语言，光路向左延伸；但仍未与文字直接相连，需用户目视判断。
- [x] 整体保持安静、清冷、有叙事感：没有整圈旋转、粒子爆发、全身外发光，仍以静态结构为主。

## 5. 部署

- 构建：WSL `Ubuntu-26.04`，`docker buildx build --platform linux/amd64 --target runner -t youju:0.1.5 --load .`；导出 `.tmp/youju-0.1.5.tar`（99MB）。
- 备份：`docker compose --profile tools run --rm backup` → `youju-20261129T101505863Z-f2a9fd0c.db.gz.age`（11,297 B）。
- 传输/加载：`scp` 到 `/tmp`，`docker load`。
- 切换：`.env` 改 `YOUJU_IMAGE=youju:0.1.5`，`docker compose up -d app`；未跑 migration，tools 镜像仍 `youju-tools:0.1.2`。
- 线上验证：
  - `youju-app-1` 0.1.5 healthy；Caddy 未重建。
  - root 200、H1 `Garden M`；HTML 含 `hub-hero-tether`，4 个 `hub-hero-node`；角色图 200 / 96,874 B；背景 200 / 30,054 B。
  - `/projects`、`/projects/youju`、robots、sitemap 200；未知路径 404；root `/api/health` 404；play 404。
  - 外部 Edge：200；computed style 确认 orbit 460×505、tether 渐变、节点动画、stage 360。
- 回滚：`.env` 改回 `YOUJU_IMAGE=youju:0.1.4`，`docker compose up -d app`。

## 6. 未做/待确认

- 未重新生成 v4 角色；按用户要求先验证「关系」而不是换角色。
- 节点与导航目前只有 `data-nav` 语义映射，没有 hover/当前态联动；如需联动，再单独评估客户端状态与性能。
- 未提交、未推送。
