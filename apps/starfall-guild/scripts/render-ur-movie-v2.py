"""星织 UR 招募动画 v2：按 GPT 的「星丝编织」分镜重做。

关键变化：
- 镜头之间有因果链：星点汇聚 → 星丝织门 → 星织现身 → 触碰行星 → 星丝转场 → 眼瞳共鸣 → 星系释放 → 收束 → 文字。
- 星丝是贯穿全片的主视觉：贝塞尔曲线、错开生长、冰蓝核心 + 光晕。
- 3.55–3.65 秒为声音和画面的安静停顿。
- 纯程序化 2D，无 3D/Live2D。

输出：art-src/ur/hoshiori-recruit-v2.webm
调试：python render-ur-movie-v2.py --preview 0.2,1.0,2.3,3.4,3.9,5.2
"""

from __future__ import annotations

import math
import sys
from fractions import Fraction
from pathlib import Path

import av
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "public" / "art" / "hoshiori"
RECRUIT = ROOT / "public" / "art" / "ur" / "hoshiori-recruit-key.webp"
CARD = ART / "hoshiori-card.webp"
STAGE = ART / "hoshiori-stage.webp"
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-v2.webm"
PREVIEW_DIR = ROOT / "art-src" / "ur" / "v2-preview"

W, H = 960, 540
S = 2
CW, CH = W * S, H * S
FPS = 30
DURATION = 5.4
FRAMES = int(FPS * DURATION)

FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_CN = "C:/Windows/Fonts/msyh.ttc"
FONT_CN_BOLD = "C:/Windows/Fonts/msyhbd.ttc"

ICE = (196, 232, 255)
ICE_BRIGHT = (238, 250, 255)
ICE_DEEP = (86, 150, 210)
DEEP = (4, 6, 14)

RNG = np.random.default_rng(20261212)


def clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def smooth(v: float) -> float:
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def ease_out(v: float) -> float:
    v = clamp01(v)
    return 1 - (1 - v) ** 3


def ease_in_out(v: float) -> float:
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def lerp(a: float, b: float, p: float) -> float:
    return a + (b - a) * p


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def radial_sprite(size: int, color: tuple[int, int, int], falloff: float = 2.0) -> Image.Image:
    y, x = np.mgrid[0:size, 0:size]
    cx = cy = (size - 1) / 2
    distance = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / (size / 2)
    alpha = np.clip(1 - distance, 0, 1) ** falloff
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    rgba[..., 0] = color[0]
    rgba[..., 1] = color[1]
    rgba[..., 2] = color[2]
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def star_sprite(size: int, color: tuple[int, int, int] = ICE_BRIGHT) -> Image.Image:
    """四角星芒：|cos(2θ)| 的高次方乘径向衰减。"""
    yy, xx = np.mgrid[-1:1:complex(size), -1:1:complex(size)]
    r = np.sqrt(xx * xx + yy * yy)
    theta = np.arctan2(yy, xx)
    spikes = np.abs(np.cos(2 * theta)) ** 10
    core = np.exp(-(r * 5.0) ** 2)
    alpha = np.clip(spikes * np.exp(-(r * 2.2) ** 2) + core * 0.8, 0, 1)
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    rgba[..., 0] = color[0]
    rgba[..., 1] = color[1]
    rgba[..., 2] = color[2]
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


STAR = star_sprite(256)
STAR_SOFT = star_sprite(256, (150, 210, 255))
GLOW = radial_sprite(256, ICE, falloff=2.4)


