import type { ReactNode } from "react";

export type FeaturePanel = "inventory" | "daily" | "leaderboard" | "events";

const ICONS: Record<FeaturePanel, ReactNode> = {
  inventory: (
    <path
      d="M7 8V6a5 5 0 0 1 10 0v2m-9 0h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm3 4h4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  daily: (
    <>
      <path
        d="M9 5h6m-7 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="m9 14 1.8 1.8L15 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  leaderboard: (
    <path
      d="M8 4h8v5a4 4 0 0 1-8 0V4Zm0 2H5v2a3 3 0 0 0 3 3m8-3h3v2a3 3 0 0 1-3 3m-4 1v3m-3 0h6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  events: (
    <>
      <path
        d="M4 10h16v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M3 7h18v3H3V7Zm9 3v11m0-11c-1.6-3.2-5.5-3-5.5-.9 0 1.6 2.1 2 5.5 2m0-1c1.6-3.2 5.5-3 5.5-.9 0 1.6-2.1 2-5.5 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
};

const LABELS: Record<FeaturePanel, string> = {
  inventory: "背包",
  daily: "每日委托",
  leaderboard: "排行榜",
  events: "活动",
};

export function CommandDock({
  onOpen,
  active,
  compact = false,
  dots,
}: {
  onOpen: (feature: FeaturePanel) => void;
  active?: FeaturePanel | null;
  compact?: boolean;
  dots?: Partial<Record<FeaturePanel, boolean>>;
}) {
  const features: FeaturePanel[] = ["inventory", "daily", "leaderboard", "events"];
  return (
    <section
      aria-label="快捷功能"
      className={
        compact
          ? "flex items-stretch gap-1.5"
          : "mt-4 rounded-2xl border border-gold/15 bg-ink/40 p-3"
      }
    >
      {!compact && (
        <p className="mb-2 px-1 text-[10px] tracking-[0.25em] text-gold/55">
          快捷功能
        </p>
      )}
      <div
        className={
          compact ? "flex flex-1 items-stretch gap-1.5" : "grid grid-cols-4 gap-2"
        }
      >
        {features.map((feature) => (
          <button
            key={feature}
            type="button"
            onClick={() => onOpen(feature)}
            aria-haspopup="dialog"
            aria-expanded={active === feature}
            aria-controls={`feature-panel-${feature}`}
            aria-label={
              dots?.[feature] ? `${LABELS[feature]}（有可领取奖励）` : undefined
            }
            className={`group relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[10px] transition ${
              active === feature
                ? "border-gold/35 bg-gold/10 text-gold"
                : "border-white/8 bg-ink/35 text-parchment/55 hover:border-gold/25 hover:text-gold/85"
            }`}
          >
            {dots?.[feature] && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-gold"
              />
            )}
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              aria-hidden="true"
              focusable="false"
            >
              {ICONS[feature]}
            </svg>
            <span className={compact ? "text-[9px]" : ""}>{LABELS[feature]}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
