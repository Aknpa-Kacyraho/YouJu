"""星织 UR 招募动画 v4：原神式祈愿演出。

结构：
- 0.00–0.55 星核从星空深处飞来（速度线、拖尾）
- 0.55–0.95 光爆、裂开（白色不规则爆炸 + 放射光刃）
- 0.95–1.75 星织剪影从爆光中出现（黑色剪影 + 冰蓝放射光刃 + 花瓣/星尘）
- 1.75–2.65 剪影上色（径向遮罩，光效从白过渡到冰蓝）
- 2.65–3.55 角色小幅右移到最终位置，左侧 UR / 星织 / 星灵 / 称号依次出现
- 3.55–5.40 最终构图、核心句、余韵

输出：art-src/ur/hoshiori-recruit-v4.webm
调试：python render-ur-movie-v4.py --preview 0.3,0.7,1.2,2.2,3.0,5.3
"""

from __future__ import annotations

import math
import sys
from fractions import Fraction
from pathlib import Path

import av
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
RECRUIT = ROOT / "public" / "art" / "ur" / "hoshiori-recruit-key.webp"
ALPHA = ROOT / "art-src" / "ur" / "hoshiori-silhouette-alpha.png"
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-v4.webm"
PREVIEW_DIR = ROOT / "art-src" / "ur" / "v4-preview"

W, H = 960, 540
S = 2
CW, CH = W * S, H * S
FPS = 30
DURATION = 5.4
FRAMES = int(FPS * DURATION)

FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_CN_BOLD = "C:/Windows/Fonts/msyhbd.ttc"

ICE = (196, 232, 255)
ICE_BRIGHT = (238, 250, 255)
ICE_DEEP = (86, 150, 210)


def clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def smooth(v: float) -> float:
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def ease_out(v: float) -> float:
    v = clamp01(v)
    return 1 - (1 - v) ** 3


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
GLOW = radial_sprite(256, ICE, falloff=2.4)
WHITE_GLOW = radial_sprite(128, (255, 255, 255), falloff=2.0)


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


def paste_alpha(canvas: Image.Image, layer: Image.Image, x: float, y: float, alpha: float = 1.0):
    if alpha <= 0.002:
        return
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(x), int(y)))


def horizontal_reveal(layer: Image.Image, progress: float, feather: float = 90.0) -> Image.Image:
    w, h = layer.size
    p = clamp01(progress)
    edge = -feather + p * (w + feather * 2)
    xx = np.arange(w)[None, :]
    alpha = np.clip((edge - xx) / feather, 0, 1)
    mask = Image.fromarray((alpha * 255).astype(np.uint8), "L").resize((w, h))
    out = layer.copy()
    out.putalpha(Image.composite(out.getchannel("A"), Image.new("L", (w, h), 0), mask))
    return out


# ---------------------------------------------------------------- 素材

RECRUIT_IMG = Image.open(RECRUIT).convert("RGB")
ALPHA_IMG = Image.open(ALPHA).convert("L")
alpha_arr = np.array(ALPHA_IMG).copy()
alpha_arr[:, 830:] = 0
fade = np.clip((830 - np.arange(alpha_arr.shape[1])) / 50.0, 0, 1)
alpha_arr = (alpha_arr.astype(np.float32) * fade[None, :]).astype(np.uint8)
ys, xs = np.where(alpha_arr > 0)
pad = 44
x0 = max(0, int(xs.min()) - pad)
y0 = max(0, int(ys.min()) - pad)
x1 = min(alpha_arr.shape[1], int(xs.max()) + 1 + pad)
y1 = min(alpha_arr.shape[0], int(ys.max()) + 1 + pad)
BBOX = (x0, y0, x1, y1)
ALPHA_IMG = Image.fromarray(alpha_arr, "L")