def add_sprite(canvas: Image.Image, sprite: Image.Image, x: float, y: float, size: float, alpha: float = 1.0, rotate: float = 0.0):
    if alpha <= 0.002 or size <= 1:
        return
    s = max(2, int(size))
    img = sprite.resize((s, s), Image.LANCZOS)
    if rotate:
        img = img.rotate(rotate, resample=Image.BICUBIC, expand=False)
    if alpha < 0.999:
        img = img.copy()
        img.putalpha(img.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(img, (int(x - s / 2), int(y - s / 2)))


def cover(img: Image.Image, zoom: float = 1.0, cx: float = 0.5, cy: float = 0.5) -> Image.Image:
    tw, th = CW * zoom, CH * zoom
    scale = max(tw / img.width, th / img.height)
    nw, nh = int(img.width * scale), int(img.height * scale)
    resized = img.resize((nw, nh), Image.LANCZOS)
    left = int(cx * nw - CW / 2)
    top = int(cy * nh - CH / 2)
    left = max(0, min(nw - CW, left))
    top = max(0, min(nh - CH, top))
    return resized.crop((left, top, left + CW, top + CH))


def cover_point(img: Image.Image, px: float, py: float, zoom: float, cx: float, cy: float) -> tuple[float, float]:
    """把原图坐标映射到 cover 后的屏幕坐标。"""
    tw, th = CW * zoom, CH * zoom
    scale = max(tw / img.width, th / img.height)
    nw, nh = img.width * scale, img.height * scale
    left = cx * nw - CW / 2
    top = cy * nh - CH / 2
    left = max(0, min(nw - CW, left))
    top = max(0, min(nh - CH, top))
    return px * scale - left, py * scale - top


def bezier(p0, p1, p2, p3, n: int = 90) -> np.ndarray:
    t = np.linspace(0, 1, n)[:, None]
    pts = (
        ((1 - t) ** 3) * np.array(p0)
        + 3 * ((1 - t) ** 2) * t * np.array(p1)
        + 3 * (1 - t) * (t**2) * np.array(p2)
        + (t**3) * np.array(p3)
    )
    return pts


def draw_thread(
    core: ImageDraw.ImageDraw,
    glow: ImageDraw.ImageDraw,
    pts: np.ndarray,
    progress: float,
    width: float = 2.0,
    alpha: float = 1.0,
    glow_width: float = 8.0,
) -> None:
    if progress <= 0.01:
        return
    k = max(2, int(len(pts) * clamp01(progress)))
    line = [tuple(p) for p in pts[:k]]
    a = int(255 * alpha)
    glow.line(line, fill=(90, 180, 240, int(a * 0.5)), width=int(glow_width), joint="curve")
    core.line(line, fill=(225, 246, 255, a), width=max(1, int(width)), joint="curve")


STARS = [
    (
        RNG.uniform(0, CW),
        RNG.uniform(0, CH),
        RNG.uniform(0, math.tau),
        RNG.uniform(1.0, 3.4) * S * 0.6,
        RNG.uniform(0.2, 0.6),
    )
    for _ in range(190)
]


def starfield(t: float, alpha: float = 1.0, drift: float = 1.0) -> Image.Image:
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for x0, y, phase, size, speed in STARS:
        x = (x0 + t * drift * speed * 60 * S) % CW
        tw = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(t * 2.2 + phase))
        draw.ellipse([x - size, y - size, x + size, y + size], fill=(210, 232, 255, int(150 * tw * alpha)))
    return layer


def deep_background() -> Image.Image:
    """深蓝径向渐变 + 星云。"""
    yy, xx = np.mgrid[0:CH, 0:CW]
    cx, cy = CW * 0.52, CH * 0.48
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (CW * 0.62)
    base = np.zeros((CH, CW, 3), dtype=np.float32)
    base[..., 0] = 6 + 16 * np.exp(-(r * 2.0) ** 2)
    base[..., 1] = 10 + 28 * np.exp(-(r * 2.0) ** 2)
    base[..., 2] = 22 + 64 * np.exp(-(r * 2.0) ** 2)
    # 斜向星云带
    band = np.exp(-((yy - CH * 0.52 + (xx - CW * 0.5) * 0.18) ** 2) / (2 * (CH * 0.16) ** 2))
    base[..., 2] += band * 26
    base[..., 1] += band * 10
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")


def vignette(strength: float = 1.0) -> Image.Image:
    yy, xx = np.mgrid[0:CH, 0:CW]
    edge = 420.0 * S
    dx = np.minimum(xx, CW - 1 - xx) / edge
    dy = np.minimum(yy, CH - 1 - yy) / edge
    d = np.clip(np.minimum(dx, dy), 0, 1)
    alpha = ((1 - d) ** 2 * 150 * strength).astype(np.uint8)
    dark = Image.new("RGBA", (CW, CH), (0, 0, 0, 255))
    dark.putalpha(Image.fromarray(alpha, "L"))
    return dark


VIGNETTE = vignette()


def letterbox() -> Image.Image:
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rectangle([0, 0, CW, 26 * S], fill=(0, 0, 0, 235))
    draw.rectangle([0, CH - 26 * S, CW, CH], fill=(0, 0, 0, 235))
    return layer


LETTERBOX = letterbox()


def text_layer(
    text: str,
    typeface: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int] | None,
    gradient: tuple[tuple[int, int, int], tuple[int, int, int]] | None = None,
    glow_color: tuple[int, int, int, int] | None = None,
    glow_radius: int = 12,
) -> Image.Image:
    pad = 30 * S
    bbox = typeface.getbbox(text)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    mask = Image.new("L", (width + pad * 2, height + pad * 2), 0)
    draw = ImageDraw.Draw(mask)
    draw.text((pad - bbox[0], pad - bbox[1]), text, font=typeface, fill=255)

    if gradient:
        top, bottom = gradient
        rows = np.zeros((mask.height, 1, 3), dtype=np.uint8)
        for y in range(mask.height):
            ratio = y / max(1, mask.height - 1)
            rows[y, 0] = [int(top[c] + (bottom[c] - top[c]) * ratio) for c in range(3)]
        color_image = Image.fromarray(rows, "RGB").resize(mask.size)
        text_image = Image.new("RGBA", mask.size, (0, 0, 0, 0))
        text_image.paste(color_image, (0, 0), mask)
    else:
        assert fill is not None
        text_image = Image.new("RGBA", mask.size, fill)
        text_image.putalpha(mask)

    if glow_color:
        glow_mask = mask.filter(ImageFilter.GaussianBlur(glow_radius))
        glow = Image.new("RGBA", mask.size, glow_color)
        glow.putalpha(glow_mask.point(lambda v: int(v * 0.8)))
        text_image = Image.alpha_composite(glow, text_image)
    return text_image


