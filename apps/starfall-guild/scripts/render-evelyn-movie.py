"""程序化渲染 UR 角色专属招募动画（无 UI、多镜头分镜）。

星织分镜：
1. 星门开启（星空 + 光缝 + 符文环）
2. 白光爆发
3. 全身镜头：星织从光中浮现
4. 半身特写：镜头缓慢推进
5. 眼部特写：瞳孔高光与星尘
6. 最终全身 + UR / 名字 / 称号

输出：public/art/ur/hoshiori-recruit.webm
"""

from __future__ import annotations

import math
from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "public" / "art" / "evelyn"
OUTPUT = ROOT / "public" / "art" / "evelyn" / "evelyn-recruit.webm"
PREVIEW = ROOT / "art-src" / "evelyn" / "preview-movie.jpg"

WIDTH = 960
HEIGHT = 540
FPS = 30
DURATION = 5.2
FRAMES = int(FPS * DURATION)

GOLD_TOP = (255, 240, 196)
GOLD_BOTTOM = (198, 146, 62)
DEEP = (4, 6, 16)

FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_CN_BOLD = "C:/Windows/Fonts/msyhbd.ttc"


def clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def smooth(value: float) -> float:
    value = clamp01(value)
    return value * value * (3 - 2 * value)


def ease_out(value: float) -> float:
    value = clamp01(value)
    return 1 - (1 - value) ** 3


def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size)


def radial_sprite(size: int, color: tuple[int, int, int]) -> Image.Image:
    y, x = np.mgrid[0:size, 0:size]
    cx = cy = (size - 1) / 2
    distance = np.sqrt((x - cx) ** 2 + (y - cy) ** 2) / (size / 2)
    alpha = np.clip(1 - distance, 0, 1) ** 2.2
    rgba = np.zeros((size, size, 4), dtype=np.uint8)
    rgba[..., 0] = color[0]
    rgba[..., 1] = color[1]
    rgba[..., 2] = color[2]
    rgba[..., 3] = (alpha * 255).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def draw_text_layer(
    text: str,
    typeface: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int] | None,
    gradient: tuple[tuple[int, int, int], tuple[int, int, int]] | None,
    glow_color: tuple[int, int, int, int] | None,
    glow_radius: int,
) -> Image.Image:
    """2 倍超采样绘制，缩小后边缘平滑。"""
    pad = 40
    big = typeface.font_variant(size=typeface.size * 2)
    bbox = big.getbbox(text)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    mask = Image.new("L", (width + pad * 4, height + pad * 4), 0)
    draw = ImageDraw.Draw(mask)
    draw.text((pad * 2 - bbox[0], pad * 2 - bbox[1]), text, font=big, fill=255)

    if gradient:
        top, bottom = gradient
        rows = np.zeros((height + pad * 4, 1, 3), dtype=np.uint8)
        for y in range(height + pad * 4):
            ratio = y / max(1, height + pad * 4 - 1)
            rows[y, 0] = [
                int(top[channel] + (bottom[channel] - top[channel]) * ratio)
                for channel in range(3)
            ]
        color_image = Image.fromarray(rows, "RGB").resize(mask.size)
        text_image = Image.new("RGBA", mask.size, (0, 0, 0, 0))
        text_image.paste(color_image, (0, 0), mask)
    else:
        assert fill is not None
        text_image = Image.new("RGBA", mask.size, fill)
        text_image.putalpha(mask)

    if glow_color:
        glow_mask = mask.filter(ImageFilter.GaussianBlur(glow_radius * 2))
        glow = Image.new("RGBA", mask.size, glow_color)
        glow.putalpha(glow_mask.point(lambda v: int(v * 0.85)))
        text_image = Image.alpha_composite(glow, text_image)

    return text_image.resize((mask.width // 2, mask.height // 2), Image.LANCZOS)


def paste_alpha(
    canvas: Image.Image,
    layer: Image.Image,
    x: float,
    y: float,
    alpha: float,
    offset_y: float = 0.0,
) -> None:
    if alpha <= 0.001:
        return
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(x), int(y + offset_y)))


