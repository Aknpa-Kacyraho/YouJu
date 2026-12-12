"""把验收通过的重跑图替换到 public/art，旧图备份到 art-src/old-art。"""

from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REDO = ROOT / "art-src" / "redo-out"
PUBLIC = ROOT / "public" / "art"
BACKUP = ROOT / "art-src" / "old-art"

READY = ["hoshiori", "lysia", "evelyn", "fina", "coco", "noelle"]


def main() -> None:
    for character_id in READY:
        source = REDO / character_id
        target = PUBLIC / character_id
        if not source.exists() or not target.exists():
            print(f"skip {character_id}")
            continue
        backup = BACKUP / character_id
        if not backup.exists():
            backup.mkdir(parents=True, exist_ok=True)
            for file in target.glob("*.webp"):
                shutil.copy2(file, backup / file.name)
        for name in ("main", "stage", "avatar", "card"):
            file = source / f"{character_id}-{name}.webp"
            if file.exists():
                shutil.copy2(file, target / file.name)
        print(character_id)


if __name__ == "__main__":
    main()
