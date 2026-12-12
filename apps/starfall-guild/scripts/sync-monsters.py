"""把 ComfyUI 生成的魔兽 PNG 同步到项目资源。"""

from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = Path(r"D:\Ai Talk\WanGP2\ComfyUI\output\starfall\monsters")
SOURCE = ROOT / "art-src" / "monsters"
PUBLIC = ROOT / "public" / "art" / "monsters"


def main() -> None:
    SOURCE.mkdir(parents=True, exist_ok=True)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    for png in sorted(OUTPUT.glob("*_00001_.png")):
        monster_id = png.name.split("_")[0]
        shutil.copy2(png, SOURCE / png.name)
        image = Image.open(png).convert("RGB")
        image.save(PUBLIC / f"{monster_id}-avatar.webp", "WEBP", quality=84, method=6)
        print(monster_id)


if __name__ == "__main__":
    main()