CHAR_RGB = RECRUIT_IMG.crop(BBOX)
CHAR_ALPHA = ALPHA_IMG.crop(BBOX)
CHAR_RGBA = CHAR_RGB.convert("RGBA")
CHAR_RGBA.putalpha(CHAR_ALPHA)
CHAR_W, CHAR_H = CHAR_RGBA.size

rng = np.random.default_rng(20261213)


# ---------------------------------------------------------------- 程序化特效

def make_core() -> Image.Image:
    """黑色星核：多面体 + 冰蓝边缘光。"""
    size = 320
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx, cy = size / 2, size / 2
    r = size * 0.32
    points = []
    for i in range(7):
        a = -math.pi / 2 + i * math.tau / 7
        rr = r * (0.8 + 0.2 * ((i * 37) % 10) / 10)
        points.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.polygon(points, fill=(5, 7, 16, 255))
    d.line(points + [points[0]], fill=(140, 210, 255, 220), width=3)
    glow = img.filter(ImageFilter.GaussianBlur(10))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.alpha_composite(glow)
    out.alpha_composite(img)
    add_sprite(out, GLOW, cx, cy, size * 0.55, 0.22)
    return out


CORE = make_core()


def make_burst(seed: int, size: int = 512) -> Image.Image:
    """白色不规则爆炸形。"""
    rngb = np.random.default_rng(seed)
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cx = cy = size / 2
    points = []
    n = 40
    for i in range(n):
        a = i * math.tau / n
        rr = size * 0.48 * (0.55 + 0.45 * rngb.random())
        points.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr))
    d.polygon(points, fill=(255, 255, 255, 255))
    glow = img.filter(ImageFilter.GaussianBlur(18))
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.alpha_composite(glow)
    out.alpha_composite(img)
    return out


BURSTS = [make_burst(1), make_burst(2), make_burst(3)]


def rays_layer(t: float, alpha: float, color: tuple[int, int, int], warm: float = 0.0) -> Image.Image:
    """从中心向外的放射光刃。"""
    if alpha <= 0.01:
        return Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = CW / 2, CH / 2
    n = 36
    for i in range(n):
        a = i * math.tau / n + math.sin(t * 0.6 + i) * 0.02
        length = (CH * 0.65 + CH * 0.5 * ((i * 53) % 100) / 100) * (0.7 + 0.3 * math.sin(t * 3 + i))
        width = (8.0 + (i % 4) * 3.0) * S
        tip = (cx + math.cos(a) * length, cy + math.sin(a) * length)
        left = (cx + math.cos(a + 0.03) * length * 0.2, cy + math.sin(a + 0.03) * length * 0.2)
        right = (cx + math.cos(a - 0.03) * length * 0.2, cy + math.sin(a - 0.03) * length * 0.2)
        col = (
            int(color[0] * (1 - warm) + 255 * warm),
            int(color[1] * (1 - warm) + 238 * warm),
            int(color[2] * (1 - warm) + 200 * warm),
            int(200 * alpha),
        )
        d.polygon([left, tip, right], fill=col)
    return layer.filter(ImageFilter.GaussianBlur(1.8 * S))


def petal_layer(t: float, alpha: float) -> Image.Image:
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = CW * 0.5, CH * 0.52
    for i in range(36):
        a = math.tau * i / 36 + t * 0.25 + (i % 5) * 0.1
        r = (CH * 0.22 + CH * 0.32 * ((i * 29) % 100) / 100) * (0.85 + 0.15 * math.sin(t * 1.8 + i))
        x = cx + math.cos(a) * r
        y = cy + math.sin(a) * r * 0.8
        s = (3.2 + (i % 4) * 1.8) * S
        tw = 0.4 + 0.6 * (0.5 + 0.5 * math.sin(t * 2.4 + i * 1.3))
        if i % 3 == 0:
            d.ellipse([x - s * 0.6, y - s, x + s * 0.6, y + s], fill=(210, 240, 255, int(150 * tw * alpha)))
        else:
            d.polygon([(x, y - s), (x + s * 0.5, y), (x, y + s), (x - s * 0.5, y)], fill=(180, 225, 255, int(130 * tw * alpha)))
    return layer


