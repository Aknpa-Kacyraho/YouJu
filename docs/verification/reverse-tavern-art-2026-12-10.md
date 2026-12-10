# 逆页酒馆章节插图与角色立绘（2026-12-10）

## 范围

- 六章场景插图：每章一张 16:9，接入章节页。
- 四名角色全身立绘：用于私人场景弹窗，头像作为回退。

## 数据与 UI

- `ChapterDefinition` 与 `ReverseView.chapterContent` 新增 `image` 字段；六章分别指向：
  - `ch1-platform` 旧车站站台
  - `ch2-tavern` 雨夜酒馆
  - `ch3-branch` 封锁岔路
  - `ch4-academy` 学院档案室
  - `ch5-archive` 地下档案库
  - `ch6-table` 最终柜台
- 章节页在标题下显示 16:9 插图；加载失败自动隐藏，不阻塞阅读。
- `CharacterMeta` 与投影新增 `fullBody`；私人场景弹窗优先显示全身立绘，失败回退头像，再失败回退矢量画。

## 生成方式

- ComfyUI（animagine-xl-4.0），`--cpu-vae`：UNet 在 GPU，VAE 在 CPU；AMD MIOpen 在 VAE conv 上不稳定。
- 场景图提示词只给环境与情绪，明确 no people / no faces，避免 AI 人物崩坏。
- 立绘提示词按现有头像固定发色、瞳色、服装与道具（凛：棕短发/琥珀眼/工装夹克/怀表；澄：墨绿短发/绿眼/黑风衣/地图；千景：银紫长发/紫眼/深灰开衫/纸笔；律：黑短发/蓝眼/深蓝制服/文件夹）。

## 验证

```text
npm.cmd run typecheck
npm.cmd run test -- tests/unit/reverse-tavern.test.ts tests/integration/reverse-tavern.test.ts
17 tests passed
```

## 未验证

- 四名角色立绘需要逐张人工检查一致性；AI 立绘与头像可能有脸型/服装差异。
- 章节插图只看了 contact sheet，没有在 375px 与真实阅读节奏下逐章检查。
- 图片是氛围图，不保证每一张都精确对应章节里的具体动作。