def cover_shot(
    source: Image.Image,
    zoom: float,
    center_x: float,
    center_y: float,
    extra: Image.Image | None = None,
) -> Image.Image:
    """把 source 按 cover 方式铺满屏幕，按 zoom 与中心点取景。"""
    target_width = WIDTH * zoom
    target_height = HEIGHT * zoom
    scale = max(target_width / source.width, target_height / source.height)
    width = int(source.width * scale)
    height = int(source.height * scale)
    resized = source.resize((width, height), Image.LANCZOS)
    left = int(center_x * width - WIDTH / 2)
    top = int(center_y * height - HEIGHT / 2)
    left = max(0, min(width - WIDTH, left))
    top = max(0, min(height - HEIGHT, top))
    shot = resized.crop((left, top, left + WIDTH, top + HEIGHT))
    if extra is not None:
        shot = Image.alpha_composite(shot.convert("RGBA"), extra).convert("RGB")
    return shot


def fixed_shot(
    source: Image.Image,
    zoom: float,
    center_x: float = 0.5,
    center_y: float = 0.5,
) -> Image.Image:
    """按固定比例取景：zoom=1 时完整显示裁剪区域。"""
    width = int(WIDTH * zoom)
    height = int(HEIGHT * zoom)
    resized = source.resize((width, height), Image.LANCZOS)
    left = int(center_x * width - WIDTH / 2)
    top = int(center_y * height - HEIGHT / 2)
    left = max(0, min(width - WIDTH, left)) if width > WIDTH else 0
    top = max(0, min(height - HEIGHT, top)) if height > HEIGHT else 0
    if width < WIDTH or height < HEIGHT:
        canvas = Image.new("RGB", (WIDTH, HEIGHT), (3, 4, 10))
        canvas.paste(resized, (left, top))
        return canvas
    return resized.crop((left, top, left + WIDTH, top + HEIGHT))


