let audioContext: AudioContext | null = null;
let muted = false;

function context(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioContext) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    audioContext = new Ctor();
  }
  if (audioContext.state === "suspended") {
    void audioContext.resume();
  }
  return audioContext;
}

interface ToneOptions {
  type?: OscillatorType;
  gain?: number;
  endFreq?: number;
}

function tone(frequency: number, duration: number, options: ToneOptions = {}) {
  if (muted) return;
  const ctx = context();
  if (!ctx) return;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  const volume = options.gain ?? 0.035;
  oscillator.type = options.type ?? "sine";
  oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
  if (options.endFreq) {
    oscillator.frequency.exponentialRampToValueAtTime(
      options.endFreq,
      ctx.currentTime + duration,
    );
  }
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(
    volume,
    ctx.currentTime + 0.012,
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + duration,
  );
  oscillator.connect(gain).connect(ctx.destination);
  oscillator.start();
  oscillator.stop(ctx.currentTime + duration + 0.03);
}

export const sfx = {
  click() {
    tone(760, 0.06, { type: "triangle", gain: 0.03 });
  },
  buy() {
    tone(620, 0.08);
    window.setTimeout(() => tone(930, 0.1), 60);
  },
  upgrade() {
    tone(520, 0.08);
    window.setTimeout(() => tone(780, 0.12), 60);
  },
  pull() {
    tone(220, 0.5, { type: "sawtooth", endFreq: 660, gain: 0.025 });
  },
  reveal() {
    tone(523, 0.12);
    window.setTimeout(() => tone(659, 0.12), 80);
    window.setTimeout(() => tone(784, 0.18), 160);
  },
  error() {
    tone(180, 0.15, { type: "square", gain: 0.02 });
  },
  toggleMute() {
    muted = !muted;
    return muted;
  },
  isMuted() {
    return muted;
  },
};
