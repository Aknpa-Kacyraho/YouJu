"""把 AivisSpeech 生成的 WAV 转成 OGG/Opus，并保留源 WAV 到 art-src。

用法：
  D:\\Ai Talk\\WanGP2\\ComfyUI\\venv\\Scripts\\python.exe scripts/convert-voice.py
"""

from __future__ import annotations

import shutil
from pathlib import Path

import av

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public" / "art" / "audio" / "ja-JP"
SOURCE = ROOT / "art-src" / "voice" / "ja-JP"


def convert(wav: Path) -> None:
    ogg = wav.with_suffix(".ogg")
    input_container = av.open(str(wav))
    output_container = av.open(str(ogg), "w", format="ogg")
    input_stream = input_container.streams.audio[0]
    output_stream = output_container.add_stream("libopus", rate=48000)
    output_stream.bit_rate = 64000
    resampler = av.AudioResampler(format="s16", layout="mono", rate=48000)

    for frame in input_container.decode(input_stream):
        for resampled in resampler.resample(frame):
            resampled.pts = None
            for packet in output_stream.encode(resampled):
                output_container.mux(packet)

    for resampled in resampler.resample(None):
        resampled.pts = None
        for packet in output_stream.encode(resampled):
            output_container.mux(packet)

    for packet in output_stream.encode(None):
        output_container.mux(packet)

    output_container.close()
    input_container.close()

    relative = wav.relative_to(PUBLIC)
    target = SOURCE / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.move(str(wav), str(target))
    print(f"{relative.with_suffix('.ogg')} {round(ogg.stat().st_size / 1024)}KB")


def main() -> None:
    for wav in sorted(PUBLIC.rglob("*.wav")):
        convert(wav)


if __name__ == "__main__":
    main()
