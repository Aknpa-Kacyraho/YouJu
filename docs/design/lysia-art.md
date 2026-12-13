# 莉西亚角色设定与美术规范 v0.1

> 日期：2026-12-11
> 状态：**初稿，待用户确认外观细节；未开始批量生成**
> 关联：`docs/decisions/idle-game-2026-12-11.md`、`docs/design/idle-economy.md`
> 工具：NovelAI（角色最终出图）、ComfyUI（`D:\Ai Talk\WanGP2\ComfyUI`，仅魔兽/背景/道具）、AivisSpeech（`D:\Ai Talk\TTSsoft\AivisSpeech`）
> 2026-12-12 更新：角色立绘改用 NovelAI；本文件保留角色设定、提示词与验收标准，ComfyUI/Animagine 参数仅作历史参考。

## 1. 角色定位

莉西亚是《星渡公会》的第一看板娘、主视觉和经营搭档。她首先是公会接待员，其次才是冒险者；需要能自然出现在接待柜台、对话、离线结算和经营反馈中。

**一句话**：破旧公会里唯一留下来的森林精灵职员，元气、认真、偶尔冒失，是玩家接手公会后的第一个伙伴。

## 2. 外观设定

| 项目 | 设定 |
|---|---|
| 名字 | 莉西亚（Lysia） |
| 种族 | 森林精灵 |
| 年龄外观 | 18-20 岁，明确成年 |
| 身高 | 约 160cm，纤细 |
| 发型 | 浅金色长发，侧编发/半扎，尖耳外露 |
| 瞳色 | 翠绿色 |
| 肤色 | 白皙 |
| 服装 | 白绿配色公会制服：白色长袖衬衫、绿色束腰马甲、深色短裙/长裤、棕色皮质腰包、深色短靴 |
| 配饰 | 公会徽章（星形/翅膀图形，无文字）、小叶形耳饰、腰间委托单夹 |
| 主配色 | 白 `#F5F1E8`、绿 `#4E7C59`、棕 `#6B4F3A`、金 `#C9A227` |
| 气质 | 亲切、干净、有精神；不是战斗系重甲角色 |

**视觉目标**：

- 第一眼能看出「异世界 + 公会职员 + 美少女」，不需要阅读文字。
- 精灵耳朵提供最直接的异世界辨识度；白绿配色和木质公会大厅协调。
- 服装结构简单清晰，便于生成、抠图、做表情差分和移动端显示。
- 与后续角色（诺艾尔、菲娜）保持同一画风，但配色/轮廓可区分。

**明确避免**：

- 复杂披风、大量皮带/金属扣、全身重甲、巨大武器。
- 徽章上生成文字（容易乱码，用图形代替）。
- 过度暴露或未成年化表现；角色魅力和收藏价值来自设计、性格和剧情。
- 第一版不做多套服装、不做 Live2D、不做 3D。

## 3. 表情与姿势

首发 4 种表情：

| 表情 | 使用场景 | 要点 |
|---|---|---|
| normal | 默认、对话 | 温和微笑，眼神看向玩家 |
| happy | 收益结算、购买成功、好感提升 | 开心笑，眼睛微弯，脸颊微红 |
| troubled | 金币不足、操作失败 | 微微皱眉，嘴角下弯，手部动作可托腮 |
| surprised | 解锁新物品/剧情、离线回归 | 睁大眼睛，嘴巴微张，耳朵竖起 |

**姿势**：

- 全身立绘：站姿，一手抱委托板/文件夹，一手自然下垂或叉腰；正面或轻微侧身。
- 半身立绘：对话用，双手可见或一手托腮；不要持武器。
- 表情差分优先用同姿势局部重绘（inpainting），保持服装、光影、构图一致。

## 4. 本地 ComfyUI 生产管线（魔兽/背景/道具）

> 角色最终出图改用 NovelAI（Character Reference）；以下本地流程主要用于魔兽、背景、道具，角色提示词仍可复用到 NovelAI。

### 4.1 可用模型（2026-12-12）

| 模型 | 路径 | 用途 |
|---|---|---|
| Illustrious XL v2.0 | `models/checkpoints/Illustrious-XL-v2.0.safetensors` | 本地：魔兽、背景、道具 |
| LoRA | `models/loras/` 当前为空 | 角色一致性改用 NovelAI Character Reference |

### 4.2 工作流

```text
文生图（1024×1024 或 832×1216）
  → 每轮 8-12 张候选，生成 3 轮左右
  → 人工选 1 张母版
  → 固定角色设定表 + 参考图
  → 局部重绘生成 4 种表情
  → 透明背景/抠图（background_removal 模型）
  → 放大/压缩为 WebP
  → 人工审核
```

