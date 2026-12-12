# 《星渡公会》美术生产规范 v1.0

> 日期：2026-12-12
> 背景：用户指出 SSR/SR 立绘存在手部、比例、脸部崩坏。改为「角色单独生成、背景单独生成」，不再让模型一次性画角色 + 复杂大厅。

## 1. 硬规则

- 角色图：纯色/简单渐变背景，不画场景、家具、多个角色。
- 背景图：单独生成，不含人物；按稀有度分级使用。
- 交付流程：角色生成 → rembg 抠图 → 合成到稀有度背景 → 输出 main/stage/card。
- 尺寸：全身 832×1216；半身 768×1024；头像 384×384；卡面 768×1152。
- 参数：Animagine XL 4.0，28 steps，CFG 5，DPM++ 2M Karras。
- 每个角色固定 seed，记录在 `docs/design/starfall-art-seeds.md`。
- 头像与半身优先从全身图裁剪，不单独重生成，减少崩坏。
- 生成后必须人工验收，10 项全过才进入 `public/art/<character>/`。

## 1.1 稀有度背景分级

| 稀有度 | 背景策略 | 当前素材 |
|---|---|---|
| R | 通用公会角落/门厅模板，偏简单、暖光 | 21 只魔兽已有各自公会场景头像；后续 R 角色沿用同一类模板 |
| SR | 通用升级模板：公会接待大厅，木柜台、金绿灯、书架、植物 | `common-sr`，莉西亚 / 可可 / 诺艾尔共用 |
| SSR | 角色专属背景，和人物身份强绑定 | 菲娜：龙族宝库；伊芙琳：星象观测台 |
| UR | 最高一档专属背景，电影感、金色星辉、构图更复杂 | 星织：云上星神殿、金色星轨 |

- 背景只生成场景，禁止出现人物、文字、UI。
- 同一角色 main/stage/card 必须使用同一张背景，保证切换不跳色。
- 表情差分也必须合成到同一背景；不要把纯色背景的表情图直接上线。
- 角色主图与背景合成时保留底部压暗与接触阴影，避免人物悬浮。
- 线上替换图片后必须提升 URL 版本（当前 `?v=bg1`），否则 `/art` 的 7 天缓存会继续返回旧图。

## 2. 统一正向模板

```text
masterpiece, best quality, very aesthetic, absurdres,
1girl, solo, full body, standing, feet, shoes, standing on floor,
from head to toe, centered composition, looking at viewer,
simple background, soft gradient background, soft lighting,
<角色特征>,
```

## 3. 统一负向模板

```text
lowres, bad anatomy, bad hands, extra fingers, missing fingers,
fused fingers, extra limbs, malformed limbs, deformed, disfigured,
asymmetrical eyes, cross-eyed, cropped, out of frame, missing feet,
bad feet, multiple girls, busy background, scenery, detailed background,
text, watermark, signature, logo, child, loli, nsfw, weapon, armor,
```

## 4. 角色提示词

### 莉西亚（SR，精灵接待）

```text
1girl, solo, elf, pointy ears, long blonde hair, side braid, green eyes,
fair skin, gentle smile, white long-sleeve shirt, green corset vest,
brown leather belt, leather pouch, dark skirt, dark boots,
guild emblem brooch, small leaf earrings,
full body, standing, feet, shoes, standing on floor, from head to toe,
centered composition, looking at viewer, simple background,
soft gradient background, soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

### 诺艾尔（SR，魔法人偶）

```text
1girl, solo, long silver hair, blue eyes, calm expression,
blue and white military uniform, gold buttons, red ribbon, white gloves,
full body, standing, feet, shoes, standing on floor, from head to toe,
centered composition, looking at viewer, simple background,
soft gradient background, soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

### 可可（SR，半身人厨师）