# ---------------------------------------------------------------- 背景

def build_background() -> Image.Image:
    yy, xx = np.mgrid[0:CH, 0:CW]
    base = np.zeros((CH, CW, 3), dtype=np.float32)
    cx, cy = CW * 0.5, CH * 0.5
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (CW * 0.6)
    glow = np.exp(-(r * 1.7) ** 2)
    base[..., 0] = 3 + 10 * glow
    base[..., 1] = 5 + 18 * glow
    base[..., 2] = 12 + 42 * glow

    # 右上行星
    px, py, pr = CW * 0.88, CH * 0.08, CH * 0.5
    dist = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
    inside = dist < pr
    edge = np.exp(-((dist - pr) / (7 * S)) ** 2)
    planet_t = np.clip((dist / pr), 0, 1)
    base[..., 0] += inside * (10 + 20 * planet_t)
    base[..., 1] += inside * (26 + 40 * planet_t)
    base[..., 2] += inside * (52 + 70 * planet_t)
    base[..., 0] += edge * 35
    base[..., 1] += edge * 65
    base[..., 2] += edge * 110

    canvas = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    nebula = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    nd = ImageDraw.Draw(nebula)
    for i in range(6):
        ex = CW * (0.2 + 0.12 * i)
        ey = CH * (0.3 + 0.08 * (i % 3))
        ew, eh = CW * 0.2, CH * 0.16
        nd.ellipse([ex - ew, ey - eh, ex + ew, ey + eh], fill=(40, 80, 150, 16))
    canvas.alpha_composite(nebula.filter(ImageFilter.GaussianBlur(42 * S)))
    return canvas.convert("RGB")


BG_BASE = build_background()

STAR_RNG = np.random.default_rng(20261214)
BG_STARS = [
    (
        STAR_RNG.uniform(0, CW),
        STAR_RNG.uniform(0, CH),
        STAR_RNG.uniform(0, math.tau),
        STAR_RNG.uniform(1.0, 3.2) * S * 0.55,
        STAR_RNG.uniform(0.2, 0.6),
    )
    for _ in range(160)
]


def background(t: float, brightness: float) -> Image.Image:
    bg = ImageEnhance.Brightness(BG_BASE).enhance(brightness).convert("RGBA")
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for x0, y, phase, size, speed in BG_STARS:
        x = (x0 + t * speed * 40 * S) % CW
        tw = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(t * 2.0 + phase))
        d.ellipse([x - size, y - size, x + size, y + size], fill=(210, 232, 255, int(110 * tw)))
    bg.alpha_composite(layer)
    return bg


# ---------------------------------------------------------------- 人物

def rim_layer(size: tuple[int, int], alpha: Image.Image, strength: float) -> Image.Image:
    a = np.array(alpha, dtype=np.uint8)
    k_inner = np.ones((7, 7), np.uint8)
    k_outer = np.ones((31, 31), np.uint8)
    inner = cv2.subtract(cv2.dilate(a, k_inner), a)
    outer = cv2.subtract(cv2.dilate(a, k_outer), a)
    outer = cv2.GaussianBlur(outer, (0, 0), 10)
    rim = Image.new("RGBA", size, (0, 0, 0, 0))
    inner_img = Image.new("RGBA", size, (226, 246, 255, 255))
    inner_img.putalpha(Image.fromarray((inner * 0.7 * strength).astype(np.uint8), "L"))
    outer_img = Image.new("RGBA", size, (130, 205, 255, 255))
    outer_img.putalpha(Image.fromarray((outer * 0.4 * strength).astype(np.uint8), "L"))
    rim.alpha_composite(outer_img)
    rim.alpha_composite(inner_img)
    return rim