def paste_alpha(canvas: Image.Image, layer: Image.Image, x: float, y: float, alpha: float = 1.0, offset_y: float = 0.0):
    if alpha <= 0.002:
        return
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(x), int(y + offset_y)))


def horizontal_reveal(layer: Image.Image, progress: float, feather: float = 90.0) -> Image.Image:
    """从左到右揭示。"""
    w, h = layer.size
    p = clamp01(progress)
    edge = -feather + p * (w + feather * 2)
    xx = np.arange(w)[None, :]
    alpha = np.clip((edge - xx) / feather, 0, 1)
    mask = Image.fromarray((alpha * 255).astype(np.uint8), "L").resize((w, h))
    out = layer.copy()
    out.putalpha(Image.composite(out.getchannel("A"), Image.new("L", (w, h), 0), mask))
    return out


def blur_mix(sharp: Image.Image, blur_radius: float) -> Image.Image:
    if blur_radius <= 0.4:
        return sharp
    return sharp.filter(ImageFilter.GaussianBlur(blur_radius))


def bloom(img: Image.Image, strength: float = 0.12) -> Image.Image:
    """提取高光做泛光，让冰蓝高光更像在发光。"""
    arr = np.array(img.convert("RGB")).astype(np.float32)
    lum = arr.max(axis=2)
    mask = np.clip((lum - 210) / 45, 0, 1)[..., None]
    bright = arr * mask
    glow = Image.fromarray(bright.astype(np.uint8)).filter(ImageFilter.GaussianBlur(18 * S))
    out = np.clip(arr + np.array(glow).astype(np.float32) * strength, 0, 255)
    return Image.fromarray(out.astype(np.uint8), "RGB")


# ---------------------------------------------------------------- 素材

RECRUIT_IMG = Image.open(RECRUIT).convert("RGB")
CARD_IMG = Image.open(CARD).convert("RGB")
STAGE_IMG = Image.open(STAGE).convert("RGB")

# 卡面上的裂痕亮点（768×1152 原图坐标）
TOUCH_POINT = (220.0, 222.0)
# 半身图上的左眼瞳孔（768×1024 原图坐标）
EYE_POINT = (337.0, 235.0)


# ---------------------------------------------------------------- 镜头

def shot_gate(t: float) -> Image.Image:
    """0.00–1.35 星点汇聚 → 星丝织门 → 星织现身。"""
    canvas = deep_background()
    canvas.alpha_composite(starfield(t, 0.8, 1.0))

    # 星点向中心汇聚（0–0.45）
    if t < 0.5:
        p = smooth(clamp01(t / 0.45))
        draw = ImageDraw.Draw(canvas)
        cx, cy = CW / 2, CH / 2
        for i in range(90):
            a = (i / 90) * math.tau + 0.4
            start_r = CW * (0.45 + 0.25 * ((i * 37) % 100) / 100)
            r = start_r * (1 - p)
            x = cx + math.cos(a) * r
            y = cy + math.sin(a) * r * 0.55
            size = (0.8 + (i % 4) * 0.5) * S
            alpha = int(120 + 100 * p)
            draw.ellipse([x - size, y - size, x + size, y + size], fill=(210, 236, 255, alpha))
        # 中心交点
        add_sprite(canvas, GLOW, cx, cy, 70 + 110 * p, 0.35 + 0.5 * p)
        add_sprite(canvas, STAR, cx, cy, 26 + 42 * p, 0.35 + 0.55 * p, rotate=t * 12)

    # 星丝织门（0.45–1.35）
    if t >= 0.42:
        thread_core = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        thread_glow = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        core = ImageDraw.Draw(thread_core)
        glow = ImageDraw.Draw(thread_glow)
        cx, cy = CW / 2, CH / 2
        opening = smooth(clamp01((t - 0.95) / 0.4))
        for i in range(8):
            a = math.tau * i / 8 + 0.35
            length = 420 * S * (0.75 + 0.25 * ((i * 53) % 100) / 100)
            p0 = (cx, cy)
            p1 = (cx + math.cos(a + 0.5) * length * 0.45, cy + math.sin(a + 0.5) * length * 0.45)
            p2 = (cx + math.cos(a - 0.3) * length * 0.8, cy + math.sin(a - 0.3) * length * 0.8)
            p3 = (cx + math.cos(a) * length, cy + math.sin(a) * length * 0.62)
            pts = bezier(p0, p1, p2, p3, 90)
            start = 0.45 + i * 0.035
            prog = smooth(clamp01((t - start) / 0.24))
            if opening > 0:
                shift = int(opening * 120 * S * (1 if i % 2 == 0 else -1))
                pts[:, 0] += shift
            if t < 0.95:
                draw_thread(core, glow, pts, prog, width=2.2 * S, alpha=0.95 * (1 - opening), glow_width=12 * S)
            else:
                draw_thread(core, glow, pts, 1.0, width=1.4 * S, alpha=0.55 * (1 - opening), glow_width=7 * S)

        glow_img = thread_glow.filter(ImageFilter.GaussianBlur(5 * S))
        canvas.alpha_composite(glow_img)
        canvas.alpha_composite(thread_core)

        # 星轨环（不完全闭合）
        ring = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ring)
        for i, (rr, rot) in enumerate([(280 * S, 20), (360 * S, 120), (440 * S, 250)]):
            box = [cx - rr, cy - rr * 0.42, cx + rr, cy + rr * 0.42]
            rd.arc(box, start=rot + t * 18, end=rot + t * 18 + 190, fill=(130, 200, 250, 105), width=2 * S)
        canvas.alpha_composite(ring.filter(ImageFilter.GaussianBlur(1.5 * S)))

    # 星织现身（0.95–1.35）
    if t >= 0.95:
        p = smooth(clamp01((t - 0.95) / 0.4))
        char = cover(RECRUIT_IMG, 1.08 - 0.08 * p, 0.5, 0.2).convert("RGBA")
        # 径向展开遮罩：从中心向外，避免出现一条竖缝
        yy, xx = np.mgrid[0:CH, 0:CW]
        r = np.sqrt((xx - CW / 2) ** 2 + ((yy - CH * 0.46) * 0.72) ** 2)
        opening_r = p * (CW * 0.62 + 80)
        alpha = np.clip((opening_r - r) / (150 * S) + 1.0, 0, 1) * (0.25 + 0.75 * p ** 0.7)
        mask = Image.fromarray((np.clip(alpha, 0, 1) * 255).astype(np.uint8), "L")
        from PIL import ImageEnhance

        char = ImageEnhance.Brightness(char).enhance(1.05)
        char.putalpha(mask)
        canvas.alpha_composite(char)
        # 中心竖光：柔和的竖长光晕，快速衰减
        slit_w = int(70 * S * (1 - p) + 10 * S)
        slit_h = int(CH * 0.9)
        slit = GLOW.resize((slit_w, slit_h))
        slit.putalpha(slit.getchannel("A").point(lambda v: int(v * 0.35 * (1 - p))))
        canvas.alpha_composite(slit, (int(CW / 2 - slit_w / 2), int(CH / 2 - slit_h / 2)))
        # 1.2–1.35 短促高亮
        if t > 1.2:
            flash = math.sin(math.pi * clamp01((t - 1.2) / 0.15)) * 0.22
            canvas.alpha_composite(Image.new("RGBA", (CW, CH), (220, 245, 255, int(255 * flash))))

    return canvas


