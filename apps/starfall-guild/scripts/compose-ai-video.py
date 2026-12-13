"""把豆包生成的星织视频处理成游戏用招募动画。

- 取源视频 2.0–7.4 秒（5.4 秒）
- 四角水印 inpaint
- 缩放到 960×540
- 叠加左侧 UR / 星织 / 星灵 / 称号 / 核心句
- 输出无音轨 WebM（音效单独混入）

输出：art-src/ur/doubao/hoshiori-ai-v1.webm
"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av
import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-src" / "ur" / "doubao" / "hoshiori_ai_01.mp4"
OUT = ROOT / "art-src" / "ur" / "doubao" / "hoshiori-ai-v1-original.webm"

SRC_START = 2.0
DURATION = 5.4
FPS = 30
OUT_W, OUT_H = 960, 540

FONT_SERIF = "C:/Windows/Fonts/georgia.ttf"
FONT_CN_BOLD = "C:/Windows/Fonts/msyhbd.ttc"


def text_layer(text: str, typeface: ImageFont.FreeTypeFont, fill=None, gradient=None, glow_color=None, glow_radius=10):
    pad = 24
    bbox = typeface.getbbox(text)
    width = bbox[2] - bbox[0]
    height = bbox[3] - bbox[1]
    mask = Image.new("L", (width + pad * 2, height + pad * 2), 0)
    draw = ImageDraw.Draw(mask)
    draw.text((pad - bbox[0], pad - bbox[1]), text, font=typeface, fill=255)

    if gradient:
        top, bottom = gradient
        rows = np.zeros((mask.height, 1, 3), dtype=np.uint8)
        for y in range(mask.height):
            ratio = y / max(1, mask.height - 1)
            rows[y, 0] = [int(top[c] + (bottom[c] - top[c]) * ratio) for c in range(3)]
        color_image = Image.fromarray(rows, "RGB").resize(mask.size)
        img = Image.new("RGBA", mask.size, (0, 0, 0, 0))
        img.paste(color_image, (0, 0), mask)
    else:
        img = Image.new("RGBA", mask.size, fill)
        img.putalpha(mask)

    if glow_color:
        glow_mask = mask.filter(ImageFilter.GaussianBlur(glow_radius))
        glow = Image.new("RGBA", mask.size, glow_color)
        glow.putalpha(glow_mask.point(lambda v: int(v * 0.8)))
        img = Image.alpha_composite(glow, img)
    return img


def paste_alpha(canvas: Image.Image, layer: Image.Image, x: float, y: float, alpha: float = 1.0):
    if alpha <= 0.002:
        return
    if alpha < 0.999:
        layer = layer.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * alpha)))
    canvas.alpha_composite(layer, (int(x), int(y)))


def smooth(v: float) -> float:
    v = max(0.0, min(1.0, v))
    return v * v * (3 - 2 * v)


UR_TEXT = text_layer("UR", ImageFont.truetype(FONT_SERIF, 132), None, ((255, 255, 255), (130, 200, 250)), (170, 228, 255, 180), 16)
LABEL_TEXT = text_layer("UR · 星灵", ImageFont.truetype(FONT_CN_BOLD, 17), (190, 232, 255, 225))
NAME_TEXT = text_layer("星织", ImageFont.truetype(FONT_CN_BOLD, 58), (250, 254, 255, 255), glow_color=(170, 225, 255, 150), glow_radius=10)
TITLE_TEXT = text_layer("星丝的编织者", ImageFont.truetype(FONT_CN_BOLD, 24), (176, 226, 255, 245))
QUOTE1 = text_layer("她能让星星改变轨迹，", ImageFont.truetype(FONT_CN_BOLD, 17), (214, 234, 250, 190))
QUOTE2 = text_layer("却不能替它决定终点。", ImageFont.truetype(FONT_CN_BOLD, 17), (214, 234, 250, 190))

SHADE = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
sd = ImageDraw.Draw(SHADE)
for i in range(70):
    a = int(80 * (1 - i / 70))
    sd.rectangle([0, 0, int(OUT_W * 0.46) - i * 5, OUT_H], fill=(2, 3, 8, a))
SHADE = SHADE.filter(ImageFilter.GaussianBlur(22))


def remove_watermark(img: np.ndarray) -> np.ndarray:
    h, w = img.shape[:2]
    mask = np.zeros((h, w), np.uint8)
    regions = [(0, 0, 320, 120), (w - 320, 0, w, 120), (0, h - 120, 320, h), (w - 320, h - 120, w, h)]
    for (x0, y0, x1, y1) in regions:
        roi = img[y0:y1, x0:x1]
        gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
        m = ((gray > 135) & (hsv[:, :, 1] < 85)).astype(np.uint8) * 255
        m = cv2.dilate(m, np.ones((7, 7), np.uint8), iterations=2)
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], m)
    if int((mask > 0).sum()) < 50:
        return img
    return cv2.inpaint(img, mask, 6, cv2.INPAINT_TELEA)


def load_audio(path: Path, start: float, duration: float) -> np.ndarray:
    """读取源视频音轨，重采样到 48kHz 立体声，并截取指定区间。"""
    inp = av.open(str(path))
    stream = inp.streams.audio[0]
    resampler = av.AudioResampler(format="fltp", layout="stereo", rate=48000)
    chunks = []
    for frame in inp.decode(stream):
        for f in resampler.resample(frame):
            chunks.append(f.to_ndarray())
    for f in resampler.resample(None):
        chunks.append(f.to_ndarray())
    audio = np.concatenate(chunks, axis=1)
    s = int(start * 48000)
    e = s + int(duration * 48000)
    if audio.shape[1] < e:
        audio = np.pad(audio, ((0, 0), (0, e - audio.shape[1])))
    inp.close()
    return np.ascontiguousarray(audio[:, s:e])


def render_text(canvas: Image.Image, t: float) -> None:
    shade_p = smooth((t - 1.0) / 0.5)
    if shade_p > 0:
        layer = SHADE.copy()
        layer.putalpha(layer.getchannel("A").point(lambda v: int(v * shade_p)))
        canvas.alpha_composite(layer)

    ur_p = smooth((t - 1.15) / 0.2)
    if ur_p > 0:
        x = 80 + 20 * ur_p
        paste_alpha(canvas, UR_TEXT, x, 95, ur_p)

    name_p = smooth((t - 1.35) / 0.25)
    if name_p > 0:
        paste_alpha(canvas, NAME_TEXT, 58, 245, name_p)

    label_p = smooth((t - 1.55) / 0.16)
    paste_alpha(canvas, LABEL_TEXT, 64, 318, label_p)

    title_p = smooth((t - 1.85) / 0.3)
    if title_p > 0:
        paste_alpha(canvas, TITLE_TEXT, 64, 368, title_p)
        if title_p > 0.1:
            line = Image.new("RGBA", (int(120 * title_p), 1), (160, 220, 255, int(80 * title_p)))
            canvas.alpha_composite(line, (64, 410))

    quote_p = smooth((t - 2.8) / 0.4)
    if quote_p > 0:
        paste_alpha(canvas, QUOTE1, 64, 432, quote_p)
        paste_alpha(canvas, QUOTE2, 64, 458, quote_p)


def main() -> None:
    inp = av.open(str(SRC))
    in_v = inp.streams.video[0]
    in_v.thread_type = "AUTO"

    out = av.open(str(OUT), "w", format="webm")
    stream = out.add_stream("libvpx-vp9", rate=FPS)
    stream.width = OUT_W
    stream.height = OUT_H
    stream.pix_fmt = "yuv420p"
    stream.time_base = Fraction(1, FPS)
    stream.options = {"crf": "28", "b:v": "0", "deadline": "good", "cpu-used": "2"}

    start_frame = int(SRC_START * FPS)
    total = int(DURATION * FPS)
    written = 0

    audio_data = load_audio(SRC, SRC_START, DURATION)
    audio_stream = out.add_stream("libopus", rate=48000)
    audio_stream.layout = "stereo"
    audio_stream.bit_rate = 128000

    for idx, frame in enumerate(inp.decode(in_v)):
        if idx < start_frame:
            continue
        if written >= total:
            break

        img = frame.to_ndarray(format="bgr24")
        img = remove_watermark(img)
        img = cv2.resize(img, (OUT_W, OUT_H), interpolation=cv2.INTER_AREA)
        rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

        t = written / FPS
        canvas = Image.fromarray(rgb, "RGB").convert("RGBA")
        render_text(canvas, t)

        # 开头白光淡出
        if t < 0.35:
            flash = 1 - smooth(t / 0.35)
            canvas.alpha_composite(Image.new("RGBA", (OUT_W, OUT_H), (235, 248, 255, int(255 * 0.85 * flash))))
        # 结尾轻微暗角收束
        if t > 5.0:
            fade = smooth((t - 5.0) / 0.4) * 0.25
            canvas.alpha_composite(Image.new("RGBA", (OUT_W, OUT_H), (2, 4, 10, int(255 * fade))))

        out_frame = av.VideoFrame.from_image(canvas.convert("RGB"))
        out_frame.pts = written
        out_frame.time_base = Fraction(1, FPS)
        for packet in stream.encode(out_frame):
            out.mux(packet)
        written += 1
        if written % 30 == 0:
            print(f"frame {written}/{total}")

    for packet in stream.encode(None):
        out.mux(packet)

    # 原片音轨（2.0–7.4s）
    chunk_size = 960
    pts = 0
    for start in range(0, audio_data.shape[1], chunk_size):
        block = audio_data[:, start : start + chunk_size]
        if block.shape[1] < chunk_size:
            block = np.pad(block, ((0, 0), (0, chunk_size - block.shape[1])))
        block = np.ascontiguousarray(block, dtype=np.float32)
        aframe = av.AudioFrame.from_ndarray(block, format="fltp", layout="stereo")
        aframe.sample_rate = 48000
        aframe.pts = pts
        aframe.time_base = Fraction(1, 48000)
        pts += chunk_size
        for packet in audio_stream.encode(aframe):
            out.mux(packet)
    for packet in audio_stream.encode(None):
        out.mux(packet)

    out.close()
    inp.close()
    print(f"{OUT.name} {round(OUT.stat().st_size / 1024 / 1024, 2)}MB, {written} frames")


if __name__ == "__main__":
    main()