```text
1girl, solo, adult woman, petite, chestnut brown hair, twin braids,
amber eyes, freckles, cheerful grin, white chef hat, green dress,
cream apron, brown boots,
full body, standing, feet, shoes, standing on floor, from head to toe,
centered composition, looking at viewer, simple background,
soft gradient background, warm soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

> 不让她手持木勺：手持小道具是手部崩坏高发项，需要时后期合成。

### 菲娜（SSR，龙裔）

```text
1girl, solo, dragon girl, red horns, long orange hair, red eyes,
black and brown uniform, red scarf, gold trim, confident smile,
full body, standing, feet, shoes, standing on floor, from head to toe,
centered composition, looking at viewer, simple background,
soft gradient background, soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

### 伊芙琳（SSR 限定，占星师）

```text
1girl, solo, adult woman, long purple hair, golden eyes,
dark blue hooded cloak, gold embroidery, white blouse, corset,
calm smile, full body, standing, feet, shoes, standing on floor,
from head to toe, centered composition, looking at viewer,
simple background, soft gradient background, soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

> 伊芙琳的负面词去掉 `cape`，否则会压制斗篷。

### 星织（UR，星灵）

```text
1girl, solo, long silver hair, golden eyes, star hairpins,
white and gold dress, elegant, gentle smile,
full body, standing, feet, shoes, standing on floor, from head to toe,
centered composition, looking at viewer, simple background,
soft gradient background, soft lighting,
masterpiece, best quality, very aesthetic, absurdres
```

## 5. 验收 10 项

1. 画面只有一名角色，头部到鞋底完整。
2. 脸部清晰，五官无明显不对称。
3. 双手结构自然，手指无明显异常。
4. 肩、腰、胯、腿比例自然。
5. 服装与身体没有粘连或穿模。
6. 人物轮廓没有严重白边。
7. 最终卡面背景符合稀有度分级，人物与背景光照、基线、色彩不打架；抠图边缘无明显白边或残留底色。
8. 光照方向与公会大厅背景基本一致（后期可调）。
9. 六人画风、分辨率、站立基线统一。
10. 缩小到游戏实际尺寸（约 340px 宽）仍清晰。

## 6. 背景与合成

### 6.1 已生成背景

| 文件 | 用途 |
|---|---|
| `common-r` | R 通用公会角落，暖光、木梁、灯笼 |
| `common-sr` | SR 通用接待大厅，木柜台、金绿灯、书架、绿植 |
| `fina` | SSR 菲娜，龙族宝藏库、金币、红幔、金色熔光 |
| `evelyn` | SSR 伊芙琳，夜间星象台、黄铜星盘、拱窗、紫金 |
| `hoshiori` | UR 星织，云上星神殿、星轨、金色光环、白大理石 |

- 生成参数：832×1216，28 steps，CFG 5，负向词排除人物、文字、UI、拼贴。
- 合成脚本：`scripts/compose-art.py`；表情合成：`scripts/compose-expressions.py`；替换上线：`scripts/apply-composed-art.py`。
- 合成规则：背景 `ImageOps.fit` 到目标尺寸；角色按高度比例缩放；底部压暗；main/card 用全身，stage 用半身或全身；Noelle 的 stage 使用正脸半身并做底部柔化。
- 星空/星门：系统 CSS 星门，不依赖位图。
- 后续新场景必须单独生成 `scene`，禁止与角色同图生成。

### 6.2 合成验收

1. 人物脚底/裙摆与地面接触自然，不悬空。
2. 背景透视与人物站立位置一致，不出现人物站在柜台里。
3. 人物边缘没有明显白边、绿边或背景残片。
4. 角色与背景亮度差不超过一档；必要时给人物加轻微环境色。
5. 卡面缩到 160px 高仍能看清脸和主色。
6. `prefers-reduced-motion` 下表情切换不做动画。

## 7. 语音与动态规则

- 抽卡专属招募动画只有 UR 星织；SSR 不播角色专属抽卡动画，只用项目通用星门/结果演出。
- 伊芙琳的 5.2 秒视频是详情页「角色 PV」，保留素材但不进入抽卡流程。
- 只有 UR 星织有 7 条日语语音；SSR/SR/R 全部静音。
- 星织音色目标：温柔、神秘、天然、语速偏慢。
- 音源必须使用有明确授权的 TTS 模型（ACML 1.0 / CC0），保存模型名、版本、许可证。
- 不使用真人声优克隆；不混用多个模型拼同一角色。
