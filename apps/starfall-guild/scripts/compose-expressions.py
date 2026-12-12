"""把莉西亚表情差分抠出并合到公会大厅背景，保持表情切换时背景一致。"""

from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageOps
from rembg import remove

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public" / "art" / "lysia"
BACKUP = ROOT / "art-src" / "backup-bg-20261212" / "lysia"
BG = Path(r"D:\Ai Talk\WanGP2\ComfyUI\output\starfall\bg\common-sr_00001_.png")
SIZE = (768, 1024)
MOODS = ["happy", "troubled", "surprised"]


def compose(background: Image.Image, character: Image.Image) -> Image.Image:
    canvas = ImageOps.fit(background.convert("RGB"), SIZE, Image.LANCZOS).convert("RGBA")
    bbox = character.getbbox()
    character = character.crop(bbox) if bbox else character
    target_h = int(SIZE[1] * 1.02)
    scale = target_h / character.height
    character = character.resize(
        (max(1, int(character.width * scale)), target_h), Image.LANCZOS
    )

    x = (SIZE[0] - character.width) // 2
    y = SIZE[1] - character.height + 12
    canvas.alpha_composite(character, (x, y))

    shade = Image.new("RGBA", SIZE, (0, 0, 0, 0))
    shade_draw = ImageDraw.Draw(shade)
    for step in range(70):
        alpha_value = int(48 * (1 - step / 70))
        shade_draw.rectangle([0, SIZE[1] - step, SIZE[0], SIZE[1]], fill=(2, 3, 8, alpha_value))
    canvas = Image.alpha_composite(canvas, shade.filter(ImageFilter.GaussianBlur(18)))
    return canvas.convert("RGB")


def main() -> None:
    BACKUP.mkdir(parents=True, exist_ok=True)
    background = Image.open(BG)
    for mood in MOODS:
        source = PUBLIC / f"lysia-{mood}.webp"
        if not source.exists():
            print(f"skip {mood}: missing")
            continue
        backup_file = BACKUP / source.name
        if not backup_file.exists():
            shutil.copy2(source, backup_file)
        cutout = remove(Image.open(source).convert("RGB"))
        result = compose(background, cutout)
        result.save(source, "WEBP", quality=90, method=6)
        print(f"composed {mood}")


if __name__ == "__main__":
    main()