不要一口气生成几百张再筛选；每个角色先锁定母版，再做差分。

### 4.3 Prompt 模板（NovelAI / Illustrious 通用，Danbooru 标签）

**正向（全身母版）**：

```text
1girl, solo, lysia (starfall guild), elf, pointy ears, long blonde hair, side braid, green eyes, fair skin, white long-sleeve shirt, green corset vest, brown leather belt, leather pouch, dark skirt, dark boots, guild emblem brooch, small leaf earrings, standing, full body, looking at viewer, gentle smile, fantasy guild reception hall background, wooden counter, warm lighting, masterpiece, best quality, very aesthetic, absurdres
```

**正向（半身对话）**：

```text
1girl, solo, elf, pointy ears, long blonde hair, side braid, green eyes, white shirt, green vest, guild emblem brooch, upper body, looking at viewer, gentle smile, wooden guild hall background, depth of field, masterpiece, best quality, very aesthetic, absurdres
```

**表情差分**：保留母版 prompt 的服装/姿势/背景，只替换表情标签：

- happy：`happy, open mouth, smiling, blush`
- troubled：`worried, frown, pout, eyebrows down`
- surprised：`surprised, wide eyes, open mouth`

**负向**：

```text
lowres, bad anatomy, bad hands, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, text, logo, blurry, child, loli, nsfw, multiple girls, weapon, armor, cape
```

**参数建议**：

- 分辨率：832×1216 或 1024×1024；全身用竖图。
- Steps：NovelAI 按站内模型设置；本地 Illustrious 建议 28-32，CFG 5.5-6.5。
- Seed：母版确定后固定 seed 做差分；换姿势时不要死守 seed。
- 采样器：Euler a / DPM++ 2M Karras（以实际工作流为准）。

### 4.3.1 防“缺头少腿”的构图规范

全身立绘必须同时使用（在原有质量词基础上追加）：

- 正向：`full body, standing, feet, shoes, standing on wooden floor, from head to toe, full body visible, in frame, uncropped, wide shot, centered composition`
- 负向：`cropped, cut off, out of frame, missing feet, missing head, feet out of frame, head out of frame, cropped legs, close-up, portrait, upper body, cowboy shot, bad feet`
- 分辨率：832×1216（2:3）；不要用 1024×1024 生成全身。
- 减少面部细节/饰品堆叠；模型会因细节过多把镜头拉近。
- 描述脚下站立的地面（`standing on wooden floor`），有助于脚部入镜。

半身立绘用 `upper body`，头像用 `portrait / close-up`；它们不是“缺腿/缺头”，要与全身立绘分开命名和验收。生成脚本 `scripts/gen-art.mjs` 的 `--mode full|half|portrait` 已内置上述标签。

### 4.4 角色一致性
1. 角色设定表是唯一事实：发型、瞳色、服装、配色、饰品不得随意变化。
2. 母版确定后保存参考图；后续生成带参考图/IP-Adapter（如工作流可用）。
3. 固定 seed 只用于复现，不解决换姿势/换服装的身份漂移。
4. 出现明显漂移时，优先人工筛选；仍不稳定再训练角色 LoRA（首发不强制）。
5. 每个角色单独文件夹，素材按 ID 命名，不把角色名硬编码进组件。

### 4.5 审核清单

- 面部/发型/瞳色与母版一致。
- 服装结构正确，左右对称，饰品数量可控。
- 手部、手臂、身体比例正常。
- 没有生成文字、乱码徽章、多余手指。
- 角色年龄观感明确成年，服装尺度合规。
- 与背景光影融合，抠图边缘干净。
- 与其它角色有足够区分度。

## 5. 资源规格

| 素材 | 尺寸 | 格式 | 命名示例 |
|---|---|---|---|
| 全身立绘 | 长边 1024px | WebP（透明背景） | `public/idle/characters/lysia/full_normal.webp` |
| 半身立绘 | 长边 1024px | WebP（透明背景） | `public/idle/characters/lysia/half_normal.webp` |
| 表情差分 | 同半身/全身 | WebP | `half_happy.webp` / `half_troubled.webp` |
| 头像 | 256-384px | WebP | `avatar.webp` |
| 公会大厅背景 | 1280×720 | WebP | `public/idle/backgrounds/guild-hall.webp` |
| 物品图标 | 128-256px | WebP/SVG | `public/idle/items/quest-board.webp` |

- 单张立绘压缩后目标 <300KB；首发资源总量 <30MB。
- 首屏只加载当前页面需要的资源；表情差分按需加载。
- 所有资源路径由配置映射解析，不在组件里硬编码。

## 6. AivisSpeech 语音规范

