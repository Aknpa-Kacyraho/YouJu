"""把重跑的角色全身图裁成 main/stage/avatar/card，输出到 art-src/redo-out。"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = Path(r"D:\Ai Talk\WanGP2\ComfyUI\output\starfall\redo")
OUT = ROOT / "art-src" / "redo-out"

SPECS = {
    "hoshiori": {
        "full": "hoshiori-full_00001_.png",
        "half": (170, 80, 662, 820),
        "avatar": (320, 150, 590, 420),
    },
    "lysia": {
        "full": "lysia-full_00001_.png",
        "half": (160, 130, 672, 860),
        "avatar": (320, 190, 590, 460),
    },
    "evelyn": {
        "full": "evelyn-full_00001_.png",
        "half": (150, 160, 682, 880),
        "avatar": (320, 210, 590, 480),
    },
    "fina": {
        "full": "fina-full_00001_.png",
        "half": (160, 120, 672, 850),
        "avatar": (320, 180, 590, 450),
    },
    "noelle": {
        "full": "noelle-full-v4_00001_.png",
        "half": (140, 100, 692, 836),
        "avatar": (260, 120, 540, 400),
    },
    "coco": {
        "full": "coco-full_00001_.png",
        "half": (160, 130, 672, 860),
        "avatar": (320, 190, 590, 460),
    },
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for character_id, spec in SPECS.items():
        source = SOURCE / spec["full"]
        if not source.exists():
            print(f"skip {character_id}: missing {spec['full']}")
            continue
        full = Image.open(source).convert("RGB")
        target = OUT / character_id
        target.mkdir(parents=True, exist_ok=True)

        main = full.resize(
            (768, round(768 * full.height / full.width)),
            Image.LANCZOS,
        )
        main.save(target / f"{character_id}-main.webp", "WEBP", quality=90, method=6)

        card = full.resize((768, 1152), Image.LANCZOS)
        card.save(target / f"{character_id}-card.webp", "WEBP", quality=90, method=6)

        half = full.crop(spec["half"]).resize((768, 1024), Image.LANCZOS)
        half.save(target / f"{character_id}-stage.webp", "WEBP", quality=90, method=6)

        avatar = full.crop(spec["avatar"]).resize((384, 384), Image.LANCZOS)
        avatar.save(target / f"{character_id}-avatar.webp", "WEBP", quality=90, method=6)
        print(character_id)


if __name__ == "__main__":
    main()
