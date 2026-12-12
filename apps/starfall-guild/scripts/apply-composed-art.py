"""把 compose-art 输出替换到 public/art，旧图先备份到 art-src/backup-bg。"""

from __future__ import annotations

import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-src" / "composed"
PUBLIC = ROOT / "public" / "art"
BACKUP = ROOT / "art-src" / "backup-bg-20261212"

CHARACTERS = ["hoshiori", "evelyn", "fina", "lysia", "coco", "noelle"]
FILES = ["main", "stage", "card"]


def main() -> None:
    for character_id in CHARACTERS:
        target = PUBLIC / character_id
        backup = BACKUP / character_id
        backup.mkdir(parents=True, exist_ok=True)
        target.mkdir(parents=True, exist_ok=True)

        for kind in FILES:
            source = SRC / character_id / f"{character_id}-{kind}.webp"
            destination = target / f"{character_id}-{kind}.webp"
            if not source.exists():
                print(f"skip {character_id}-{kind}: missing composed")
                continue
            if destination.exists():
                shutil.copy2(destination, backup / destination.name)
            shutil.copy2(source, destination)
        print(f"applied {character_id}")


if __name__ == "__main__":
    main()
