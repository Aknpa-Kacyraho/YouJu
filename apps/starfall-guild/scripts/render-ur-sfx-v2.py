"""星织 UR 招募动画 v2 的纯音效（无音乐）。

按 GPT 的完整时间轴：星门 → 触碰 → 眼部 → 释放 → 收束 → UR 确认。
3.55–3.65 秒强制静音，只保留 0.1 秒的声音断层。

输出：
  art-src/ur/hoshiori-recruit-v2-sfx.wav
  art-src/ur/hoshiori-recruit-v2-sfx.webm
"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-src" / "ur" / "hoshiori-recruit-v2.webm"
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-v2-sfx.webm"
WAV = ROOT / "art-src" / "ur" / "hoshiori-recruit-v2-sfx.wav"

SR = 48000
FPS = 30
DURATION = 5.4
N = int(SR * DURATION)


def adsr(n: int, attack: float, decay: float, release: float | None = None) -> np.ndarray:
    if release is None:
        release = decay
    a = min(max(1, int(attack * SR)), n)
    d = max(1, int(decay * SR))
    r = max(1, int(release * SR))

    env = np.zeros(n, dtype=np.float64)
    env[:a] = np.linspace(0.0, 1.0, a, endpoint=False)
    d_end = min(a + d, n)
    if d_end > a:
        env[a:d_end] = np.linspace(1.0, 0.0, d_end - a, endpoint=False)

    r_start = max(d_end, n - r)
    if r_start < n:
        start_value = env[r_start - 1] if r_start > 0 else 0.0
        env[r_start:] = np.linspace(start_value, 0.0, n - r_start)
    return env


def tone(f0: float, f1: float, duration: float, attack: float, decay: float, gain: float, wave: str = "sine") -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    freq = f0 * (f1 / f0) ** (t / duration) if f1 != f0 else np.full(n, f0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    if wave == "triangle":
        raw = signal.sawtooth(phase, width=0.5)
    else:
        raw = np.sin(phase)
    return raw * adsr(n, attack, decay) * gain


def noise(duration: float, lo: float, hi: float, attack: float, decay: float, gain: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(duration * SR)
    x = rng.standard_normal(n)
    sos = signal.butter(4, [lo / (SR / 2), hi / (SR / 2)], btype="band", output="sos")
    x = signal.sosfilt(sos, x)
    return x * adsr(n, attack, decay) * gain


def low_pass(x: np.ndarray, cutoff: float) -> np.ndarray:
    sos = signal.butter(2, cutoff / (SR / 2), btype="low", output="sos")
    return signal.sosfilt(sos, x)


def layer(*signals: np.ndarray) -> np.ndarray:
    n = max(len(s) for s in signals)
    out = np.zeros(n, dtype=np.float64)
    for s in signals:
        out[: len(s)] += s
    return out


def reverb(mono: np.ndarray, wet: float, taps: int = 4, delay: float = 0.037, feedback: float = 0.25) -> np.ndarray:
    d = int(delay * SR)
    out = mono.copy()
    for k in range(1, taps + 1):
        if k * d >= len(mono):
            break
        shifted = np.zeros_like(mono)
        shifted[k * d:] = mono[:-k * d] * (feedback**k)
        out += low_pass(shifted, 5500.0)
    return mono * (1.0 - wet) + out * wet


def add(mix: np.ndarray, mono: np.ndarray, start: float, pan: float = 0.0, gain: float = 1.0) -> None:
    s = int(round(start * SR))
    if s >= len(mix):
        return
    e = min(s + len(mono), len(mix))
    if e <= s:
        return
    chunk = mono[: e - s]
    p = float(np.clip(pan, -1.0, 1.0))
    left = np.cos((p + 1.0) * np.pi / 4.0)
    right = np.sin((p + 1.0) * np.pi / 4.0)
    mix[s:e, 0] += chunk * left * gain
    mix[s:e, 1] += chunk * right * gain


def build_mix() -> np.ndarray:
    mix = np.zeros((N, 2), dtype=np.float64)

    # 0.00 空间开启
    add(mix, reverb(tone(75, 110, 0.40, 0.08, 0.32, 0.045), 0.18, 4, 0.041, 0.22), 0.00)
    # 0.20 远处星尘
    add(mix, reverb(noise(0.22, 3000, 8000, 0.02, 0.2, 0.035, 101), 0.12, 3, 0.037, 0.2), 0.20, -0.55)
    # 0.45 / 0.60 星丝
    add(mix, reverb(tone(2000, 3200, 0.20, 0.005, 0.195, 0.06), 0.10, 3, 0.033, 0.2), 0.45, -0.65)
    add(mix, reverb(tone(2400, 3800, 0.18, 0.005, 0.175, 0.055), 0.10, 3, 0.035, 0.2), 0.60, 0.65)
    # 0.80 交点确认
    add(mix, reverb(tone(3200, 3200, 0.12, 0.002, 0.118, 0.045), 0.08, 3, 0.031, 0.18), 0.80)
    # 1.00 星门展开
    gate = layer(
        tone(80, 160, 0.32, 0.05, 0.27, 0.08),
        tone(500, 1500, 0.28, 0.05, 0.23, 0.03),
        noise(0.25, 3000, 6000, 0.05, 0.2, 0.04, 102),
    )
    add(mix, reverb(gate, 0.16, 5, 0.043, 0.24), 1.00)
    # 1.25 星门确认
    add(mix, reverb(tone(3500, 3500, 0.12, 0.002, 0.118, 0.04), 0.10, 3, 0.029, 0.18), 1.25)
    # 1.35 空间转场
    add(mix, reverb(tone(180, 700, 0.20, 0.02, 0.18, 0.05), 0.14, 4, 0.039, 0.22), 1.35)
    # 1.70 星轨经过
    add(mix, reverb(noise(0.35, 1000, 4000, 0.08, 0.27, 0.03, 103), 0.12, 4, 0.045, 0.2), 1.70, -0.2)
    # 2.05 聚焦
    add(mix, reverb(tone(250, 900, 0.18, 0.07, 0.11, 0.04), 0.10, 4, 0.041, 0.2), 2.05)
    # 2.20 接触点亮
    spark = layer(
        tone(2800, 2800, 0.08, 0.002, 0.078, 0.07),
        tone(4200, 4200, 0.06, 0.002, 0.058, 0.015, "triangle"),
    )
    add(mix, reverb(spark, 0.10, 3, 0.031, 0.18), 2.20)
    # 2.30 行星触碰
    touch = layer(
        tone(1200, 950, 0.38, 0.002, 0.16, 0.30),
        tone(2400, 2200, 0.16, 0.002, 0.15, 0.04, "triangle"),
        noise(0.09, 3000, 7000, 0.002, 0.088, 0.08, 104),
    )
    add(mix, reverb(touch, 0.12, 4, 0.037, 0.24), 2.30)
    # 2.40 裂纹扩散
    add(mix, reverb(noise(0.30, 1200, 5000, 0.03, 0.27, 0.05, 105), 0.18, 4, 0.043, 0.24), 2.40)
    # 2.48 星丝附着
    add(mix, reverb(tone(2500, 6000, 0.14, 0.003, 0.137, 0.05), 0.10, 3, 0.035, 0.2), 2.48, 0.3)
    # 2.70 镜头跟随
    add(mix, reverb(noise(0.22, 600, 3000, 0.03, 0.19, 0.03, 106), 0.10, 3, 0.039, 0.2), 2.70, -0.3)
    # 3.15 眼瞳共鸣
    eye = layer(
        tone(3100, 3100, 0.32, 0.003, 0.22, 0.10),
        tone(4700, 4700, 0.20, 0.003, 0.18, 0.02),
    )
    add(mix, reverb(eye, 0.08, 3, 0.033, 0.2), 3.15)
    # 3.38 光扫
    add(mix, reverb(noise(0.12, 3000, 7000, 0.005, 0.115, 0.025, 107), 0.08, 3, 0.031, 0.18), 3.38, 0.2)
    # 3.65 星系释放
    release = layer(
        tone(85, 65, 0.50, 0.002, 0.25, 0.28),
        tone(450, 700, 0.35, 0.002, 0.20, 0.07),
        noise(0.32, 3000, 6000, 0.002, 0.30, 0.10, 108),
    )
    add(mix, reverb(release, 0.14, 5, 0.043, 0.26), 3.65)
    # 3.78 星丝向外延伸（左右两条）
    add(mix, reverb(tone(1500, 3000, 0.30, 0.015, 0.285, 0.04), 0.12, 4, 0.041, 0.22), 3.78, -0.55)
    add(mix, reverb(tone(2200, 4500, 0.28, 0.015, 0.265, 0.035), 0.12, 4, 0.039, 0.22), 3.80, 0.55)
    # 4.00 空间余波
    add(mix, reverb(tone(150, 900, 0.50, 0.06, 0.44, 0.045), 0.20, 5, 0.047, 0.24), 4.00)
    # 4.15 星尘回落
    add(mix, reverb(noise(0.25, 3000, 8000, 0.02, 0.23, 0.03, 109), 0.10, 3, 0.037, 0.2), 4.15, 0.2)
    # 4.65 UR 确认
    confirm = layer(
        tone(2100, 2100, 0.25, 0.002, 0.17, 0.09),
        tone(3700, 3700, 0.14, 0.002, 0.13, 0.015, "triangle"),
    )
    add(mix, reverb(confirm, 0.08, 3, 0.031, 0.18), 4.65)

    # 3.55–3.65 强制静音
    fade_start = int(3.50 * SR)
    mute_start = int(3.55 * SR)
    mute_end = int(3.65 * SR)
    mix[fade_start:mute_start] *= np.linspace(1.0, 0.0, mute_start - fade_start)[:, None]
    mix[mute_start:mute_end] = 0.0

    peak = float(np.max(np.abs(mix)))
    target = 10.0 ** (-3.5 / 20.0)
    if peak > 1e-9:
        mix *= target / peak
    return mix


def write_wav(mix: np.ndarray) -> None:
    WAV.parent.mkdir(parents=True, exist_ok=True)
    pcm = np.clip(mix * 32767.0, -32768, 32767).astype(np.int16)
    wavfile.write(WAV, SR, pcm)


def mux_video(mix: np.ndarray) -> None:
    inp = av.open(str(SRC))
    in_video = inp.streams.video[0]

    out = av.open(str(OUT), "w", format="webm")
    video = out.add_stream("libvpx-vp9", rate=FPS)
    video.width = in_video.codec_context.width
    video.height = in_video.codec_context.height
    video.pix_fmt = "yuv420p"
    video.options = {"crf": "30", "b:v": "0", "deadline": "good", "cpu-used": "2"}

    audio = out.add_stream("libopus", rate=SR)
    audio.layout = "stereo"
    audio.bit_rate = 128000

    for index, frame in enumerate(inp.decode(in_video)):
        frame.pts = index
        frame.time_base = Fraction(1, FPS)
        for packet in video.encode(frame):
            out.mux(packet)
    for packet in video.encode(None):
        out.mux(packet)

    planar = np.ascontiguousarray(mix.astype(np.float32).T)
    chunk_size = 960
    pts = 0
    for start in range(0, N, chunk_size):
        block = np.ascontiguousarray(planar[:, start : start + chunk_size], dtype=np.float32)
        if block.shape[1] < chunk_size:
            block = np.pad(block, ((0, 0), (0, chunk_size - block.shape[1])))
            block = np.ascontiguousarray(block, dtype=np.float32)
        frame = av.AudioFrame.from_ndarray(block, format="fltp", layout="stereo")
        frame.sample_rate = SR
        frame.pts = pts
        frame.time_base = Fraction(1, SR)
        pts += chunk_size
        for packet in audio.encode(frame):
            out.mux(packet)
    for packet in audio.encode(None):
        out.mux(packet)

    out.close()
    inp.close()


def main() -> None:
    mix = build_mix()
    write_wav(mix)

    peak = float(np.max(np.abs(mix)))
    rms = float(np.sqrt(np.mean(mix**2)))
    mute = mix[int(3.55 * SR) : int(3.65 * SR)]
    print(f"peak {20 * np.log10(max(peak, 1e-12)):.2f} dBFS")
    print(f"rms  {20 * np.log10(max(rms, 1e-12)):.2f} dBFS")
    print(f"3.55-3.65 max abs: {float(np.max(np.abs(mute))):.8f}")

    mux_video(mix)
    print(f"{OUT.name} {round(OUT.stat().st_size / 1024 / 1024, 2)}MB")
    print(f"{WAV.name} {round(WAV.stat().st_size / 1024 / 1024, 2)}MB")


if __name__ == "__main__":
    main()
