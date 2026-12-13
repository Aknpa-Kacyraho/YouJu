"""生成星织限定 UR 的宣发图（角色介绍 / 活动横幅 / 视频封面）。"""

from __future__ import annotations

from pathlib import Path

import av
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "public" / "art" / "hoshiori"
UR = ROOT / "public" / "art" / "ur"
OUT = ROOT / "art-src" / "promo"
OUT.mkdir(parents=True, exist_ok=True)

CARD = Image.open(ART / "hoshiori-card.webp").convert("RGB")
RECRUIT = Image.open(UR / "hoshiori-recruit-key.webp").convert("RGB")

FONT_CN = "C:/Windows/Fonts/msyhbd.ttc"
FONT_CN_REG = "C:/Windows/Fonts/msyh.ttc"
FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_SERIF_BOLD = "C:/Windows/Fonts/georgiab.ttf"

ICE = (214, 240, 255)
ICE_SOFT = (150, 205, 245)
GOLD = (225, 196, 138)


def cover(im: Image.Image, w: int, h: int, cx: float = 0.5, cy: float = 0.5) -> Image.Image:
    scale = max(w / im.width, h / im.height)
    nw, nh = int(im.width * scale), int(im.height * scale)
    resized = im.resize((nw, nh), Image.LANCZOS)
    left = int(cx * nw - w / 2)
    top = int(cy * nh - h / 2)
    left = max(0, min(nw - w, left))
    top = max(0, min(nh - h, top))
    return resized.crop((left, top, left + w, top + h))


def shade(w: int, h: int, side: str = "left", strength: int = 210) -> Image.Image:
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    data = np.zeros((h, w, 4), dtype=np.uint8)
    if side == "left":
        for x in range(w):
            alpha = int(strength * max(0.0, 1 - x / (w * 0.62)) ** 1.4)
            data[:, x, 3] = alpha
    elif side == "bottom":
        for y in range(h):
            alpha = int(strength * max(0.0, (y - h * 0.35) / (h * 0.65)) ** 1.3)
            data[y, :, 3] = alpha
    layer = Image.fromarray(data, "RGBA")
    return layer.filter(ImageFilter.GaussianBlur(30))


def text(draw: ImageDraw.ImageDraw, xy, value, font, fill, stroke=0, stroke_fill=(0, 0, 0)):
    draw.text(xy, value, font=font, fill=fill, stroke_width=stroke, stroke_fill=stroke_fill)