首发 8 类台词 × 1-2 条，约 10-15 条；后续扩到 20-30 条。

| 事件 ID | 日语台词示例 | 中文字幕 |
|---|---|---|
| greeting_01 | おかえりなさい、団長さん！ | 欢迎回来，团长！ |
| quest_01 | 依頼、完了しました！ | 委托完成了！ |
| purchase_01 | いい買い物ですね！ | 买得好！ |
| upgrade_01 | 強くなりましたね！ | 变强了呢！ |
| insufficient_01 | ちょっと足りないみたいです… | 好像还差一点…… |
| affection_01 | 団長さんと一緒だと、楽しいです！ | 和团长在一起，很开心！ |
| unlock_01 | 新しい話、聞いてくれますか？ | 要听新故事吗？ |
| offline_01 | 留守の間も、ちゃんと働きましたよ！ | 你不在的时候，我也有好好工作哦！ |

- 文件：`public/idle/audio/ja-JP/lysia/<event>.ogg`。
- 中文文本始终作为字幕显示。
- 首次播放必须在用户交互之后；默认音量适中，可一键关闭。
- 不做全语音剧情；普通结算不播长语音。
- 说话人模型以 AivisSpeech 实际安装为准；生成前确认已安装并试听，避免音色与角色设定不符。

## 7. 常见翻车点

| 问题 | 应对 |
|---|---|
| 手部结构崩 | 避免复杂手势/持武器；用简单姿势；局部重绘手部 |
| 服装左右不对称 | 简化服装结构；negative 加 `asymmetrical`；人工筛选 |
| 发色/瞳色漂移 | 固定设定表 + 参考图 + 固定 seed；必要时 LoRA |
| 饰品过多 | prompt 限制饰品数量；negative 加 `excessive accessories` |
| 徽章文字乱码 | 徽章用图形；negative 加 `text, logo` |
| 背景与角色光影不融合 | 立绘透明背景，背景单独生成；统一光源方向 |
| 角色年龄观感不稳定 | 明确成年设定；negative 加 `child, loli`；人工审核 |
| 生成速度慢/显存不足 | 本地先用 832×1216；复杂角色改用 NovelAI |

## 7.5 诺艾尔与菲娜

### 诺艾尔 · 秘银人偶（SR）

| 项目 | 设定 |
|---|---|
| 种族 | 魔法人偶 |
| 发型 | 银白色长发，齐刘海 |
| 瞳色 | 冰蓝色 |
| 服装 | 深蓝白魔法制服，金色纽扣，水晶胸针，白色手套 |
| 气质 | 冷静、理性、语言简洁；炼金研究员/遗物管理员 |
| 主色 | 深蓝 `#26365e`、白 `#f2f0ea`、金 `#d4af5a`、冰蓝 `#7fb8e8` |

Prompt 核心：`doll girl, ball jointed doll, silver hair, blue eyes, dark blue and white magical uniform, gold buttons, crystal brooch, white gloves, calm expression`。

### 菲娜 · 赤龙之裔（SSR）

| 项目 | 设定 |
|---|---|
| 种族 | 龙族 |
| 发型 | 橙红色长发，微卷 |
| 瞳色 | 赤红色，竖瞳 |
| 特征 | 红色龙角、红色龙尾 |
| 服装 | 红棕冒险服，皮革束带，腰包，金币元素 |
| 气质 | 自信、贪财、好奇心旺盛；远征队长 |
| 主色 | 赤红 `#c8452f`、橙 `#e8843a`、棕 `#6b4a32`、金 `#d9a441` |

Prompt 核心：`dragon girl, red horns, dragon tail, slit pupils, red eyes, long orange hair, confident smile, red and brown adventurer outfit, leather straps, treasure pouch, gold coins`。

### 统一规范

- 三人共用同一模型/采样器/分辨率/质量词；妆容、线稿、光影、背景复杂度接近。
- 但轮廓、发型、服装、主色必须明显不同：莉西亚白绿、诺艾尔深蓝银、菲娜赤金。
- 全身用 2:3 竖图；半身用 `upper body`；头像独立构图，不是从全身硬裁。
- 抽卡结果用头像（384px 圆形），角色卡用全身缩略图，主舞台用半身。

## 8. 第一版验收标准

1. 1 张全身立绘、1 张半身立绘、4 种表情，风格统一。
2. 第一眼能识别「异世界精灵公会职员」，不需要文字说明。
3. 手部/服装/饰品无明显结构错误；徽章无乱码。
4. 375px 宽度下立绘和对话框可读，不出现横向滚动。
5. 至少 8 条语音可播放，音色与角色设定不违和。
6. 素材总量和单图体积符合移动端加载要求。
