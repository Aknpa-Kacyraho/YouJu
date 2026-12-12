"""把透明角色合成到稀有度背景，输出 main/stage。"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parent.parent
CUTOUT = ROOT / "art-src" / "cutout"
BG = Path(r"D:\Ai Talk\WanGP2\ComfyUI\output\starfall\bg")
OUT = ROOT / "art-src" / "composed"

SPECS = {
    "hoshiori": {"bg": "hoshiori", "full": "hoshiori-full.png", "stage": "hoshiori-full.png"},
    "evelyn": {"bg": "evelyn", "full": "evelyn-full.png", "stage": "evelyn-full.png"},
    "fina": {"bg": "fina", "full": "fina-full.png", "stage": "fina-full.png"},
    "lysia": {"bg": "common-sr", "full": "lysia-full.png", "stage": "lysia-full.png"},
    "coco": {"bg": "common-sr", "full": "coco-full.png", "stage": "coco-full.png"},
    "noelle": {"bg": "common-sr", "full": "noelle-full.png", "stage": "noelle-stage.png"},
}


def trim(image: Image.Image) -> Image.Image:
    bbox = image.getbbox()
    return image.crop(bbox) if bbox else image


def compose(
    background: Image.Image,
    character: Image.Image,
    size: tuple[int, int],
    height_ratio: float,
    bottom_margin: int,
    fade_bottom: bool = False,
) -> Image.Image:
    canvas = ImageOps.fit(background.convert("RGB"), size, Image.LANCZOS).convert("RGBA")
    character = trim(character)

    target_h = int(size[1] * height_ratio)
    scale = target_h / character.height
    character = character.resize(
        (max(1, int(character.width * scale)), target_h), Image.LANCZOS
    )

    if fade_bottom:
        alpha = character.getchannel("A")
        fade = Image.new("L", character.size, 255)
        fade_draw = ImageDraw.Draw(fade)
        fade_start = int(character.height * 0.84)
        for y in range(fade_start, character.height):
            value = int(255 * (1 - (y - fade_start) / max(1, character.height - fade_start)))
            fade_draw.line([(0, y), (character.width, y)], fill=value)
        character.putalpha(Image.composite(alpha, Image.new("L", alpha.size, 0), fade))

    shadow = Image.new("RGBA", size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(shadow)
    center_x = size[0] // 2
    base_y = size[1] - bottom_margin
    radius_x = int(character.width * 0.42)
    radius_y = max(18, int(target_h * 0.025))
    draw.ellipse(
        [center_x - radius_x, base_y - radius_y, center_x + radius_x, base_y + radius_y],
        fill=(0, 0, 0, 120),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(22))
    canvas.alpha_composite(shadow)

    x = (size[0] - character.width) // 2
    y = base_y - character.height
    canvas.alpha_composite(character, (x, y))

    # 底部轻微压暗，增强角色与背景的层次
    shade = Image.new("RGBA", size, (0, 0, 0, 0))
    shade_draw = ImageDraw.Draw(shade)
    for step in range(90):
        alpha = int(55 * (1 - step / 90))
        shade_draw.rectangle(
            [0, size[1] - step, size[0], size[1]], fill=(2, 3, 8, alpha)
        )
    canvas = Image.alpha_composite(canvas, shade.filter(ImageFilter.GaussianBlur(16)))
    return canvas.convert("RGB")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for character_id, spec in SPECS.items():
        background_path = BG / f"{spec['bg']}_00001_.png"
        if not background_path.exists():
            print(f"skip {character_id}: missing background {background_path.name}")
            continue
        full = CUTOUT / spec["full"]
        stage = CUTOUT / spec["stage"]
        if not full.exists() or not stage.exists():
            print(f"skip {character_id}: missing cutout")
            continue
        background = Image.open(background_path)
        target = OUT / character_id
        target.mkdir(parents=True, exist_ok=True)

        main = compose(background, Image.open(full), (768, 1152), 0.94, 24)
        main.save(target / f"{character_id}-main.webp", "WEBP", quality=90, method=6)
        main.save(target / f"{character_id}-card.webp", "WEBP", quality=90, method=6)

        is_half = spec["stage"] != spec["full"]
        stage_image = compose(
            background,
            Image.open(stage),
            (768, 1024),
            0.98,
            8,
            fade_bottom=is_half,
        )
        stage_image.save(target / f"{character_id}-stage.webp", "WEBP", quality=90, method=6)
        print(character_id)


if __name__ == "__main__":
    main()
