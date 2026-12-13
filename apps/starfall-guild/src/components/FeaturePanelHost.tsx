import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { FeaturePanel } from "./CommandDock";

const TITLES: Record<FeaturePanel, string> = {
  inventory: "背包",
  daily: "每日委托",
  leaderboard: "全服探索榜",
  events: "活动中心",
};

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function FeaturePanelHost({
  feature,
  onClose,
  children,
}: {
  feature: FeaturePanel | null;
  onClose: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!feature) return;
    previousFocus.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    }, 0);

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusables = [
        ...panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE),
      ].filter((element) => element.offsetParent !== null);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previousFocus.current instanceof HTMLElement) {
        previousFocus.current.focus();
      }
    };
  }, [feature]);

  if (!feature) return null;
  const titleId = `feature-panel-${feature}`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        id={`feature-panel-${feature}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex h-dvh w-full flex-col border-l border-gold/20 bg-[#17130f] shadow-[-20px_0_60px_rgba(0,0,0,0.45)] lg:max-w-[560px]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/8 px-4 py-3">
          <div>
            <p className="text-[9px] tracking-[0.3em] text-gold/45">功能面板</p>
            <h2 id={titleId} className="mt-0.5 font-display text-xl text-parchment">
              {TITLES[feature]}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭面板"
            className="min-h-11 min-w-11 rounded-xl border border-white/10 text-lg text-parchment/50 transition hover:border-gold/25 hover:text-gold"
          >
            ×
          </button>
        </header>
        <div
          key={feature}
          className="flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {children}
        </div>
      </div>
    </div>
  );
}