def character_params(t: float) -> tuple[float, float]:
    """返回 (中心 x, 缩放)。"""
    if t < 2.65:
        return 480.0 * S, 1.0
    p = clamp01((t - 2.65) / 0.55)
    cx = 480.0 * S + 140.0 * S * ease_out(p)
    zoom = 1.0 + 0.015 * math.sin(math.pi * min(p, 1.0))
    return cx, zoom


def character_layer(t: float) -> tuple[Image.Image, int, int]:
    cx, zoom = character_params(t)
    h = int(500 * zoom * S)
    w = int(h * CHAR_W / CHAR_H)
    char = CHAR_RGBA.resize((w, h), Image.LANCZOS)
    alpha = char.getchannel("A")

    px = max(8, int(30 * S))
    edge = np.ones((h, w), dtype=np.float32)
    ramp = np.linspace(0.0, 1.0, px)
    edge[:px, :] *= ramp[:, None]
    edge[-px:, :] *= ramp[::-1, None]
    edge[:, :px] *= ramp[None, :]
    edge[:, -px:] *= ramp[::-1][None, :]
    edge_img = Image.fromarray((edge * 255).astype(np.uint8), "L")
    alpha = Image.composite(alpha, Image.new("L", (w, h), 0), edge_img)
    char.putalpha(alpha)

    # 剪影 → 彩色
    reveal = smooth(clamp01((t - 1.75) / 0.9))
    if reveal < 0.999:
        sil = Image.new("RGBA", char.size, (5, 7, 16, 255))
        sil.putalpha(alpha)
        if reveal > 0.001:
            # 径向上色遮罩：从中心向外
            yy, xx = np.mgrid[0:h, 0:w]
            dist = np.sqrt((xx - w * 0.5) ** 2 + (yy - h * 0.45) ** 2)
            radius = reveal * (max(w, h) * 0.9)
            feather = 110 * S
            m = np.clip((radius - dist) / feather, 0, 1)
            m = m * m * (3 - 2 * m)
            arr_sil = np.array(sil, dtype=np.float32)
            arr_col = np.array(char, dtype=np.float32)
            arr = arr_sil * (1 - m[..., None]) + arr_col * m[..., None]
            layer = Image.fromarray(arr.astype(np.uint8), "RGBA")
            layer.putalpha(alpha)
        else:
            layer = sil
    else:
        layer = char.copy()

    rim_strength = (1.0 - reveal) * 0.2
    if rim_strength > 0.05:
        layer = Image.alpha_composite(layer, rim_layer((w, h), alpha, rim_strength))

    x = int(cx - w / 2)
    y = int(CH * 0.99 - h)
    return layer, x, y


# ---------------------------------------------------------------- 文字

UR_TEXT = text_layer("UR", font(FONT_SERIF, 132 * S), None, ((255, 255, 255), (130, 200, 250)), (170, 228, 255, 180), 16 * S)
LABEL_TEXT = text_layer("UR · 星灵", font(FONT_CN_BOLD, 17 * S), (190, 232, 255, 225))
NAME_TEXT = text_layer("星织", font(FONT_CN_BOLD, 58 * S), (250, 254, 255, 255), glow_color=(170, 225, 255, 150), glow_radius=10 * S)
TITLE_TEXT = text_layer("星丝的编织者", font(FONT_CN_BOLD, 24 * S), (176, 226, 255, 245))
QUOTE1 = text_layer("她能让星星改变轨迹，", font(FONT_CN_BOLD, 17 * S), (214, 234, 250, 190))
QUOTE2 = text_layer("却不能替它决定终点。", font(FONT_CN_BOLD, 17 * S), (214, 234, 250, 190))

SHADE = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
sd = ImageDraw.Draw(SHADE)
for i in range(80):
    a = int(70 * (1 - i / 80))
    sd.rectangle([0, 0, int(CW * 0.44) - i * 6, CH], fill=(2, 3, 8, a))
