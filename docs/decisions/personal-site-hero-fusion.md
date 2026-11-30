# 个人站 Hero 融合讨论（T-094 提案）

- 日期：2026-11-29
- 状态：**方案 B 已部署（T-094，`youju:0.1.5`）**；保留 v3 角色，未重新生成
- 参与：GPT（美术指导 + 前端可实现性）、我（项目约束与落地判断）
- 输入：1440 Hero 实际截图、v3 角色原图、当前实现说明（左文案 / 右透明角色 / 星海背景 / CSS 星花轨道 / caption）
- 用户反馈：角色「放在那里很突兀」，像贴纸，和场景、文字没有发生关系；不是否定角色设计本身

## 1. 核心诊断

当前 Hero 不是「角色和背景不协调」，而是**四套视觉系统各自成立、没有因果关系**：

1. 左侧：个人站品牌文案
2. 右侧：一张二游角色立绘
3. 背后：一张深空星海背景
4. 角色周围：一套独立旋转的 CSS 装饰轨道

最致命的两点：

- **角色没有参与场景**：姿态、视线、手中的星花没有影响任何环境元素。
- **角色没有环境光与空间层次**：均匀的赛璐璐打光 + 干净完整的边缘，读起来就是「贴在背景上的图」。

次要问题：

- 构图：文字与角色之间有大片空白，视线路径是「标题 → 空白 → 角色 → 轨道」，缺少过渡。
- 景深：星点、星云、轨道、角色基本在同一视觉平面，轨道没有前后层次。
- 尺度：角色高度不算小，但她与周围空间没有建立关系；轨道像独立装饰圆环。
- 叙事：角色叫「星庭守望者」，但画面里她只是站在星空前，没有「守望/维护」的行为。

## 2. 三种融合方案

### A. 环境光与空间融合（低成本）

不改角色、布局、背景和轨道，只改光照关系：

- 人物背后加低亮度冷紫色环境光场（radial-gradient，不是轮廓外发光）。
- 人物下半身与背景之间加稀疏星尘。
- 人物边缘加局部冷色反射（头发背光侧、肩部、袖口、白裙阴影边缘）。
- 角色底部用很轻的 drop-shadow 辅助落地，不做全身 blur / screen 混合。

代价：几乎不增加图片体积，改动小、可回滚；但姿态与场景仍无叙事联系，只能减轻贴纸感。

### B. 轨道成为「星庭运行结构」（中等成本，推荐）

把装饰轨道改造成角色与网站内容的连接系统：

- 角色手边的星花 = 中央星体。
- 四个轨道节点 = Projects / Games / Music / Journal。
- 增加一条从星花延伸到轨道的细光路，让角色动作看起来在「维持星庭」。
- 轨道改为 SVG 结构，取消 36s 整圈旋转；节点改为独立、低幅度呼吸/响应（0.5–0.8s）。
- 节点可与导航当前态/悬停建立弱映射，但不做复杂联动。

代价：需要重排 SVG 坐标、处理移动端节点布局；不换角色素材、不引入大依赖。最大价值是**给角色增加职责，而不是增加特效**。

### C. 重构为场景化插画（高成本，长期）

从「完整立绘 + 圆环 + 星海」改成「人物 + 星庭结构 + 光源 + 交互对象」：

- 人物保持独立透明图，背景/光路/星花/前景星尘分层。
- 人物姿态、透视、光源与场景统一，手托星花、视线看向它。
- 需要重新设计/生成角色，开发时间明显增加。

长期价值最大，但当前会牺牲响应式调整空间，且重新生成有脸型/比例漂移风险。

## 3. 角色进化方向

保留现有识别特征：银白短发、深靛蓝服装、白色不对称裙片、金色星花金属扣。

优先改变「行为」，不是换衣服：

- **姿态**：身体转 15–25°，不要完全正面；一只手托/持星花，另一只手自然垂落；重心落在一条腿上；平静专注，不做战斗姿势。
- **剪影**：一侧肩部延伸短披肩，另一侧简洁；裙摆一侧垂直、一侧形成呼应轨道的弧线；避免堆飘带。
- **服装**：上衣银白/深靛蓝几何分割；金属件只保留少量星花扣；裙摆星尘沿褶皱和边缘聚集，不要均匀撒星。
- **光色**：银白主光（前上方）+ 低强度蓝紫环境光 + 星花点光；金色只作金属部件，不做主光源。

可用于图像生成的英文方向（原创角色，非版权角色）：

