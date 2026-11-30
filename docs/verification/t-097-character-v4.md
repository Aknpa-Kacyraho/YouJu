# T-097 角色 v4：黑长直版

- 日期：2026-11-29
- 状态：**DEPLOYED（2026-11-29 11:23Z，生产 `youju:0.1.9` healthy）**
- 角色：M · 星庭守望者，改为黑长直；保留星庭高定、过膝白袜、短靴、星花元素
- 生图：ChatGPT 图片生成，共两次机会（用户限制）

## 1. 两次生成

### 第一次

- 目标：黑长直、深靛蓝/白高定、白过膝袜、短靴、手持星花、纯灰背景、全身。
- 结果：服装、发色、姿态方向正确，但**头部被裁切**，无法用于 Hero；未采用。
- 问题归因：提示词只写“vertical 2:3 full-body”，没有强制“头顶留白、完整头部、广角全身”。

### 第二次

- 修正提示词：
  - `Critical framing: full-length wide shot`
  - `ENTIRE character from the very top of the head to the soles of both boots inside the image`
  - `at least 8% empty margin above the hair`
  - `character about 78% of frame height`
  - `Do NOT crop the head, face, hair, hands, or feet`
- 结果：完整头部、全身、双脚入镜、纯灰背景；采用。
- 通过 ChatGPT「移除背景」得到透明 PNG，清除了原图的腿部投影，避免了色键抠图残留的灰色阴影。

## 2. 资产

- 原图：1024×1536 透明 PNG（ChatGPT 背景移除版，未入库）
- 站点资产：`public/hub/art/m-archivist-v4.webp`
  - 832×1248，透明 WebP，约 163KB
- 旧资产：`public/hub/art/m-archivist.webp`（v3）保留，便于回滚

## 3. Hero 调整

- `src/components/hub/hero-stage.tsx`
  - `src` 改为 `/hub/art/m-archivist-v4.webp`
  - `width/height` 改为 832×1248
  - 星花光路起点从 `(28.9, 21)` 改为 `(29.7, 13)`，对应新图法杖星花位置
  - 光路曲线控制点同步调整
- `src/app/site/hub.css`
  - 角色底部 mask 从 93% 改为 96%，避免裁到新图靴子
  - halo 头/肩/下半身中心按新构图微调

## 4. 本地验收

- 1440：角色 360×540，完整加载；H1/CTA 清晰；无横向溢出。
- 375：角色 270×405，完整加载；轨道/光路/节点保留；无横向溢出。
- 截图：
  - `docs/verification/t-097-hero-v4-1440.png`
  - `docs/verification/t-097-hero-section-v4-1440.png`
  - `docs/verification/t-097-hero-v4-375.png`
  - `docs/verification/t-097-hero-section-v4-375.png`

## 4.1 线上验证（youju:0.1.9）

- 生产 app healthy；Caddy 未重建，play 仍 404。
- `/hub/art/m-archivist-v4.webp`：200，`image/webp`，166,596 B。
- 根域 HTML 包含 `m-archivist-v4.webp` 与新光路起点 `M29.7 13`。
- 线上外部浏览器访问偶发 `ERR_CONNECTION_CLOSED`；VPS 本机 curl 与容器健康检查正常，未回滚。
- 本次只替换静态资产与 Hero 参数，无数据库迁移；回滚镜像 `youju:0.1.8`（或把组件 src 改回 v3）。

## 5. 风险/说明

- 第二张是最后一次生图机会；已保存原图与透明版，后续只做本地调整。
- 角色为原创设计，不使用版权角色；服装保持 opaque、无擦边。
- 黑长直在深色背景上依赖轮廓光和背景星云分离；当前 Hero 可辨。
