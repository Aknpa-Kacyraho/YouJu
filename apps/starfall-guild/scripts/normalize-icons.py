"""统一物品图标背景为深色，减少不同生成背景造成的拼贴感。

用法：
  D:\\Ai Talk\\WanGP2\\ComfyUI\\venv\\Scripts\\python.exe scripts/normalize-icons.py
"""

from __future__ import annotations

import math
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TARGET = (26, 21, 16)
ICON_DIR = ROOT / "public" / "art" / "items"
SOFT_RANGE = 55.0
HARD_RANGE = 28.0


def distance(a: tuple[int, int, int], b: tuple[float, float, float]) -> float:
    return math.sqrt(
        (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2
    )


def normalize(path: Path) -> None:
    image = Image.open(path).convert("RGB")
    width, height = image.size
    corners = [
        image.getpixel((0, 0)),
        image.getpixel((width - 1, 0)),
        image.getpixel((0, height - 1)),
        image.getpixel((width - 1, height - 1)),
    ]
    background = tuple(
        sum(color[channel] for color in corners) / len(corners)
        for channel in range(3)
    )
    pixels = image.load()
    for y in range(height):
        for x in range(width):
            color = pixels[x, y]
            distance_to_bg = distance(color, background)
            if distance_to_bg < HARD_RANGE:
                pixels[x, y] = TARGET
            elif distance_to_bg < SOFT_RANGE:
                weight = (distance_to_bg - HARD_RANGE) / (
                    SOFT_RANGE - HARD_RANGE
                )
                pixels[x, y] = tuple(
                    int(TARGET[channel] * (1 - weight) + color[channel] * weight)
                    for channel in range(3)
                )
    image.save(path, "WEBP", quality=86, method=6)
    print(f"normalized {path.name} background={tuple(round(v) for v in background)}")


def main() -> None:
    for path in sorted(ICON_DIR.glob("*.webp")):
        normalize(path)


if __name__ == "__main__":
    main()