def centered_shot(image: Image.Image, zoom: float = 1.0) -> Image.Image:
    """居中显示完整立绘，用同一画面的虚化铺底，避免两侧死黑。"""
    scale = max(WIDTH / image.width, HEIGHT / image.height)
    bg = image.resize(
        (max(WIDTH, int(image.width * scale)), max(HEIGHT, int(image.height * scale))),
        Image.LANCZOS,
    )
    left = (bg.width - WIDTH) // 2
    top = (bg.height - HEIGHT) // 2
    bg = bg.crop((left, top, left + WIDTH, top + HEIGHT))
    bg = bg.filter(ImageFilter.GaussianBlur(26))
    bg = Image.blend(bg, Image.new("RGB", (WIDTH, HEIGHT), (3, 5, 12)), 0.55)
    canvas = bg.convert("RGBA")

    height = int(HEIGHT * zoom)
    width = int(image.width * height / image.height)
    resized = image.resize((width, height), Image.LANCZOS)
    canvas.alpha_composite(resized.convert("RGBA"), ((WIDTH - width) // 2, (HEIGHT - height) // 2))
    return canvas


def final_shot(full: Image.Image, zoom: float) -> Image.Image:
    """最终构图：角色立绘靠右，左侧留给文字。"""
    height = int(HEIGHT * zoom)
    width = int(full.width * height / full.height)
    image = full.resize((width, height), Image.LANCZOS)
    canvas = Image.new("RGBA", (WIDTH, HEIGHT), (3, 4, 10, 255))
    x = int(WIDTH * 0.62 - width / 2)
    y = int((HEIGHT - height) / 2)
    canvas.alpha_composite(image.convert("RGBA"), (x, y))
    halo = radial_sprite(420, (255, 198, 120))
    halo = halo.resize((width + 240, height + 180))
    halo.putalpha(halo.getchannel("A").point(lambda v: int(v * 0.32)))
    canvas.alpha_composite(halo, (x - 120, y - 90))
    return canvas


def shot_stars(
    t: float,
    stars: list[tuple[float, float, float, float]],
    alpha_strength: float = 1.0,
) -> Image.Image:
    canvas = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    for x, y, phase, size in stars:
        twinkle = 0.45 + 0.55 * (0.5 + 0.5 * math.sin(t * 2.1 + phase))
        draw.ellipse(
            [x - size, y - size, x + size, y + size],
            fill=(220, 226, 255, int(165 * twinkle * alpha_strength)),
        )
    return canvas


def build_gate(t: float, strength: float) -> Image.Image:
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    cx, cy = WIDTH // 2, HEIGHT // 2
    pulse = 0.5 + 0.5 * math.sin(t * 5.2)
    opening = smooth(clamp01((t - 0.1) / 0.85))

    slit_height = int(42 + opening * 185)
    slit_width = int(2 + opening * 9)
    draw.rounded_rectangle(
        [
            cx - slit_width // 2,
            cy - slit_height,
            cx + slit_width // 2,
            cy + slit_height,
        ],
        radius=max(1, slit_width // 2),
        fill=(255, 246, 220, int(210 * strength)),
    )

    core = radial_sprite(200, (255, 236, 196))
    core = core.resize((int(190 + 64 * pulse), int(190 + 64 * pulse)))
    layer.alpha_composite(core, (cx - core.width // 2, cy - core.height // 2))

    for index, radius in enumerate((116, 166, 220)):
        angle = t * (34 + index * 14) + index * 40
        alpha = int((72 + 46 * pulse) * strength)
        draw.arc(
            [cx - radius, cy - radius, cx + radius, cy + radius],
            start=angle,
            end=angle + 252,
            fill=(255, 214, 150, alpha),
            width=2,
        )
        draw.arc(
            [cx - radius - 3, cy - radius - 3, cx + radius + 3, cy + radius + 3],
            start=angle + 130,
            end=angle + 218,
            fill=(255, 236, 200, int(alpha * 0.55)),
            width=1,
        )

    for index in range(24):
        angle = math.radians(index * 15 + t * 22)
        radius = 190
        x = cx + math.cos(angle) * radius
        y = cy + math.sin(angle) * radius
        size = 1.5 + 2.5 * (0.5 + 0.5 * math.sin(t * 4 + index))
        draw.ellipse(
            [x - size, y - size, x + size, y + size],
            fill=(255, 226, 168, int(115 * strength)),
        )

    glow = layer.filter(ImageFilter.GaussianBlur(16))
    return Image.alpha_composite(glow, layer)


def build_particles(t: float, strength: float) -> Image.Image:
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    if strength <= 0.001:
        return layer
    for index in range(80):
        seed = (index * 7919) % 997
        x = (seed * 37) % WIDTH
        phase = (seed % 100) / 100
        speed = 24 + (seed % 43)
        y = HEIGHT - ((t * speed + phase * HEIGHT) % (HEIGHT + 120)) + 60
        drift = math.sin(t * 1.6 + index) * 14
        twinkle = 0.4 + 0.6 * (0.5 + 0.5 * math.sin(t * 3.4 + index * 1.7))
        radius = 0.8 + (seed % 3) * 0.7
        draw.ellipse(
            [x + drift - radius, y - radius, x + drift + radius, y + radius],
            fill=(255, 224, 168, int(150 * twinkle * strength)),
        )
    glow = layer.filter(ImageFilter.GaussianBlur(6))
    return Image.alpha_composite(glow, layer)


def build_vignette() -> Image.Image:
    xx = np.arange(WIDTH)[None, :]
    yy = np.arange(HEIGHT)[:, None]
    edge = 200.0
    distance_x = np.minimum(xx, WIDTH - 1 - xx) / edge
    distance_y = np.minimum(yy, HEIGHT - 1 - yy) / edge
    edge_distance = np.clip(np.minimum(distance_x, distance_y), 0, 1)
    alpha = ((1 - edge_distance) ** 2 * 155).astype(np.uint8)
    dark = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 255))
    dark.putalpha(Image.fromarray(alpha, "L"))
    return dark


def build_letterbox() -> Image.Image:
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rectangle([0, 0, WIDTH, 26], fill=(0, 0, 0, 235))
    draw.rectangle([0, HEIGHT - 26, WIDTH, HEIGHT], fill=(0, 0, 0, 235))
    return layer


def build_caption_shade() -> Image.Image:
    shade = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(shade)
    for step in range(48):
        alpha = int(138 * (1 - step / 48))
        draw.rectangle([0, 0, 400 - step * 8, HEIGHT], fill=(2, 3, 8, alpha))
    return shade.filter(ImageFilter.GaussianBlur(30))


def build_sweep(t: float) -> Image.Image:
    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    progress = clamp01((t - 4.15) / 1.0)
    if progress <= 0 or progress >= 1:
        return layer
    center = -360 + progress * (WIDTH + 720)
    draw = ImageDraw.Draw(layer)
    draw.polygon(
        [
            (center, 0),
            (center + 160, 0),
            (center - 200, HEIGHT),
            (center - 360, HEIGHT),
        ],
        fill=(255, 240, 210, 52),
    )
    return layer.filter(ImageFilter.GaussianBlur(20))


def flash_overlay(amount: float) -> Image.Image:
    return Image.new("RGBA", (WIDTH, HEIGHT), (255, 247, 228, int(238 * amount)))


def main() -> None:
    rng = np.random.default_rng(20261211)
    stars = [
        (
            float(rng.uniform(0, WIDTH)),
            float(rng.uniform(0, HEIGHT)),
            float(rng.uniform(0, math.tau)),
            float(rng.uniform(0.4, 1.5)),
        )
        for _ in range(150)
    ]

    full = Image.open(ROOT / "public" / "art" / "evelyn" / "evelyn-card.webp").convert("RGB")
    half = Image.open(ROOT / "public" / "art" / "evelyn" / "evelyn-stage.webp").convert("RGB")
    face = Image.open(ROOT / "public" / "art" / "evelyn" / "evelyn-card.webp").convert("RGB")

    ur_text = draw_text_layer(
        "SSR",
        font(FONT_SERIF, 132),
        None,
        (GOLD_TOP, GOLD_BOTTOM),
        (255, 206, 120, 150),
        18,
    )
    label_text = draw_text_layer(
        "SSR · 占星师",
        font(FONT_CN_BOLD, 17),
        (255, 214, 140, 210),
        None,
        None,
        0,
    )
    name_text = draw_text_layer(
        "伊芙琳",
        font(FONT_CN_BOLD, 58),
        (255, 246, 224, 255),
        None,
        (255, 226, 168, 120),
        12,
    )
    title_text = draw_text_layer(
        "星象的观测者",
        font(FONT_CN_BOLD, 24),
        (255, 224, 170, 235),
        None,
        None,
        0,
    )
    quote_text = draw_text_layer(
        "被观测的星，也会回应注视。",
        font(FONT_CN_BOLD, 17),
        (235, 226, 210, 170),
        None,
        None,
        0,
    )

    vignette = build_vignette()
    letterbox = build_letterbox()
    caption_shade = build_caption_shade()
    shadow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    shadow_draw = ImageDraw.Draw(shadow)
    for step in range(70):
        alpha = int(66 * (1 - step / 70))
        shadow_draw.rectangle([0, HEIGHT - step, WIDTH, HEIGHT], fill=(2, 3, 8, alpha))
    shadow = shadow.filter(ImageFilter.GaussianBlur(24))

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    container = av.open(str(OUTPUT), "w", format="webm")
    stream = container.add_stream("libvpx-vp9", rate=FPS)
    stream.width = WIDTH
    stream.height = HEIGHT
    stream.pix_fmt = "yuv420p"
    stream.time_base = Fraction(1, FPS)
    stream.options = {"crf": "31", "b:v": "0", "deadline": "good", "cpu-used": "2"}

    for index in range(FRAMES):
        t = index / FPS
        canvas = Image.new("RGBA", (WIDTH, HEIGHT), (2, 3, 8, 255))

        # 星门阶段：0.0 - 1.35
        if t < 1.35:
            canvas = Image.new("RGBA", (WIDTH, HEIGHT), (4, 6, 16, 255))
            canvas.alpha_composite(shot_stars(t, stars))
            gate_strength = 1 - smooth(clamp01((t - 0.92) / 0.4))
            if gate_strength > 0.001:
                canvas.alpha_composite(build_gate(t, gate_strength))

        # 镜头 A：全身 1.25 - 2.25
        if 1.25 <= t < 2.25:
            progress = clamp01((t - 1.25) / 1.0)
            zoom = 1.0 + 0.06 * ease_out(progress)
            shot = centered_shot(full, zoom)
            shot_alpha = smooth(clamp01((t - 1.25) / 0.45))
            shot = shot.convert("RGBA")
            canvas = Image.alpha_composite(canvas, Image.blend(
                Image.new("RGBA", (WIDTH, HEIGHT), (4, 6, 16, 255)), shot, shot_alpha
            ))
            canvas.alpha_composite(build_particles(t, 0.4 * shot_alpha))

        # 镜头 B：半身 2.25 - 3.2
        if 2.25 <= t < 3.2:
            progress = clamp01((t - 2.25) / 0.95)
            zoom = 1.0 + 0.13 * smooth(progress)
            shot = cover_shot(half, zoom, 0.5, 0.22 + 0.02 * progress)
            canvas = Image.alpha_composite(canvas, shot.convert("RGBA"))
            canvas.alpha_composite(build_particles(t, 0.7))
            canvas.alpha_composite(shadow)

        # 镜头 C：眼部特写 3.2 - 4.15
        if 3.2 <= t < 4.15:
            progress = clamp01((t - 3.2) / 0.95)
            zoom = 1.0 + 0.1 * smooth(progress)
            source = face.crop((260, 70, 600, 300))
            shot = fixed_shot(source, zoom, 0.5, 0.5).filter(
                ImageFilter.UnsharpMask(radius=2, percent=70, threshold=3)
            )
            canvas = Image.alpha_composite(canvas, shot.convert("RGBA"))
            canvas.alpha_composite(build_particles(t, 0.9))
            canvas.alpha_composite(shadow)
            # 眼瞳高光
            glow = radial_sprite(180, (255, 226, 168))
            glow = glow.resize((240, 240))
            glow.putalpha(glow.getchannel("A").point(
                lambda v: int(v * (0.35 + 0.25 * math.sin(t * 6)))
            ))
            canvas.alpha_composite(glow, (WIDTH // 2 - 80, HEIGHT // 2 - 120))

        # 镜头 D：最终全身 4.15 - 5.4
        if t >= 4.15:
            progress = clamp01((t - 4.15) / 1.25)
            zoom = 1.0 + 0.025 * ease_out(progress)
            canvas = final_shot(full, zoom)
            canvas.alpha_composite(build_particles(t, 0.8))
            canvas.alpha_composite(build_sweep(t))
            canvas.alpha_composite(caption_shade)
            paste_alpha(
                canvas,
                ur_text,
                26,
                70,
                smooth(clamp01((t - 4.3) / 0.4)),
                12 * (1 - smooth(clamp01((t - 4.3) / 0.4))),
            )
            paste_alpha(
                canvas,
                label_text,
                64,
                238,
                smooth(clamp01((t - 4.42) / 0.35)),
                8 * (1 - smooth(clamp01((t - 4.42) / 0.35))),
            )
            paste_alpha(
                canvas,
                name_text,
                58,
                262,
                smooth(clamp01((t - 4.5) / 0.4)),
                10 * (1 - smooth(clamp01((t - 4.5) / 0.4))),
            )
            paste_alpha(
                canvas,
                title_text,
                64,
                364,
                smooth(clamp01((t - 4.62) / 0.35)),
                8 * (1 - smooth(clamp01((t - 4.62) / 0.35))),
            )
            paste_alpha(
                canvas,
                quote_text,
                64,
                406,
                smooth(clamp01((t - 4.74) / 0.4)),
                8 * (1 - smooth(clamp01((t - 4.74) / 0.4))),
            )

        # 光爆 / 转场闪白
        flash = 0.0
        if 0.98 <= t < 1.3:
            flash = smooth((t - 0.98) / 0.16) if t < 1.14 else 1 - smooth((t - 1.14) / 0.16)
        if 2.2 <= t < 2.36:
            flash = max(flash, 0.55 * (1 - smooth((t - 2.2) / 0.16)))
        if 3.15 <= t < 3.31:
            flash = max(flash, 0.5 * (1 - smooth((t - 3.15) / 0.16)))
        if 4.1 <= t < 4.26:
            flash = max(flash, 0.6 * (1 - smooth((t - 4.1) / 0.16)))
        if flash > 0.002:
            canvas = Image.alpha_composite(canvas, flash_overlay(flash))

        canvas = Image.alpha_composite(canvas, vignette)
        canvas = Image.alpha_composite(canvas, letterbox)

        frame_image = canvas.convert("RGB")
        if index in (12, 30, 42, 58, 70, 88, 102, 118, 138, 155):
            frame_image.save(PREVIEW.with_name(f"preview-{index:03d}.jpg"), quality=88)
        if index == 150:
            frame_image.save(PREVIEW, quality=88)

        frame = av.VideoFrame.from_image(frame_image)
        frame.pts = index
        frame.time_base = Fraction(1, FPS)
        for packet in stream.encode(frame):
            container.mux(packet)

    for packet in stream.encode(None):
        container.mux(packet)
    container.close()
    print(f"{OUTPUT.name} {round(OUTPUT.stat().st_size / 1024 / 1024, 2)}MB")


if __name__ == "__main__":
    main()