def make_character() -> None:
    w, h = 1080, 1440
    canvas = cover(CARD, w, h, 0.72, 0.5).convert("RGBA")
    canvas.alpha_composite(shade(w, h, "left", 250))
    canvas.alpha_composite(shade(w, h, "bottom", 170))

    d = ImageDraw.Draw(canvas)
    x = 62
    text(d, (x, 86), "STARFALL GUILD", ImageFont.truetype(FONT_SERIF_BOLD, 26), (225, 214, 188))
    text(d, (x, 150), "UR", ImageFont.truetype(FONT_SERIF, 156), (245, 252, 255), 2, (40, 80, 120))
    text(d, (x + 4, 320), "星织", ImageFont.truetype(FONT_CN, 88), (250, 254, 255), 1, (30, 50, 80))
    text(d, (x + 4, 432), "星丝的编织者", ImageFont.truetype(FONT_CN, 36), ICE_SOFT)

    quote = ["她能让星星改变轨迹，", "却不能替它决定终点。"]
    qf = ImageFont.truetype(FONT_CN_REG, 27)
    for i, line in enumerate(quote):
        text(d, (x + 4, 520 + i * 42), line, qf, (212, 232, 248))

    tag_font = ImageFont.truetype(FONT_CN, 28)
    tag = "星海邂逅 · 限定 UR"
    bbox = d.textbbox((0, 0), tag, font=tag_font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.rounded_rectangle([x, 1180, x + tw + 44, 1180 + th + 26], radius=18, fill=(28, 48, 72, 210), outline=(140, 200, 245, 180), width=2)
    text(d, (x + 22, 1188), tag, tag_font, (225, 244, 255))

    text(d, (x + 4, 1290), "限定剧情 · 五段记录已开放", ImageFont.truetype(FONT_CN_REG, 22), (190, 215, 235))
    canvas.convert("RGB").save(OUT / "hoshiori-promo-character.png")
    print("character", canvas.size)


def make_banner() -> None:
    w, h = 1200, 675
    canvas = cover(RECRUIT, w, h, 0.74, 0.22).convert("RGBA")
    canvas.alpha_composite(shade(w, h, "left", 250))

    d = ImageDraw.Draw(canvas)
    x = 56
    text(d, (x, 76), "STARFALL GUILD", ImageFont.truetype(FONT_SERIF_BOLD, 22), (225, 214, 188))
    text(d, (x, 118), "星海邂逅", ImageFont.truetype(FONT_CN, 68), (245, 252, 255), 1, (30, 50, 80))
    text(d, (x + 4, 208), "限定 UR · 星织", ImageFont.truetype(FONT_CN, 38), ICE_SOFT)
    text(d, (x + 4, 278), "活动期间 UR 命中 100% 为星织", ImageFont.truetype(FONT_CN_REG, 24), (205, 228, 245))
    text(d, (x + 4, 318), "限定 UR 保底与常驻池独立", ImageFont.truetype(FONT_CN_REG, 24), (205, 228, 245))
    text(d, (x + 4, 358), "五段限定剧情已开放", ImageFont.truetype(FONT_CN_REG, 24), (205, 228, 245))
    text(d, (x, 548), "starfall.kacyraho.site", ImageFont.truetype(FONT_SERIF, 24), (170, 200, 225))

    canvas.convert("RGB").save(OUT / "hoshiori-promo-banner.png")
    print("banner", canvas.size)


def video_frame(path: Path, seconds: float) -> Image.Image:
    container = av.open(str(path))
    stream = container.streams.video[0]
    target = int(seconds * 30)
    result = None
    for i, frame in enumerate(container.decode(stream)):
        if i >= target:
            result = frame.to_image()
            break
    container.close()
    if result is None:
        raise RuntimeError("frame not found")
    return result.convert("RGB")


def clean_watermark(image: Image.Image) -> Image.Image:
    img = cv2.cvtColor(np.array(image.convert("RGB")), cv2.COLOR_RGB2BGR)
    h, w = img.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    for x0, y0, x1, y1 in [(0, 0, 340, 130), (w - 340, h - 130, w, h)]:
        roi = img[y0:y1, x0:x1]
        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        m = ((gray > 135) & (hsv[:, :, 1] < 85)).astype(np.uint8) * 255
        m = cv2.dilate(m, np.ones((7, 7), np.uint8), iterations=2)
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], m)
    if int((mask > 0).sum()) < 50:
        return image
    fixed = cv2.inpaint(img, mask, 6, cv2.INPAINT_TELEA)
    return Image.fromarray(cv2.cvtColor(fixed, cv2.COLOR_BGR2RGB))


def make_cover() -> None:
    w, h = 1280, 720
    frame = video_frame(ROOT / "art-src" / "ur" / "doubao" / "hoshiori_ai_01.mp4", 4.5)
    frame = clean_watermark(frame)
    canvas = cover(frame, w, h).convert("RGBA")
    canvas.alpha_composite(shade(w, h, "bottom", 210))
    canvas.alpha_composite(shade(w, h, "left", 180))

    d = ImageDraw.Draw(canvas)
    x = 56
    text(d, (x, 84), "STARFALL GUILD", ImageFont.truetype(FONT_SERIF_BOLD, 22), (225, 214, 188))
    text(d, (x, 128), "星织 · UR 招募演出", ImageFont.truetype(FONT_CN, 56), (245, 252, 255), 1, (30, 50, 80))
    text(d, (x + 2, 206), "星海邂逅 · 限定 UR", ImageFont.truetype(FONT_CN, 28), ICE_SOFT)
    text(d, (x + 2, 600), "starfall.kacyraho.site", ImageFont.truetype(FONT_SERIF, 22), (180, 205, 228))
    canvas.convert("RGB").save(OUT / "hoshiori-promo-cover.png")
    print("cover", canvas.size)