SHADE = SHADE.filter(ImageFilter.GaussianBlur(14 * S))


def render_text(canvas: Image.Image, t: float) -> None:
    shade_p = smooth(clamp01((t - 2.65) / 0.4))
    if shade_p > 0:
        layer = SHADE.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * shade_p)))
        canvas.alpha_composite(layer)

    ur_p = smooth(clamp01((t - 2.75) / 0.18))
    if ur_p > 0:
        x = (80 + 20 * ur_p) * S
        paste_alpha(canvas, UR_TEXT, x, 95 * S, ur_p)
        if 0.05 < ur_p < 0.95:
            add_sprite(canvas, STAR, x + UR_TEXT.width * 0.5, 95 * S + UR_TEXT.height * 0.45, 70 * S, 0.4 * math.sin(math.pi * ur_p))

    name_p = smooth(clamp01((t - 2.95) / 0.25))
    if name_p > 0:
        paste_alpha(canvas, horizontal_reveal(NAME_TEXT, name_p, feather=50 * S), 58 * S, 245 * S, 1.0)

    label_p = smooth(clamp01((t - 3.15) / 0.16))
    paste_alpha(canvas, LABEL_TEXT, 64 * S, 318 * S, label_p)

    title_p = smooth(clamp01((t - 3.45) / 0.3))
    if title_p > 0:
        paste_alpha(canvas, horizontal_reveal(TITLE_TEXT, title_p, feather=40 * S), 64 * S, 368 * S, 1.0)
        canvas.alpha_composite(
            Image.new("RGBA", (int(120 * S * title_p), max(1, S)), (160, 220, 255, int(80 * title_p))),
            (64 * S, int(410 * S)),
        )

    quote_p = smooth(clamp01((t - 4.2) / 0.4))
    if quote_p > 0:
        blur_r = (1 - quote_p) * 4 * S
        q1 = QUOTE1.filter(ImageFilter.GaussianBlur(blur_r)) if blur_r > 0.5 else QUOTE1
        q2 = QUOTE2.filter(ImageFilter.GaussianBlur(blur_r)) if blur_r > 0.5 else QUOTE2
        paste_alpha(canvas, q1, 64 * S, 432 * S, quote_p)
        paste_alpha(canvas, q2, 64 * S, 458 * S, quote_p)


# ---------------------------------------------------------------- 全局

VIGNETTE = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
vy, vx = np.mgrid[0:CH, 0:CW]
edge = 420.0 * S
dx = np.minimum(vx, CW - 1 - vx) / edge
dy = np.minimum(vy, CH - 1 - vy) / edge
vd = np.clip(np.minimum(dx, dy), 0, 1)
VIGNETTE.putalpha(Image.fromarray(((1 - vd) ** 2 * 150).astype(np.uint8), "L"))

LETTERBOX = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
ld = ImageDraw.Draw(LETTERBOX)
ld.rectangle([0, 0, CW, 26 * S], fill=(0, 0, 0, 235))
ld.rectangle([0, CH - 26 * S, CW, CH], fill=(0, 0, 0, 235))


