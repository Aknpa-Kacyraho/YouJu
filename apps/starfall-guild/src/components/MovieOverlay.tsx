import { useEffect, useRef, useState } from "react";
import type { Rarity } from "../game/content";

export function MovieOverlay({
  movie,
  name,
  title,
  rarity,
  mode = "recruit",
  onDone,
}: {
  movie: string;
  name?: string;
  title?: string;
  rarity?: Rarity;
  mode?: "recruit" | "pv";
  onDone: () => void;
}) {
  const [skipReady, setSkipReady] = useState(false);
  const [ready, setReady] = useState(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const timer = window.setTimeout(() => setSkipReady(true), 1600);
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onDoneRef.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-[70] cursor-pointer overflow-hidden bg-[#03040a]"
      role="dialog"
      aria-modal="true"
      aria-label={mode === "pv" ? "角色 PV" : "招募演出"}
      onClick={() => {
        if (skipReady) onDone();
      }}
    >
      <div className="summon-stars opacity-25" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(216,181,106,0.2),transparent_58%)]" />
      <div
        className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#03040a] transition-opacity duration-500 ${
          ready ? "opacity-0" : "opacity-100"
        }`}
      >
        <div className="h-28 w-28 animate-spin rounded-full border border-gold/20 border-t-gold/70 [animation-duration:3s]" />
        <div className="absolute h-20 w-20 rounded-full bg-[radial-gradient(circle,rgba(255,236,196,0.28),transparent_70%)]" />
        <p className="relative mt-5 text-[10px] tracking-[0.4em] text-gold/55">
          星门开启中…
        </p>
      </div>

      <div className="relative z-10 flex h-full w-full flex-col items-center justify-center px-5 sm:p-0">
        <div className="mb-5 text-center sm:hidden">
          <p className="text-[10px] tracking-[0.4em] text-gold/55">
            {mode === "pv" ? "角色 PV" : "星海回应 · 招募演出"}
          </p>
          <p className="mt-2 font-display text-5xl text-gold drop-shadow-[0_2px_18px_rgba(216,181,106,0.35)]">
            {rarity ?? "UR"}
          </p>
          {name && (
            <p className="mt-1 font-display text-2xl text-parchment">{name}</p>
          )}
          {title && (
            <p className="mt-1 text-[10px] tracking-[0.3em] text-parchment/45">
              {title}
            </p>
          )}
        </div>

        <div className="w-full overflow-hidden rounded-2xl border border-gold/30 bg-black shadow-[0_0_70px_rgba(216,181,106,0.18)] sm:h-full sm:rounded-none sm:border-0 sm:shadow-none">
          <video
            src={movie}
            autoPlay
            playsInline
            preload="auto"
            disablePictureInPicture
            onCanPlay={(event) => {
              setReady(true);
              void event.currentTarget.play().catch(() => {});
            }}
            onPlaying={() => setReady(true)}
            onEnded={onDone}
            onError={onDone}
            className={`aspect-video w-full object-cover transition-opacity duration-500 sm:aspect-auto sm:h-full sm:object-contain ${
              ready ? "opacity-100" : "opacity-0"
            }`}
          />
        </div>

        <p className="mt-5 max-w-xs text-center text-[11px] leading-6 text-parchment/50 sm:hidden">
          {mode === "pv"
            ? "被观测的星，也会回应注视。"
            : "星辉落在掌心，命运应召而来。"}
        </p>
      </div>

      {skipReady && (
        <p className="pointer-events-none absolute bottom-5 right-6 z-20 text-[10px] tracking-[0.3em] text-white/40">
          点击跳过
        </p>
      )}
    </div>
  );
}