def make_key_visual() -> None:
    w, h = 1080, 1350
    canvas = cover(CARD, w, h, 0.5, 0.42).convert("RGBA")
    canvas.alpha_composite(shade(w, h, "bottom", 235))

    d = ImageDraw.Draw(canvas)
    x = 70
    text(d, (x, 74), "STARFALL GUILD", ImageFont.truetype(FONT_SERIF_BOLD, 24), (225, 214, 188))
    text(d, (x, 1000), "星海邂逅", ImageFont.truetype(FONT_CN, 78), (245, 252, 255), 1, (30, 50, 80))
    text(d, (x + 4, 1104), "限定 UR · 星织", ImageFont.truetype(FONT_CN, 40), ICE_SOFT)
    text(d, (x + 4, 1164), "星海彼端，与你相遇。", ImageFont.truetype(FONT_CN_REG, 28), (210, 232, 248))
    text(d, (x + 4, 1216), "专属招募演出 · 五章限定剧情 · 独立保底", ImageFont.truetype(FONT_CN_REG, 22), (190, 215, 235))
    text(d, (x + 4, 1272), "即日起 – 2027.01.18", ImageFont.truetype(FONT_CN_REG, 22), (190, 215, 235))
    canvas.convert("RGB").save(OUT / "hoshiori-promo-keyvisual.png")
    print("keyvisual", canvas.size)


def make_rules() -> None:
    w, h = 1080, 1350
    bg = cover(CARD, w, h, 0.5, 0.35).filter(ImageFilter.GaussianBlur(20))
    bg = Image.blend(bg, Image.new("RGB", (w, h), (5, 9, 20)), 0.72).convert("RGBA")
    canvas = bg
    d = ImageDraw.Draw(canvas)
    x = 78
    text(d, (x, 90), "限定招募 · 星织", ImageFont.truetype(FONT_CN, 58), (245, 252, 255), 1, (30, 50, 80))
    text(d, (x + 2, 164), "概率与保底说明", ImageFont.truetype(FONT_CN_REG, 26), ICE_SOFT)
    d.line([(x, 220), (w - x, 220)], fill=(120, 180, 225, 120), width=2)

    rows = [
        ("UR", "0.1%"),
        ("SSR", "1%"),
        ("SR", "8.9%"),
        ("R", "90%"),
    ]
    y = 260
    rf = ImageFont.truetype(FONT_SERIF_BOLD, 34)
    rv = ImageFont.truetype(FONT_SERIF_BOLD, 34)
    for name, value in rows:
        text(d, (x, y), name, rf, (210, 236, 255))
        bbox = d.textbbox((0, 0), value, font=rv)
        text(d, (w - x - (bbox[2] - bbox[0]), y), value, rv, (245, 252, 255))
        y += 64

    y = 560
    rules = [
        "60 抽内必得 SSR 或更高",
        "120 抽内必得 UR（仅限定 UR 池）",
        "活动期间 UR 命中 100% 为星织",
        "限定 UR 保底与常驻池独立",
        "普池与 SSR 限定池不出 UR",
        "活动结束后星织不进入常驻池",
    ]
    rule_font = ImageFont.truetype(FONT_CN_REG, 27)
    for line in rules:
        text(d, (x, y), "· " + line, rule_font, (208, 230, 246))
        y += 62

    text(d, (x, 1150), "保底计数与契约继承规则以游戏内说明为准。", ImageFont.truetype(FONT_CN_REG, 22), (170, 198, 220))
    text(d, (x, 1230), "starfall.kacyraho.site", ImageFont.truetype(FONT_SERIF, 24), (180, 205, 228))
    canvas.convert("RGB").save(OUT / "hoshiori-promo-rules.png")
    print("rules", canvas.size)


if __name__ == "__main__":
    make_character()
    make_banner()
    make_cover()
    make_key_visual()
    make_rules()