```text
Original anime-style fantasy game character illustration, full-body standing character,
an elegant young adult female celestial garden guardian, approximately 20 years old,
calm and composed, neither childish nor mature-looking.

Short silver-white hair, cool violet-blue eyes, delicate but confident expression.

Preserve the signature costume identity: a refined dark indigo asymmetrical mid-length skirt,
white layered fabric panels, a structured dark navy upper garment with subtle silver detailing,
small gold star-flower metal ornaments, elegant short boots and white over-knee stockings.

Three-quarter body orientation, relaxed and balanced standing pose.
One hand gently supports a small floating celestial flower, while the other rests naturally at her side.
Her gaze is directed toward the flower, as if quietly maintaining a celestial garden.

The skirt silhouette subtly echoes the curves of celestial orbital paths.
Delicate star-dust patterns gather naturally along selected fabric folds, not evenly distributed.

Cool silver-white key lighting, subtle indigo and violet environmental reflections,
restrained luminous accents from the floating flower.

Original character design, sophisticated Japanese anime game standing illustration,
precise clean linework, detailed fabric construction, elegant silhouette, restrained ornamentation,
high-quality character concept art.

Full body, complete feet visible, isolated transparent background, no text, no logo,
no additional characters, no oversized weapon, no exaggerated anatomy.
```

建议先只生成角色主体，不生成带背景的整张 Hero，方便前端分层与替换。

## 4. 特效取舍

### 一级：叙事特效（保留）

| 特效 | 叙事作用 | 参数 |
| --- | --- | --- |
| 星花微光 | 星庭核心 | 4–7s 缓慢呼吸 |
| 星花 → 轨道连接光路 | 守望者的职责 | 静态为主 |
| 轨道节点响应 | 对应网站内容 | 0.5–0.8s |
| 局部星尘聚集 | 星体活动 | 8–14s 缓慢变化 |

### 二级：空间特效（适量）

- 远景星点：极低亮度，缓慢变化。
- 星云光带：静态或 30–45s 极慢漂移。
- 前后景星尘：少量、不均匀，文字区留安静空间。
- 局部环境光：低强度，不覆盖人物轮廓。

### 三级：纯装饰（建议删/减）

- 整圈 36s 持续旋转。
- 大量随机闪烁星点。
- 人物全身紫色外发光。
- 无意义粒子爆发。
- 多条光线同时运动、高频亮度变化。

原则：**特效必须解释「星庭正在发生什么」，否则就只是装饰。**

## 5. 推荐与落地拆分

推荐 **A + B**，暂不做 C。

现有 v3 角色已经左手持星花枝，是现成的连接点，不改角色即可完成 B 的大部分：

| 优先级 | 改动 | 图片预算影响 |
| --- | --- | --- |
| P0 | 从法杖顶端星花拉一条细弧光到轨道，让角色「托着」星庭 | 0 |
| P0 | 轨道改 SVG 固定结构，取消整圈旋转；四节点独立微动 | 0 |
| P1 | 角色后方冷紫环境光场 + 底部稀疏星尘 | 0 |
| P1 | 前景 2–3 个缓慢漂移星尘，建立前后景 | 0 |
| P2 | 裙摆/肩部边缘局部环境色融合 | 0 |
| P3 | 按上方提示词生成 v4 侧身托花版，替换角色 | 可能增加 |

如果只能改一处：**改造角色手边的星花，让它成为人物与星庭轨道之间的连接点。**

## 6. 实施结果（T-094）

用户选择 **B：保留 v3，只改关系与特效**，并要求作为独立 Hero V2 迭代，不扩大全站。

已落地：

- 外轨拆成两段长弧，缺口落在角色左右两侧；内环保留完整椭圆。
- 四个星花节点落在弧端，`data-nav` 映射 Projects / Games / Music / Journal。
- 从法杖星花到 Projects 节点加渐变光路，起点加光点。
- 角色后方加冷紫环境光，底部加星尘光晕，前景加三个低亮度星尘点。
- 取消 36s 整圈旋转，节点改为独立 7s 呼吸；reduced-motion 全部关闭。
- 桌面/平板/手机角色宽度分别为 360 / 300 / 270；四节点在 375px 全部保留。

验证：`npm.cmd run verify` 61 文件 / 332 项通过；LCP 212 / 208 / 204ms，CLS 0，无横向溢出。2026-11-29 已构建 `youju:0.1.5` 并部署，生产 app healthy；备份 `youju-20261129T101505863Z-f2a9fd0c.db.gz.age`；Caddy/DNS 未动，play 仍 404。详见 `docs/verification/t-094-hero-v2.md`。

## 7. 后续

- 观察线上真实浏览器效果；如果仍有贴纸感，优先按第 3 节生成 v4 侧身托花版，不再叠加更多 CSS 特效。
- 节点与导航目前保持 `data-nav` 语义映射，不做 hover/当前态联动；如需联动，再单独评估客户端状态与性能。
- 每次只改一个变量：先角色资产，或先环境光，不混在一起。
