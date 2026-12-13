"""把星织招募 WebM 转成社媒用 MP4（横屏 16:9 + 竖屏 9:16）。"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "art" / "ur" / "hoshiori-recruit.webm"
OUT = ROOT / "art-src" / "promo"
OUT.mkdir(parents=True, exist_ok=True)

FONT_CN = "C:/Windows/Fonts/msyhbd.ttc"
FONT_CN_REG = "C:/Windows/Fonts/msyh.ttc"
FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_SERIF_BOLD = "C:/Windows/Fonts/georgiab.ttf"
ICE = (214, 240, 255)


def cover(im: Image.Image, w: int, h: int) -> Image.Image:
    scale = max(w / im.width, h / im.height)
    nw, nh = int(im.width * scale), int(im.height * scale)
    resized = im.resize((nw, nh), Image.LANCZOS)
    left = (nw - w) // 2
    top = (nh - h) // 2
    return resized.crop((left, top, left + w, top + h))


def vertical_frame(img: Image.Image, w: int = 1080, h: int = 1920) -> Image.Image:
    bg = cover(img, w, h).filter(ImageFilter.GaussianBlur(42))
    bg = Image.blend(bg, Image.new("RGB", (w, h), (5, 8, 18)), 0.62)
    canvas = bg.convert("RGBA")

    vh = int(w * img.height / img.width)
    video = img.resize((w, vh), Image.LANCZOS).convert("RGBA")
    y = (h - vh) // 2
    canvas.alpha_composite(video, (0, y))

    d = ImageDraw.Draw(canvas)
    text = "星织 · UR 招募演出"
    font = ImageFont.truetype(FONT_CN, 64)
    bbox = d.textbbox((0, 0), text, font=font)
    d.text(((w - (bbox[2] - bbox[0])) // 2, 180), text, font=font, fill=(245, 252, 255), stroke_width=2, stroke_fill=(20, 40, 70))
    sub = "星海邂逅 · 限定 UR"
    sfont = ImageFont.truetype(FONT_CN, 32)
    sbbox = d.textbbox((0, 0), sub, font=sfont)
    d.text(((w - (sbbox[2] - sbbox[0])) // 2, 274), sub, font=sfont, fill=ICE)
    url = "starfall.kacyraho.site"
    ufont = ImageFont.truetype(FONT_SERIF, 28)
    ubbox = d.textbbox((0, 0), url, font=ufont)
    d.text(((w - (ubbox[2] - ubbox[0])) // 2, 1710), url, font=ufont, fill=(190, 215, 235))
    return canvas.convert("RGB")


def transcode(dst: Path, w: int, h: int, vertical: bool) -> None:
    inp = av.open(str(SRC))
    in_v = inp.streams.video[0]
    in_a = inp.streams.audio[0]

    out = av.open(str(dst), "w", format="mp4")
    v = out.add_stream("libx264", rate=30)
    v.width = w
    v.height = h
    v.pix_fmt = "yuv420p"
    v.options = {"crf": "20", "preset": "medium", "movflags": "+faststart"}
    a = out.add_stream("aac", rate=48000)
    a.codec_context.layout = "stereo"
    a.codec_context.sample_rate = 48000
    a.bit_rate = 192000

    for index, frame in enumerate(inp.decode(in_v)):
        img = frame.to_image()
        out_img = vertical_frame(img, w, h) if vertical else img.resize((w, h), Image.LANCZOS)
        out_frame = av.VideoFrame.from_image(out_img)
        out_frame.pts = index
        out_frame.time_base = Fraction(1, 30)
        for packet in v.encode(out_frame):
            out.mux(packet)
    for packet in v.encode(None):
        out.mux(packet)

    resampler = av.AudioResampler(format="fltp", layout="stereo", rate=48000)
    inp.seek(0)
    chunks = []
    for frame in inp.decode(in_a):
        for resampled in resampler.resample(frame):
            chunks.append(resampled.to_ndarray())
    for resampled in resampler.resample(None):
        chunks.append(resampled.to_ndarray())
    audio = np.concatenate(chunks, axis=1) if chunks else np.zeros((2, 0), dtype=np.float32)

    chunk_size = 1024
    pts = 0
    for start in range(0, audio.shape[1], chunk_size):
        block = np.ascontiguousarray(audio[:, start : start + chunk_size], dtype=np.float32)
        if block.shape[1] < chunk_size:
            block = np.pad(block, ((0, 0), (0, chunk_size - block.shape[1])))
            block = np.ascontiguousarray(block, dtype=np.float32)
        aframe = av.AudioFrame.from_ndarray(block, format="fltp", layout="stereo")
        aframe.sample_rate = 48000
        aframe.pts = pts
        aframe.time_base = Fraction(1, 48000)
        pts += chunk_size
        for packet in a.encode(aframe):
            out.mux(packet)
    for packet in a.encode(None):
        out.mux(packet)

    out.close()
    inp.close()
    print(dst.name, round(dst.stat().st_size / 1024 / 1024, 2), "MB")


if __name__ == "__main__":
    transcode(OUT / "hoshiori-recruit-16x9.mp4", 1280, 720, False)
    transcode(OUT / "hoshiori-recruit-9x16.mp4", 1080, 1920, True)