def render_frame(t: float) -> Image.Image:
    # 背景亮度：剪影阶段压暗，最终亮起
    if t < 0.55:
        brightness = 0.25 + 0.15 * smooth(t / 0.55)
    elif t < 1.05:
        brightness = 0.02
    elif t < 1.75:
        brightness = 0.2
    elif t < 2.65:
        brightness = 0.2 + 0.62 * smooth((t - 1.75) / 0.9)
    else:
        brightness = 0.92
    canvas = background(t, brightness)

    # 0.00–0.55 星核飞来
    if t < 0.62:
        p = smooth(clamp01(t / 0.5))
        cy = CH * (0.38 + 0.08 * p)
        size = (100 + 380 * p) * S
        add_sprite(canvas, CORE, CW / 2, cy, size, 0.95)
        # 速度线
        speed = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        sdraw = ImageDraw.Draw(speed)
        for i in range(26):
            a = math.tau * i / 26 + 0.2
            r0 = (80 + 100 * p) * S
            r1 = r0 + (260 + 420 * p) * S
            x0 = CW / 2 + math.cos(a) * r0
            y0 = cy + math.sin(a) * r0
            x1 = CW / 2 + math.cos(a) * r1
            y1 = cy + math.sin(a) * r1
            sdraw.line([(x0, y0), (x1, y1)], fill=(190, 230, 255, int(110 * p)), width=max(1, int(2 * S)))
        canvas.alpha_composite(speed.filter(ImageFilter.GaussianBlur(1.4 * S)))

    # 0.55–1.05 光爆
    if 0.55 <= t < 1.1:
        bp = clamp01((t - 0.55) / 0.5)
        if t < 0.78:
            flash = smooth((t - 0.55) / 0.1)
        else:
            flash = 1 - smooth((t - 0.78) / 0.22)
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (255, 255, 255, int(255 * flash))))
        add_sprite(canvas, WHITE_GLOW, CW / 2, CH / 2, (700 + 700 * bp) * S, 0.95 * flash)
        add_sprite(canvas, BURSTS[0], CW / 2, CH / 2, (300 + 950 * bp) * S, 0.95 * (1 - bp * 0.3))

    # 0.95–2.65 剪影 / 上色
    if t >= 0.95:
        appear = smooth(clamp01((t - 0.95) / 0.2))
        reveal = smooth(clamp01((t - 1.75) / 0.9))

        # 放射光刃：剪影阶段最强，最终保留少量环绕
        ray_alpha = (1 - reveal * 0.55) * appear
        if t >= 2.65:
            ray_alpha = 0.55 * (1 - 0.45 * smooth(clamp01((t - 3.3) / 1.4)))
        warm = 0.15 * (1 - reveal)
        canvas.alpha_composite(rays_layer(t, ray_alpha, (185, 228, 255), warm))
        # 剪影/角色背后的冰蓝空间光
        add_sprite(canvas, GLOW, CW / 2, CH * 0.52, 1500 * S, 0.16 * appear + 0.08 * reveal)

        # 花瓣
        canvas.alpha_composite(petal_layer(t, 0.9 * appear + 0.45 * (1 - appear)))

        # 角色背后的冰蓝光晕
        add_sprite(canvas, GLOW, CW * 0.6, CH * 0.5, 760 * S, 0.1 + 0.16 * reveal)

        layer, x, y = character_layer(t)
        if appear < 0.999:
            layer = layer.copy()
            layer.putalpha(layer.getchannel("A").point(lambda v: int(v * appear)))
        canvas.alpha_composite(layer, (x, y))

        # 剪影边缘的高光脉冲
        if t < 1.75:
            pulse = 0.5 + 0.5 * math.sin(t * 5)
            add_sprite(canvas, GLOW, CW / 2, CH * 0.55, 600 * S, 0.08 * appear * pulse)

    # 4.65 后最终光效余韵
    if t >= 2.65:
        ring = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
        rd = ImageDraw.Draw(ring)
        for i in range(2):
            rr = (320 + i * 90) * S
            rd.arc([CW / 2 - rr, CH / 2 - rr * 0.4, CW / 2 + rr, CH / 2 + rr * 0.4], 20 + t * 6, 200 + t * 6, fill=(140, 210, 255, 55), width=2 * S)
        canvas.alpha_composite(ring.filter(ImageFilter.GaussianBlur(2 * S)))

    render_text(canvas, t)

    canvas.alpha_composite(VIGNETTE)
    canvas.alpha_composite(LETTERBOX)
    return canvas.convert("RGB").resize((W, H), Image.LANCZOS)


def preview(times: list[float]) -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for t in times:
        img = render_frame(t)
        path = PREVIEW_DIR / f"v4-{t:05.2f}.jpg"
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
