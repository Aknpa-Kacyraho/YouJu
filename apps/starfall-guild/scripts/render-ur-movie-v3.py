"""星织 UR 招募动画 v3：黑色剪影 → 光扫上色 → 角色右移 → 左侧名字。

结构来自原神式招募演出：
- 0.00–1.45 纯黑剪影（轮廓光、内部少量星点、镜头推进）
- 1.45–2.45 纵向光扫上色（剪影与彩色立绘按遮罩混合）
- 2.45–3.55 角色右移，左侧 UR / 星织 / 称号依次出现
- 3.55–5.40 最终构图与核心句

输出：art-src/ur/hoshiori-recruit-v3.webm
调试：python render-ur-movie-v3.py --preview 0.2,0.8,1.3,1.7,2.4,3.0,3.6,4.5,5.3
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
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-v3.webm"
PREVIEW_DIR = ROOT / "art-src" / "ur" / "v3-preview"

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

RARITY = {
    "UR": {
        "outline_width": 2.5,
        "outline_blur": 10.0,
        "inner_stars": 14,
        "rings": 3,
        "particles": 40,
        "camera_zoom": 1.04,
        "reveal_width": 150.0,
        "reveal_glow": 0.4,
        "reveal_duration": 0.95,
        "silhouette_duration": 1.45,
        "slide_distance": 170.0,
        "rim_peak": 1.0,
    },
    "SSR": {
        "outline_width": 1.8,
        "outline_blur": 6.0,
        "inner_stars": 6,
        "rings": 1,
        "particles": 24,
        "camera_zoom": 1.025,
        "reveal_width": 110.0,
        "reveal_glow": 0.38,
        "reveal_duration": 0.85,
        "silhouette_duration": 1.35,
        "slide_distance": 150.0,
        "rim_peak": 0.7,
    },
    "SR": {
        "outline_width": 1.0,
        "outline_blur": 3.0,
        "inner_stars": 2,
        "rings": 0,
        "particles": 12,
        "camera_zoom": 1.015,
        "reveal_width": 70.0,
        "reveal_glow": 0.2,
        "reveal_duration": 0.7,
        "silhouette_duration": 1.2,
        "slide_distance": 130.0,
        "rim_peak": 0.45,
    },
}


def clamp01(v: float) -> float:
    return max(0.0, min(1.0, v))


def smooth(v: float) -> float:
    v = clamp01(v)
    return v * v * (3 - 2 * v)


def ease_out(v: float) -> float:
    v = clamp01(v)
    return 1 - (1 - v) ** 3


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


def paste_alpha(canvas: Image.Image, layer: Image.Image, x: float, y: float, alpha: float = 1.0, offset_y: float = 0.0):
    if alpha <= 0.002:
        return
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(x), int(y + offset_y)))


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
# 去掉右侧过长的星丝，避免人物主体在 bbox 内偏左
alpha_arr = np.array(ALPHA_IMG).copy()
alpha_arr[:, 830:] = 0
# 右侧星丝渐隐，避免切面硬边
fade = np.clip((830 - np.arange(alpha_arr.shape[1])) / 50.0, 0, 1)
alpha_arr = (alpha_arr.astype(np.float32) * fade[None, :]).astype(np.uint8)
ys, xs = np.where(alpha_arr > 0)
# 向外留透明 padding，避免人物贴边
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

# 预生成剪影内部星点（归一化坐标，限制在人物区域内）
rng = np.random.default_rng(20261213)
alpha_arr = np.array(CHAR_ALPHA)
ys, xs = np.where(alpha_arr > 180)
STAR_POINTS = []
for _ in range(60):
    idx = rng.integers(0, len(xs))
    STAR_POINTS.append((xs[idx] / CHAR_W, ys[idx] / CHAR_H))
STAR_POINTS = STAR_POINTS[:24]


def build_background() -> Image.Image:
    """深蓝星空 + 右上行星弧 + 星云 + 星轨。"""
    yy, xx = np.mgrid[0:CH, 0:CW]
    base = np.zeros((CH, CW, 3), dtype=np.float32)
    # 深蓝径向渐变
    cx, cy = CW * 0.68, CH * 0.32
    r = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / (CW * 0.66)
    glow = np.exp(-(r * 1.6) ** 2)
    base[..., 0] = 3 + 10 * glow
    base[..., 1] = 6 + 20 * glow
    base[..., 2] = 15 + 48 * glow

    # 星云带
    band = np.exp(-((yy - CH * 0.45 + (xx - CW * 0.4) * 0.16) ** 2) / (2 * (CH * 0.18) ** 2))
    base[..., 2] += band * 22
    base[..., 1] += band * 8

    # 右上行星
    px, py, pr = CW * 0.9, CH * 0.06, CH * 0.5
    dist = np.sqrt((xx - px) ** 2 + (yy - py) ** 2)
    inside = dist < pr
    edge = np.exp(-((dist - pr) / (7 * S)) ** 2)
    planet_t = np.clip((dist / pr), 0, 1)
    base[..., 0] += inside * (12 + 26 * planet_t)
    base[..., 1] += inside * (30 + 46 * planet_t)
    base[..., 2] += inside * (58 + 76 * planet_t)
    base[..., 0] += edge * 40
    base[..., 1] += edge * 70
    base[..., 2] += edge * 130

    canvas = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    # 星云柔光
    nebula = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    nd = ImageDraw.Draw(nebula)
    for i in range(5):
        ex = CW * (0.18 + 0.16 * i)
        ey = CH * (0.28 + 0.1 * (i % 3))
        ew, eh = CW * 0.22, CH * 0.18
        nd.ellipse([ex - ew, ey - eh, ex + ew, ey + eh], fill=(40, 80, 150, 18))
    nebula = nebula.filter(ImageFilter.GaussianBlur(40 * S))
    canvas.alpha_composite(nebula)

    # 星轨弧线
    rails = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    rd = ImageDraw.Draw(rails)
    for i, (rr, rot, alpha) in enumerate([(CW * 0.52, 15, 28), (CW * 0.72, 140, 20), (CW * 0.9, 260, 14)]):
        box = [CW * 0.5 - rr, CH * 0.5 - rr * 0.38, CW * 0.5 + rr, CH * 0.5 + rr * 0.38]
        rd.arc(box, start=rot, end=rot + 210, fill=(120, 190, 245, alpha), width=2 * S)
    canvas.alpha_composite(rails.filter(ImageFilter.GaussianBlur(1.5 * S)))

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
    for _ in range(170)
]


def background(t: float, reveal: float) -> Image.Image:
    brightness = 0.22 + 0.78 * reveal
    bg = ImageEnhance.Brightness(BG_BASE).enhance(brightness).convert("RGBA")
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for x0, y, phase, size, speed in BG_STARS:
        x = (x0 + t * speed * 40 * S) % CW
        tw = 0.35 + 0.65 * (0.5 + 0.5 * math.sin(t * 2.0 + phase))
        draw.ellipse([x - size, y - size, x + size, y + size], fill=(210, 232, 255, int(120 * tw * (0.4 + 0.6 * reveal))))
    bg.alpha_composite(layer)
    return bg


def rim_layer(size: tuple[int, int], alpha: Image.Image, cfg: dict, strength: float) -> Image.Image:
    a = np.array(alpha, dtype=np.uint8)
    k_inner = np.ones((max(3, int(cfg["outline_width"] * S * 2 + 1)),) * 2, np.uint8)
    k_outer = np.ones((max(7, int(cfg["outline_width"] * S * 6 + 1)),) * 2, np.uint8)
    inner = cv2.subtract(cv2.dilate(a, k_inner), a)
    outer = cv2.subtract(cv2.dilate(a, k_outer), a)
    outer = cv2.GaussianBlur(outer, (0, 0), max(1.0, cfg["outline_blur"] * S * 0.5))

    rim = Image.new("RGBA", size, (0, 0, 0, 0))
    inner_img = Image.new("RGBA", size, (226, 246, 255, 255))
    inner_img.putalpha(Image.fromarray((inner * 0.8 * strength).astype(np.uint8), "L"))
    outer_img = Image.new("RGBA", size, (120, 200, 250, 255))
    outer_img.putalpha(Image.fromarray((outer * 0.45 * strength).astype(np.uint8), "L"))
    rim.alpha_composite(outer_img)
    rim.alpha_composite(inner_img)
    return rim


def inner_star_layer(size: tuple[int, int], cfg: dict, t: float, strength: float) -> Image.Image:
    w, h = size
    layer = Image.new("RGBA", size, (0, 0, 0, 0))
    for i, (u, v) in enumerate(STAR_POINTS[: cfg["inner_stars"]]):
        x = u * w
        y = v * h
        tw = 0.4 + 0.6 * (0.5 + 0.5 * math.sin(t * 2.6 + i * 1.7))
        s = (1.2 + (i % 3) * 0.7) * S
        d = ImageDraw.Draw(layer)
        d.ellipse([x - s, y - s, x + s, y + s], fill=(190, 230, 255, int(150 * tw * strength)))
    return layer


def character_params(t: float, cfg: dict) -> tuple[float, float]:
    """返回 (中心 x, 缩放)。"""
    if t < 2.45:
        zoom = cfg["camera_zoom"] - (cfg["camera_zoom"] - 1.0) * ease_out(clamp01(t / 1.45))
        return 480.0 * S, zoom
    p = clamp01((t - 2.45) / 0.9)
    cx = 480.0 * S + cfg["slide_distance"] * S * ease_out(p)
    zoom = 1.0 + 0.015 * math.sin(math.pi * min(p, 1.0))
    return cx, zoom


def character_layer(t: float, cfg: dict) -> tuple[Image.Image, int, int]:
    cx, zoom = character_params(t, cfg)
    h = int(480 * zoom * S)
    w = int(h * CHAR_W / CHAR_H)
    char = CHAR_RGBA.resize((w, h), Image.LANCZOS)
    alpha = char.getchannel("A")

    # bbox 边缘羽化，避免人物层出现硬切边和背景残片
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

    reveal = smooth(clamp01((t - 1.45) / cfg["reveal_duration"]))
    if reveal < 0.999:
        sil = Image.new("RGBA", char.size, (5, 7, 16, 255))
        sil.putalpha(alpha)
        sweep = cfg["reveal_width"] * S
        half = reveal * (w * 0.5 + sweep)
        xx = np.arange(w, dtype=np.float32)[None, :]
        dist = np.abs(xx - w / 2)
        raw = np.clip((half - dist) / sweep, 0, 1)
        mask = raw * raw * (3 - 2 * raw)
        arr_sil = np.array(sil, dtype=np.float32)
        arr_col = np.array(char, dtype=np.float32)
        arr = arr_sil * (1 - mask[..., None]) + arr_col * mask[..., None]

        sigma = max(6.0, sweep * 0.14)
        glow = np.exp(-((dist - half) ** 2) / (2 * sigma**2)) * cfg["reveal_glow"] * 255 * smooth(clamp01(reveal * 3))
        arr[..., 0] = np.clip(arr[..., 0] + glow * 0.75, 0, 255)
        arr[..., 1] = np.clip(arr[..., 1] + glow * 0.95, 0, 255)
        arr[..., 2] = np.clip(arr[..., 2] + glow, 0, 255)
        layer = Image.fromarray(arr.astype(np.uint8), "RGBA")
        layer.putalpha(alpha)
    else:
        layer = char.copy()

    # 轮廓光：剪影阶段强，揭晓后逐渐退掉
    rim_strength = ((1.0 - reveal) ** 1.5) * cfg["rim_peak"]
    if rim_strength > 0.05:
        layer = Image.alpha_composite(layer, rim_layer((w, h), alpha, cfg, rim_strength))

    # 剪影内部星点
    star_strength = (1.0 - reveal) * (1.0 - smooth(clamp01((t - 1.15) / 0.25)))
    if star_strength > 0.02:
        layer = Image.alpha_composite(layer, inner_star_layer((w, h), cfg, t, star_strength))

    x = int(cx - w / 2)
    y = int(CH * 0.99 - h)
    return layer, x, y


# ---------------------------------------------------------------- 背景装饰

def ring_layer(t: float, cfg: dict, alpha: float) -> Image.Image:
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = CW * 0.62, CH * 0.5
    for i in range(cfg["rings"]):
        rr = (CW * (0.38 + 0.11 * i))
        box = [cx - rr, cy - rr * 0.42, cx + rr, cy + rr * 0.42]
        start = 20 + i * 70 + t * 8
        draw.arc(box, start=start, end=start + 210, fill=(120, 195, 245, int(70 * alpha)), width=2 * S)
    return layer.filter(ImageFilter.GaussianBlur(1.6 * S))


def particle_layer(t: float, cfg: dict, alpha: float) -> Image.Image:
    layer = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    for i in range(cfg["particles"]):
        a = math.tau * i / cfg["particles"] + 0.3
        base_r = CW * (0.25 + 0.18 * ((i * 37) % 100) / 100)
        r = base_r + math.sin(t * 1.4 + i) * 12 * S
        x = CW * 0.62 + math.cos(a) * r
        y = CH * 0.5 + math.sin(a) * r * 0.55
        s = (0.8 + (i % 3) * 0.6) * S
        tw = 0.4 + 0.6 * (0.5 + 0.5 * math.sin(t * 2.4 + i * 1.3))
        draw.ellipse([x - s, y - s, x + s, y + s], fill=(190, 228, 255, int(120 * tw * alpha)))
    return layer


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
    shade_p = smooth(clamp01((t - 2.45) / 0.6))
    if shade_p > 0:
        layer = SHADE.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * shade_p)))
        canvas.alpha_composite(layer)

    # 2.80 UR
    ur_p = smooth(clamp01((t - 2.8) / 0.18))
    if ur_p > 0:
        x = lerp(80, 100, ur_p) * S
        paste_alpha(canvas, UR_TEXT, x, 95 * S, ur_p)
        if 0.05 < ur_p < 0.95:
            add_sprite(canvas, STAR, x + UR_TEXT.width * 0.5, 95 * S + UR_TEXT.height * 0.45, 70 * S, 0.4 * math.sin(math.pi * ur_p))

    # 3.00 星织
    name_p = smooth(clamp01((t - 3.0) / 0.25))
    if name_p > 0:
        paste_alpha(canvas, horizontal_reveal(NAME_TEXT, name_p, feather=50 * S), 58 * S, 245 * S, 1.0)

    # 3.20 UR · 星灵
    label_p = smooth(clamp01((t - 3.2) / 0.16))
    paste_alpha(canvas, LABEL_TEXT, 64 * S, 318 * S, label_p)

    # 3.55 称号
    title_p = smooth(clamp01((t - 3.55) / 0.3))
    if title_p > 0:
        paste_alpha(canvas, horizontal_reveal(TITLE_TEXT, title_p, feather=40 * S), 64 * S, 368 * S, 1.0)
        # 分隔细线
        line_alpha = int(80 * title_p)
        canvas.alpha_composite(Image.new("RGBA", (int(120 * S * title_p), max(1, S)), (160, 220, 255, line_alpha)), (64 * S, int(410 * S)))

    # 4.35 核心句
    quote_p = smooth(clamp01((t - 4.35) / 0.4))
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
valpha = ((1 - vd) ** 2 * 150).astype(np.uint8)
VIGNETTE.putalpha(Image.fromarray(valpha, "L"))

LETTERBOX = Image.new("RGBA", (CW, CH), (0, 0, 0, 0))
ld = ImageDraw.Draw(LETTERBOX)
ld.rectangle([0, 0, CW, 26 * S], fill=(0, 0, 0, 235))
ld.rectangle([0, CH - 26 * S, CW, CH], fill=(0, 0, 0, 235))


def render_frame(t: float) -> Image.Image:
    cfg = RARITY["UR"]
    # 剪影显影
    appear = smooth(clamp01(t / 0.35))
    reveal = smooth(clamp01((t - 1.45) / cfg["reveal_duration"]))
    bg = background(t, reveal * appear)

    # 剪影阶段背景压暗
    if t < 1.45:
        bg = ImageEnhance.Brightness(bg).enhance(0.82 + 0.18 * appear)
    # 1.15–1.45 蓄势
    if 1.15 <= t < 1.45:
        bg = ImageEnhance.Brightness(bg).enhance(0.85)

    canvas = bg.convert("RGBA")

    # 背景装饰环 / 粒子
    ring_alpha = 0.35 * appear + 0.65 * reveal
    if cfg["rings"]:
        canvas.alpha_composite(ring_layer(t, cfg, ring_alpha))
    canvas.alpha_composite(particle_layer(t, cfg, 0.3 + 0.7 * reveal))

    # 人物
    layer, x, y = character_layer(t, cfg)
    if appear < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * appear)))
    canvas.alpha_composite(layer, (x, y))

    # 显影 / 揭晓光效
    if t < 0.4:
        flash = (1 - smooth(t / 0.4)) * 0.25
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (2, 4, 10, int(255 * flash))))
    if 1.15 <= t < 1.45:
        glow = smooth((t - 1.15) / 0.3) * 0.18
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (170, 225, 255, int(255 * glow))))
    if 1.4 <= t < 1.5:
        flash = math.sin(math.pi * clamp01((t - 1.4) / 0.1)) * 0.35
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (225, 246, 255, int(255 * flash))))
    if 2.25 <= t < 2.4:
        flash = math.sin(math.pi * clamp01((t - 2.25) / 0.15)) * 0.22
        canvas.alpha_composite(Image.new("RGBA", (CW, CH), (225, 246, 255, int(255 * flash))))

    # 文字
    render_text(canvas, t)

    # 收尾
    canvas.alpha_composite(VIGNETTE)
    canvas.alpha_composite(LETTERBOX)
    return canvas.convert("RGB").resize((W, H), Image.LANCZOS)


def preview(times: list[float]) -> None:
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    for t in times:
        img = render_frame(t)
        path = PREVIEW_DIR / f"v3-{t:05.2f}.jpg"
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
