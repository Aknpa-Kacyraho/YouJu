"""裁剪 UR 招募录制，转成 5 秒 WebM（VP9）。"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "art-src" / "ur" / "ur-recruit.mkv"
OUTPUT = ROOT / "public" / "art" / "ur" / "ur-recruit.webm"

START = 1.2
END = 6.4
WIDTH = 960
HEIGHT = 450


def main() -> None:
    input_container = av.open(str(SOURCE))
    output_container = av.open(str(OUTPUT), "w", format="webm")
    stream = output_container.add_stream("libvpx-vp9", rate=30)
    stream.width = WIDTH
    stream.height = HEIGHT
    stream.pix_fmt = "yuv420p"
    stream.time_base = Fraction(1, 30)
    stream.options = {"crf": "40", "b:v": "0", "deadline": "good"}

    frame_index = 0
    for frame in input_container.decode(video=0):
        timestamp = float(frame.pts * frame.time_base)
        if timestamp < START:
            continue
        if timestamp > END:
            break
        frame = frame.reformat(width=WIDTH, height=HEIGHT, format="yuv420p")
        frame.pts = frame_index
        frame.time_base = Fraction(1, 30)
        frame_index += 1
        for packet in stream.encode(frame):
            output_container.mux(packet)

    for packet in stream.encode(None):
        output_container.mux(packet)

    output_container.close()
    input_container.close()
    print(f"{OUTPUT.name} {round(OUTPUT.stat().st_size / 1024 / 1024, 2)}MB")


if __name__ == "__main__":
    main()