def shot_full(t: float) -> Image.Image:
    """1.35–2.05 全身主视觉，轻微视差推近。"""
    p = clamp01((t - 1.35) / 0.7)
    zoom = 1.04 + 0.06 * ease_out(p)
    # 背景层：反向轻移，制造伪视差
    bg = cover(RECRUIT_IMG, zoom + 0.02, 0.5, 0.2)
    bg = bg.filter(ImageFilter.GaussianBlur(1.2 * S))
    shift = int((0.5 - p) * 16 * S)
    canvas = Image.new("RGBA", (CW, CH), DEEP)
    canvas.paste(bg, (shift, 0))
    # 人物层：正向轻移
    char = cover(RECRUIT_IMG, zoom, 0.5, 0.2).convert("RGBA")
    from PIL import ImageEnhance

    char = ImageEnhance.Brightness(char).enhance(1.06)
    char = ImageEnhance.Contrast(char).enhance(1.03)
    canvas.paste(char, (-shift // 2, 0))

    # 星丝从画面边缘掠过
    threads = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(threads)
    for i in range(3):
        y0 = CH * (0.2 + 0.3 * i)
        pts = bezier((-100, y0 + 160), (CW * 0.35, y0 - 120), (CW * 0.7, y0 + 180), (CW + 100, y0 - 60), 80)
        prog = clamp01((t - 1.35 - i * 0.1) / 0.35)
        draw_thread(draw, draw, pts, prog, width=1.2 * S, alpha=0.35, glow_width=5 * S)
    canvas.alpha_composite(threads.filter(ImageFilter.GaussianBlur(1.0 * S)))
    canvas.alpha_composite(threads)
    return canvas


def shot_touch(t: float) -> Image.Image:
    """2.05–2.55 触碰行星：接触点亮、裂纹、碎屑、第一条星丝。"""
    p = clamp01((t - 2.05) / 0.5)
    zoom = 1.50 + 0.15 * smooth(p)
    canvas = cover(CARD_IMG, zoom, 0.38, 0.14).convert("RGBA")
    tx, ty = cover_point(CARD_IMG, TOUCH_POINT[0], TOUCH_POINT[1], zoom, 0.38, 0.14)

    touch_p = smooth(clamp01((t - 2.18) / 0.12))
    if touch_p > 0:
        add_sprite(canvas, GLOW, tx, ty, 100 * S * touch_p, 0.75 * touch_p)
        add_sprite(canvas, STAR, tx, ty, 54 * S * touch_p, 0.95 * touch_p, rotate=t * 6)
        add_sprite(canvas, radial_sprite(128, (255, 255, 255)), tx, ty, 34 * S * touch_p, 0.9 * touch_p)

    # 裂纹：从触点沿行星表面扩散
    crack_p = smooth(clamp01((t - 2.26) / 0.22))
    if crack_p > 0:
        cracks = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        cracks_glow = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        cd = ImageDraw.Draw(cracks)
        cg = ImageDraw.Draw(cracks_glow)
        for i in range(5):
            a = math.radians(140 + i * 18)
            length = (130 + (i * 37) % 140) * S
            x1 = tx + math.cos(a) * length * 0.4
            y1 = ty + math.sin(a) * length * 0.4
            x2 = tx + math.cos(a + 0.2) * length * 0.7
            y2 = ty + math.sin(a + 0.2) * length * 0.7
            x3 = tx + math.cos(a - 0.1) * length
            y3 = ty + math.sin(a - 0.1) * length
            pts = [(tx, ty), (x1, y1), (x2, y2), (x3, y3)]
            k = max(2, int(len(pts) * crack_p))
            cd.line(pts[:k], fill=(235, 250, 255, 255), width=max(1, int(2.2 * S)), joint="curve")
            cg.line(pts[:k], fill=(170, 230, 255, 130), width=max(1, int(7 * S)), joint="curve")
        canvas.alpha_composite(cracks_glow.filter(ImageFilter.GaussianBlur(4 * S)))
        canvas.alpha_composite(cracks.filter(ImageFilter.GaussianBlur(0.6 * S)))

    # 碎屑
    if t > 2.35:
        dp = clamp01((t - 2.35) / 0.35)
        draw = ImageDraw.Draw(canvas)
        for i in range(16):
            a = math.radians(190 + i * 11)
            dist = (20 + 90 * dp) * S * (0.4 + ((i * 29) % 100) / 100)
            x = tx + math.cos(a) * dist
            y = ty + math.sin(a) * dist
            size = (1.2 + (i % 3) * 0.8) * S
            draw.ellipse([x - size, y - size, x + size, y + size], fill=(200, 238, 255, int(180 * (1 - dp * 0.5))))

    # 第一条星丝：从触点向上延伸，为转场做准备
    if t > 2.46:
        tp = smooth(clamp01((t - 2.46) / 0.16))
        thread = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        td = ImageDraw.Draw(thread)
        pts = bezier((tx, ty), (tx + 80 * S, ty - 100 * S), (CW * 0.7, CH * 0.25), (CW * 0.86, -80), 100)
        draw_thread(td, td, pts, tp, width=1.6 * S, alpha=0.95, glow_width=6 * S)
        canvas.alpha_composite(thread.filter(ImageFilter.GaussianBlur(0.8 * S)))
        canvas.alpha_composite(thread)
        add_sprite(canvas, STAR, tx, ty, 46 * S, 0.8 * tp)

    return canvas


def shot_to_eye(t: float) -> Image.Image:
    """2.55–3.15 沿星丝移动，亮线遮罩转场到眼部。"""
    p = clamp01((t - 2.55) / 0.6)
    # 旧画面：卡面局部继续轻推
    old = cover(CARD_IMG, 1.65 + 0.04 * p, 0.38, 0.14).convert("RGBA")
    # 新画面：半身眼部
    eye_zoom = 1.45 + 0.10 * smooth(p)
    new = cover(STAGE_IMG, eye_zoom, 0.48, 0.235).convert("RGBA")

    # 亮线从左下扫到右上
    sweep = smooth(clamp01((t - 2.68) / 0.28))
    if sweep <= 0:
        return old
    yy, xx = np.mgrid[0:CH, 0:CW]
    angle = math.radians(-28)
    proj = xx * math.cos(angle) + yy * math.sin(angle)
    lo, hi = float(proj.min()), float(proj.max())
    pos = lo + sweep * (hi - lo)
    width = 90 * S
    mask_np = np.clip((pos - proj) / width + 0.5, 0, 1)
    mask = Image.fromarray((mask_np * 255).astype(np.uint8), "L")
    canvas = Image.composite(new, old, mask)

    # 亮线
    line_np = np.exp(-(((proj - pos) / (26 * S)) ** 2)) * 0.9
    line = Image.new("RGBA", (CW, CH), (225, 246, 255, 255))
    line.putalpha(Image.fromarray((line_np * 255).astype(np.uint8), "L"))
    canvas.alpha_composite(line)
    return canvas


def shot_eye(t: float) -> Image.Image:
    """3.15–3.65 眼瞳共鸣：星点、四角星芒、光扫、亮度下降、静止。"""
    p = clamp01((t - 3.15) / 0.5)
    zoom = 1.50 + 0.05 * smooth(p)
    canvas = cover(STAGE_IMG, zoom, 0.48, 0.235).convert("RGBA")
    ex, ey = cover_point(STAGE_IMG, EYE_POINT[0], EYE_POINT[1], zoom, 0.48, 0.235)

    # 圆形遮罩外轻微虚化
    if t > 3.2:
        blurred = canvas.filter(ImageFilter.GaussianBlur(4 * S))
        yy, xx = np.mgrid[0:CH, 0:CW]
        r = np.sqrt((xx - ex) ** 2 + (yy - ey) ** 2)
        inner = 210 * S
        outer = 380 * S
        m = np.clip((r - inner) / (outer - inner), 0, 1)[..., None]
        arr = np.array(canvas, dtype=np.float32) * (1 - m) + np.array(blurred, dtype=np.float32) * m
        canvas = Image.fromarray(arr.astype(np.uint8), "RGBA")

    # 3.15 星点 → 3.28 四角星芒
    star_p = smooth(clamp01((t - 3.15) / 0.13))
    if star_p > 0:
        add_sprite(canvas, GLOW, ex, ey, 160 * S * star_p, 0.6 * star_p)
        add_sprite(canvas, STAR, ex, ey, 100 * S * star_p, 0.95 * star_p, rotate=t * 8)
        add_sprite(canvas, radial_sprite(96, (255, 255, 255)), ex, ey, 52 * S * star_p, 0.95 * star_p)
        arms = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        ad = ImageDraw.Draw(arms)
        arm = 105 * S * star_p
        ad.line([(ex - arm, ey), (ex + arm, ey)], fill=(238, 251, 255, 190), width=max(1, int(1.4 * S)))
        ad.line([(ex, ey - arm), (ex, ey + arm)], fill=(238, 251, 255, 190), width=max(1, int(1.4 * S)))
        canvas.alpha_composite(arms.filter(ImageFilter.GaussianBlur(0.8 * S)))
        canvas.alpha_composite(arms)

    # 3.38 极细光扫
    if 3.36 < t < 3.5:
        lp = smooth(clamp01((t - 3.36) / 0.14))
        yy, xx = np.mgrid[0:CH, 0:CW]
        angle = math.radians(-18)
        proj = xx * math.cos(angle) + yy * math.sin(angle)
        lo, hi = float(proj.min()), float(proj.max())
        pos = lo + lp * (hi - lo)
        band = np.exp(-(((proj - pos) / (18 * S)) ** 2)) * 0.35
        sweep = Image.new("RGBA", (CW, CH), (200, 240, 255, 255))
        sweep.putalpha(Image.fromarray((band * 255).astype(np.uint8), "L"))
        canvas.alpha_composite(sweep)

    # 3.48 亮度下降
    if t > 3.48:
        dim = 1.0 - 0.16 * smooth(clamp01((t - 3.48) / 0.07))
        arr = np.array(canvas.convert("RGB"), dtype=np.float32) * dim
        canvas = Image.fromarray(arr.astype(np.uint8), "RGB").convert("RGBA")

    return canvas


def shot_release(t: float) -> Image.Image:
    """3.65–4.15 星系释放：星芒扩大、径向模糊、星丝延伸。"""
    p = clamp01((t - 3.65) / 0.5)
    # 眼部画面作为底
    base = shot_eye(3.65).convert("RGB")
    ex, ey = cover_point(STAGE_IMG, EYE_POINT[0], EYE_POINT[1], 1.55, 0.48, 0.235)

    # 径向模糊（缩放模糊近似）
    blur_strength = 0.0
    if 3.72 < t < 4.05:
        blur_strength = 0.05 * math.sin(math.pi * clamp01((t - 3.72) / 0.33))
    if blur_strength > 0.002:
        arr = np.array(base)
        h, w = arr.shape[:2]
        acc = np.zeros_like(arr, dtype=np.float32)
        samples = 5
        for i in range(samples):
            scale = 1.0 + blur_strength * (i / (samples - 1))
            m = cv2.getRotationMatrix2D((ex, ey), 0, scale)
            warp = cv2.warpAffine(arr, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            acc += warp
        blurred = (acc / samples).astype(np.uint8)
        yy, xx = np.mgrid[0:h, 0:w]
        r = np.sqrt((xx - ex) ** 2 + (yy - ey) ** 2)
        keep = np.clip((r - 420 * S) / (420 * S), 0, 1)[..., None]
        arr = arr.astype(np.float32) * (1 - keep) + blurred.astype(np.float32) * keep
        base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")

    canvas = base.convert("RGBA")

    # 星芒扩大
    burst = smooth(clamp01((t - 3.65) / 0.12))
    fade = 1 - smooth(clamp01((t - 3.92) / 0.23))
    add_sprite(canvas, STAR, ex, ey, (60 + 180 * burst) * S, (0.6 * fade + 0.1) * burst, rotate=t * 10)
    add_sprite(canvas, GLOW, ex, ey, (90 + 160 * burst) * S, 0.25 * fade * burst)
    add_sprite(canvas, STAR_SOFT, CW * 0.12, CH * 0.18, 90 * S, 0.38 * fade * burst)
    add_sprite(canvas, STAR_SOFT, CW * 0.88, CH * 0.82, 80 * S, 0.3 * fade * burst)

    # 同心光环向外扩散
    for i in range(2):
        ring_p = clamp01((t - 3.68 - i * 0.06) / 0.26)
        if ring_p > 0:
            rr = (90 + 460 * ring_p) * S
            ring = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
            rd = ImageDraw.Draw(ring)
            rd.arc([ex - rr, ey - rr, ex + rr, ey + rr], 0, 360, fill=(180, 235, 255, int(95 * (1 - ring_p))), width=max(1, int(2.2 * S)))
            canvas.alpha_composite(ring.filter(ImageFilter.GaussianBlur(2.4 * S)))

    # 星丝向画面外延伸
    threads = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    td = ImageDraw.Draw(threads)
    for i in range(7):
        a = -math.pi * 0.5 + math.pi * i / 6
        start = (ex + math.cos(a) * 18 * S, ey + math.sin(a) * 18 * S)
        length = CW * (0.32 + 0.08 * ((i * 31) % 100) / 100)
        pts = bezier(
            start,
            (start[0] + math.cos(a + 0.55) * length * 0.4, start[1] + math.sin(a + 0.55) * length * 0.4),
            (start[0] + math.cos(a - 0.25) * length * 0.8, start[1] + math.sin(a - 0.25) * length * 0.8),
            (start[0] + math.cos(a) * length, start[1] + math.sin(a) * length),
            80,
        )
        prog = smooth(clamp01((t - 3.68 - i * 0.03) / 0.2))
        draw_thread(td, td, pts, prog, width=0.8 * S, alpha=0.45 * (1 - 0.3 * p), glow_width=4 * S)
    canvas.alpha_composite(threads.filter(ImageFilter.GaussianBlur(1.4 * S)))
    canvas.alpha_composite(threads)

    # 亮度峰值与回落
    if 3.68 < t < 4.0:
        flash = math.exp(-(((t - 3.78) / 0.09) ** 2)) * 0.2
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (210, 242, 255, int(255 * flash))))
    return canvas


def final_shot(t: float, zoom: float = 1.0) -> Image.Image:
    """最终构图：角色靠右，左侧留给文字，背景用同图虚化铺底。"""
    height = int(CH * zoom)
    width = int(RECRUIT_IMG.width * height / RECRUIT_IMG.height)
    image = RECRUIT_IMG.resize((width, height), Image.LANCZOS)

    scale = max(CW / RECRUIT_IMG.width, CH / RECRUIT_IMG.height)
    bg = RECRUIT_IMG.resize(
        (max(CW, int(RECRUIT_IMG.width * scale)), max(CH, int(RECRUIT_IMG.height * scale))),
        Image.LANCZOS,
    )
    left = (bg.width - CW) // 2
    top = (bg.height - CH) // 2
    bg = bg.crop((left, top, left + CW, top + CH))
    bg = bg.filter(ImageFilter.GaussianBlur(28 * S / 2))
    bg = Image.blend(bg, Image.new("RGB", (CW, CH), (3, 5, 12)), 0.75)
    canvas = bg.convert("RGBA")

    x = int(CW * 0.62 - width / 2)
    y = int((CH - height) / 2)

    image_rgba = image.convert("RGBA")
    from PIL import ImageEnhance

    image_rgba = ImageEnhance.Brightness(image_rgba).enhance(1.12)
    image_rgba = ImageEnhance.Contrast(image_rgba).enhance(1.1)
    fade_width = min(100 * S, width // 3)
    edge_mask = Image.new("L", (width, height), 255)
    md = ImageDraw.Draw(edge_mask)
    for i in range(fade_width):
        alpha = int(255 * i / fade_width)
        md.line([(i, 0), (i, height)], fill=alpha)
        md.line([(width - 1 - i, 0), (width - 1 - i, height)], fill=alpha)
    image_rgba.putalpha(edge_mask)
    canvas.alpha_composite(image_rgba, (x, y))
    add_sprite(canvas, GLOW, x + width * 0.5, y + height * 0.42, width * 1.35, 0.3)
    return canvas


def shot_gather(t: float) -> Image.Image:
    """4.15–4.65 星丝反向收束，组织出最终构图。"""
    p = smooth(clamp01((t - 4.15) / 0.5))
    canvas = final_shot(t, 1.02 - 0.02 * p)
    # 星丝从画面四周向角色位置回归
    threads = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    td = ImageDraw.Draw(threads)
    for i in range(8):
        a = math.tau * i / 8 + 0.1
        start = (CW * 0.62 + math.cos(a) * CW * 0.32, CH * 0.5 + math.sin(a) * CH * 0.42)
        end = (CW * 0.62, CH * 0.5)
        mx = (start[0] * 0.55 + end[0] * 0.45) + math.cos(a + math.pi / 2) * 90 * S
        my = (start[1] * 0.55 + end[1] * 0.45) + math.sin(a + math.pi / 2) * 90 * S
        pts = bezier(
            start,
            (start[0] * 0.72 + end[0] * 0.28, start[1] * 0.72 + end[1] * 0.28),
            (mx, my),
            end,
            80,
        )
        prog = smooth(clamp01((t - 4.15 - i * 0.012) / 0.22))
        fade = 1 - smooth(clamp01((t - 4.42) / 0.22))
        draw_thread(td, td, pts, prog, width=1.2 * S, alpha=0.45 * fade, glow_width=5 * S)
    canvas.alpha_composite(threads.filter(ImageFilter.GaussianBlur(1.0 * S)))
    canvas.alpha_composite(threads)
    return canvas


def shot_final(t: float) -> Image.Image:
    """4.65–5.40 定格 + 文字。"""
    p = clamp01((t - 4.65) / 0.75)
    canvas = final_shot(t, 1.0 + 0.01 * ease_out(p))

    # 左侧文字区轻微压暗，提升文字对比
    shade = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for i in range(70):
        a = int(75 * (1 - i / 70))
        sd.rectangle([0, 0, int(CW * 0.4) - i * 6, CH], fill=(2, 3, 8, a))
    canvas.alpha_composite(shade.filter(ImageFilter.GaussianBlur(12 * S)))

    ur_text = text_layer("UR", font(FONT_SERIF, 132 * S), None, ((255, 255, 255), (130, 200, 250)), (170, 228, 255, 180), 16 * S)
    label_text = text_layer("UR · 星灵", font(FONT_CN_BOLD, 17 * S), (190, 232, 255, 225))
    name_text = text_layer("星织", font(FONT_CN_BOLD, 58 * S), (250, 254, 255, 255), glow_color=(170, 225, 255, 150), glow_radius=10 * S)
    title_text = text_layer("星丝的编织者", font(FONT_CN_BOLD, 24 * S), (176, 226, 255, 245))
    quote1 = text_layer("她能让星星改变轨迹，", font(FONT_CN_BOLD, 17 * S), (214, 234, 250, 190))
    quote2 = text_layer("却不能替它决定终点。", font(FONT_CN_BOLD, 17 * S), (214, 234, 250, 190))

    # UR：遮罩显现 + 星芒扫过
    ur_p = smooth(clamp01((t - 4.65) / 0.26))
    if ur_p > 0:
        revealed = horizontal_reveal(ur_text, ur_p * 1.15, feather=50 * S)
        paste_alpha(canvas, revealed, 26 * S, 70 * S, 1.0)
        # 扫过星芒
        if 0.05 < ur_p < 0.95:
            sx = 26 * S + ur_text.width * ur_p
            add_sprite(canvas, STAR, sx, 70 * S + ur_text.height * 0.45, 60 * S, 0.6 * math.sin(math.pi * ur_p))

    # 星织：模糊到清晰
    name_p = smooth(clamp01((t - 4.8) / 0.2))
    if name_p > 0:
        blur_r = (1 - name_p) * 7 * S
        layer = blur_mix(name_text, blur_r)
        paste_alpha(canvas, layer, 58 * S, 262 * S, name_p)

    label_p = smooth(clamp01((t - 4.85) / 0.16))
    paste_alpha(canvas, label_text, 64 * S, 238 * S, label_p)

    title_p = smooth(clamp01((t - 5.02) / 0.2))
    if title_p > 0:
        paste_alpha(canvas, horizontal_reveal(title_text, title_p, feather=40 * S), 64 * S, 364 * S, 1.0)

    quote_p = smooth(clamp01((t - 5.15) / 0.2))
    paste_alpha(canvas, quote1, 64 * S, 406 * S, quote_p)
    paste_alpha(canvas, quote2, 64 * S, 432 * S, smooth(clamp01((t - 5.22) / 0.18)))

    return bloom(canvas).convert("RGBA")


def render_frame(t: float) -> Image.Image:
    if t < 1.35:
        canvas = shot_gate(t)
    elif t < 2.05:
        canvas = shot_full(t)
    elif t < 2.55:
        canvas = shot_touch(t)
    elif t < 3.15:
        canvas = shot_to_eye(t)
    elif t < 3.65:
        canvas = shot_eye(t)
    elif t < 4.15:
        canvas = shot_release(t)
    elif t < 4.65:
        canvas = shot_gather(t)
    else:
        canvas = shot_final(t)

    canvas = canvas.convert("RGBA")
    # 全片粒子
    canvas.alpha_composite(starfield(t, 0.35, 0.25))
    canvas.alpha_composite(VIGNETTE)
    canvas.alpha_composite(LETTERBOX)
    return canvas.convert("RGB").resize((W, H), Image.LANCZOS)


def preview(times: list[float]) -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for t in times:
        img = render_frame(t)
        path = PREVIEW_DIR / f"v2-{t:05.2f}.jpg"
        img.save(path, quality=90)
        print(path)


def main() -> None:
    if "--preview" in sys.argv:
        idx = sys.argv.index("--preview")
        times = [float(x) for x in sys.argv[idx + 1].split(",")]
        preview(times)
        return

    OUT.parent.mkdir(parents=True, exist_ok=True)
    container = av.open(str(OUT), "w", format="webm")
    stream = container.add_stream("libvpx-vp9", rate=FPS)
    stream.width = W
    stream.height = H
    stream.pix_fmt = "yuv420p"
    stream.time_base = Fraction(1, FPS)
    stream.options = {"crf": "30", "b:v": "0", "deadline": "good", "cpu-used": "2"}

    for index in range(FRAMES):
        t = index / FPS
        frame = av.VideoFrame.from_image(render_frame(t))
        frame.pts = index
        frame.time_base = Fraction(1, FPS)
        for packet in stream.encode(frame):
            container.mux(packet)
        if index % 30 == 0:
            print(f"frame {index}/{FRAMES}")

    for packet in stream.encode(None):
        container.mux(packet)
    container.close()
    print(f"{OUT.name} {round(OUT.stat().st_size / 1024 / 1024, 2)}MB")


if __name__ == "__main__":
    main()
