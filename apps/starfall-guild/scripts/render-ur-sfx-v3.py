"""星织 UR 招募动画 v3 的纯音效（无音乐）。

新版结构：黑场剪影 → 光扫上色 → 角色右移 → UR 确认。
没有 BGM、旋律、和弦；3.55 秒后只剩余韵。

输出：
  art-src/ur/hoshiori-recruit-v3-sfx.wav
  art-src/ur/hoshiori-recruit-v3-sfx.webm
"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "art-src" / "ur" / "hoshiori-recruit-v3.webm"
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-v3-sfx.webm"
WAV = ROOT / "art-src" / "ur" / "hoshiori-recruit-v3-sfx.wav"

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
    raw = signal.sawtooth(phase, width=0.5) if wave == "triangle" else np.sin(phase)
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

    # 0.00 黑色显影：低沉、缓慢
    add(mix, reverb(tone(70, 100, 1.2, 0.3, 0.9, 0.06), 0.2, 4, 0.045, 0.22), 0.00)
    # 0.35 轮廓出现：极轻的高频空气声
    add(mix, reverb(noise(0.3, 2000, 4000, 0.05, 0.25, 0.03, 201), 0.12, 3, 0.039, 0.2), 0.35, -0.3)
    # 1.15 蓄势：低中频聚焦
    add(mix, reverb(tone(200, 600, 0.3, 0.1, 0.2, 0.05), 0.15, 4, 0.041, 0.22), 1.15)
    # 1.45 揭晓启动：低频冲击 + 高频扫频 + 晶体
    reveal = layer(
        tone(80, 60, 0.35, 0.002, 0.2, 0.30),
        noise(0.4, 1000, 6000, 0.005, 0.35, 0.08, 202),
        tone(2500, 2500, 0.15, 0.002, 0.14, 0.06),
    )
    add(mix, reverb(reveal, 0.16, 5, 0.043, 0.24), 1.45)
    # 1.60–2.30 上色光扫：左右两条噪声，随光带展开
    add(mix, reverb(noise(0.6, 1200, 5000, 0.05, 0.55, 0.045, 203), 0.12, 4, 0.043, 0.22), 1.60, -0.35)
    add(mix, reverb(noise(0.6, 1500, 6000, 0.08, 0.52, 0.04, 204), 0.12, 4, 0.047, 0.22), 1.85, 0.35)
    # 2.30 全彩确认
    full = layer(
        tone(2800, 2800, 0.16, 0.002, 0.15, 0.07),
        tone(4200, 4200, 0.10, 0.002, 0.09, 0.02, "triangle"),
    )
    add(mix, reverb(full, 0.1, 3, 0.031, 0.18), 2.30)
    # 2.45 角色右移：轻微左右声像移动
    add(mix, reverb(noise(0.35, 600, 2500, 0.04, 0.31, 0.028, 205), 0.1, 3, 0.039, 0.2), 2.45, -0.4)
    add(mix, reverb(noise(0.3, 700, 2800, 0.04, 0.26, 0.024, 206), 0.1, 3, 0.041, 0.2), 2.60, 0.4)
    # 2.80 UR 确认
    confirm = layer(
        tone(2000, 2000, 0.22, 0.002, 0.18, 0.08),
        tone(3600, 3600, 0.14, 0.002, 0.13, 0.016, "triangle"),
    )
    add(mix, reverb(confirm, 0.08, 3, 0.031, 0.18), 2.80)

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
    print(f"peak {20 * np.log10(max(peak, 1e-12)):.2f} dBFS")
    print(f"rms  {20 * np.log10(max(rms, 1e-12)):.2f} dBFS")

    mux_video(mix)
    print(f"{OUT.name} {round(OUT.stat().st_size / 1024 / 1024, 2)}MB")
    print(f"{WAV.name} {round(WAV.stat().st_size / 1024 / 1024, 2)}MB")


if __name__ == "__main__":
    main()
