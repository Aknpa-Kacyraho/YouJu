"""为星织 UR 招募动画合成纯音效（无音乐），输出带 Opus 音轨的 WebM。

设计依据：GPT 的 5.4 秒纯音效方案 MVP。
五个核心声音：空间开启、行星触碰、眼瞳共鸣、星系释放、UR 确认。
不写 BGM、不写旋律、不做节奏 loop。

输出：
  art-src/ur/hoshiori-recruit-sfx.wav
  art-src/ur/hoshiori-recruit-sfx.webm
"""

from __future__ import annotations

from fractions import Fraction
from pathlib import Path

import av
import numpy as np
from scipy import signal
from scipy.io import wavfile

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "public" / "art" / "ur" / "hoshiori-recruit.webm"
OUT = ROOT / "art-src" / "ur" / "hoshiori-recruit-sfx.webm"
WAV = ROOT / "art-src" / "ur" / "hoshiori-recruit-sfx.wav"

SR = 48000
FPS = 30
DURATION = 5.4
N = int(SR * DURATION)


def adsr(n: int, attack: float, decay: float, release: float | None = None) -> np.ndarray:
    """简化 ADSR：attack 线性起，decay 到 0，尾部再补一段 release 淡出。"""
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


def sine_sweep(
    f0: float,
    f1: float,
    duration: float,
    attack: float,
    decay: float,
    gain: float,
    release: float | None = None,
) -> np.ndarray:
    """指数滑频正弦。"""
    n = int(duration * SR)
    t = np.arange(n) / SR
    if f1 != f0:
        freq = f0 * (f1 / f0) ** (t / duration)
    else:
        freq = np.full(n, f0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    return np.sin(phase) * adsr(n, attack, decay, release) * gain


def triangle_sweep(
    f0: float,
    f1: float,
    duration: float,
    attack: float,
    decay: float,
    gain: float,
    release: float | None = None,
) -> np.ndarray:
    n = int(duration * SR)
    t = np.arange(n) / SR
    freq = f0 * (f1 / f0) ** (t / duration) if f1 != f0 else np.full(n, f0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    return signal.sawtooth(phase, width=0.5) * adsr(n, attack, decay, release) * gain


def noise_burst(
    duration: float,
    lo: float,
    hi: float,
    attack: float,
    decay: float,
    gain: float,
    seed: int,
    release: float | None = None,
) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int(duration * SR)
    x = rng.standard_normal(n)
    sos = signal.butter(4, [lo / (SR / 2), hi / (SR / 2)], btype="band", output="sos")
    x = signal.sosfilt(sos, x)
    return x * adsr(n, attack, decay, release) * gain


def low_pass(x: np.ndarray, cutoff: float) -> np.ndarray:
    sos = signal.butter(2, cutoff / (SR / 2), btype="low", output="sos")
    return signal.sosfilt(sos, x)


def reverb(mono: np.ndarray, wet: float, taps: int = 4, delay: float = 0.037, feedback: float = 0.25) -> np.ndarray:
    """简单多抽头反馈延迟，避免长混响把声音变浑浊。"""
    d = int(delay * SR)
    out = mono.copy()
    for k in range(1, taps + 1):
        if k * d >= len(mono):
            break
        shifted = np.zeros_like(mono)
        shifted[k * d:] = mono[:-k * d] * (feedback**k)
        out += low_pass(shifted, 5500.0)
    return mono * (1.0 - wet) + out * wet


def layer(*signals: np.ndarray) -> np.ndarray:
    """把不同长度的音效层补零对齐后相加。"""
    n = max(len(s) for s in signals)
    out = np.zeros(n, dtype=np.float64)
    for s in signals:
        out[: len(s)] += s
    return out


def add(mix: np.ndarray, mono: np.ndarray, start: float, pan: float = 0.0, gain: float = 1.0) -> None:
    """按等功率声像叠加单声道音效。"""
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

    # 0.05 空间开启：很远的空间被打开，不做低音炮。
    open_sound = reverb(
        sine_sweep(75.0, 110.0, 0.40, 0.08, 0.32, gain=0.05, release=0.12),
        wet=0.18,
        taps=4,
        delay=0.041,
        feedback=0.22,
    )
    add(mix, open_sound, 0.05, pan=0.0)

    # 2.30 指尖触碰行星：干净的玻璃接触瞬态，保持中央。
    touch = layer(
        sine_sweep(1200.0, 950.0, 0.38, 0.002, 0.16, gain=0.34, release=0.22),
        triangle_sweep(2400.0, 2200.0, 0.16, 0.002, 0.15, gain=0.045),
        noise_burst(0.09, 3000.0, 7000.0, 0.002, 0.088, gain=0.10, seed=11),
    )
    add(mix, reverb(touch, wet=0.12, taps=4, delay=0.037, feedback=0.24), 2.30, pan=0.0)

    # 3.20 眼瞳共鸣：像一颗很小的冰晶被点亮，不是连续铃铛。
    eye = layer(
        sine_sweep(3100.0, 3100.0, 0.32, 0.003, 0.22, gain=0.115, release=0.09),
        sine_sweep(4700.0, 4700.0, 0.20, 0.003, 0.18, gain=0.022, release=0.06),
    )
    add(mix, reverb(eye, wet=0.08, taps=3, delay=0.033, feedback=0.20), 3.20, pan=0.0)

    # 3.70 星系释放：低频瞬态 + 中频释放感 + 高频星丝向外扩展。
    release = layer(
        sine_sweep(85.0, 65.0, 0.50, 0.002, 0.25, gain=0.30, release=0.25),
        sine_sweep(450.0, 700.0, 0.35, 0.002, 0.20, gain=0.075, release=0.15),
        noise_burst(0.32, 3000.0, 6000.0, 0.002, 0.30, gain=0.12, seed=23),
    )
    add(mix, reverb(release, wet=0.14, taps=5, delay=0.043, feedback=0.26), 3.70, pan=0.0)

    # 4.65 UR 确认：比高潮小很多，只是结果确认。
    confirm = layer(
        sine_sweep(2100.0, 2100.0, 0.25, 0.002, 0.17, gain=0.10, release=0.08),
        triangle_sweep(3700.0, 3700.0, 0.14, 0.002, 0.13, gain=0.018),
    )
    add(mix, reverb(confirm, wet=0.08, taps=3, delay=0.031, feedback=0.18), 4.65, pan=0.0)

    # 3.55–3.65 强制静音：先把 3.50–3.55 淡出，再清空 0.1 秒。
    fade_start = int(3.50 * SR)
    mute_start = int(3.55 * SR)
    mute_end = int(3.65 * SR)
    mix[fade_start:mute_start] *= np.linspace(1.0, 0.0, mute_start - fade_start)[:, None]
    mix[mute_start:mute_end] = 0.0

    # 峰值保护：不整体拉满，只在高潮超过 -1dBFS 时压下来。
    peak = float(np.max(np.abs(mix)))
    ceiling = 10.0 ** (-1.0 / 20.0)
    if peak > ceiling:
        mix *= ceiling / peak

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
    video.options = {"crf": "31", "b:v": "0", "deadline": "good", "cpu-used": "2"}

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
        block = planar[:, start : start + chunk_size]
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
