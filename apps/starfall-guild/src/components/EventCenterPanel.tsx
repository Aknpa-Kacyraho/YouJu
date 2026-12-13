import { BuildPanel } from "./BuildPanel";
import { OnboardingPanel, type OnboardingTask } from "./OnboardingPanel";
import {
  EVENT_CATEGORY_LABEL,
  pastEventCards,
  type EventAction,
  type EventCard,
  type EventCategory,
} from "../game/events";
import type { BuildState } from "../game/build";

const STATUS_STYLE: Record<EventCard["status"], string> = {
  active: "border-white/10 bg-ink/50 text-parchment/55",
  completed: "border-moss/25 bg-moss/10 text-moss/70",
  ended: "border-white/8 bg-ink/30 text-parchment/30",
};

function StatusBadge({ card }: { card: EventCard }) {
  const style = card.claimable
    ? "border-gold/35 bg-gold/10 text-gold"
    : STATUS_STYLE[card.status];
  return (
    <span
      className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] ${style}`}
    >
      {card.statusLabel}
    </span>
  );
}

function EventCardView({
  card,
  gold,
  loggedIn,
  buildState,
  buildError,
  buildBusy,
  onboarding,
  onOnboardingAction,
  onClaimOnboarding,
  onBuildContribute,
  onBuildClaim,
  onNavigate,
  onLogin,
}: {
  card: EventCard;
  gold: number;
  loggedIn: boolean;
  buildState: BuildState | null;
  buildError: boolean;
  buildBusy: boolean;
  onboarding: {
    tasks: OnboardingTask[];
    done: boolean;
    count: number;
    rewarded: boolean;
  };
  onOnboardingAction: (label: string) => void;
  onClaimOnboarding: () => void;
  onBuildContribute: (points: number) => void;
  onBuildClaim: (tierId: string) => void;
  onNavigate: (action: Extract<EventAction, { kind: "navigate" }>) => void;
  onLogin: () => void;
}) {
  const { definition } = card;
  const navigateAction =
    definition.action.kind === "navigate" ? definition.action : null;
  return (
    <article className="rounded-2xl border border-gold/12 bg-ink/35 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] tracking-[0.2em] text-gold/45">
            {definition.subtitle}
          </p>
          <h3 className="mt-1 font-display text-lg text-parchment">
            {definition.title}
          </h3>
        </div>
        <StatusBadge card={card} />
      </div>
      <p className="mt-1 text-[10px] leading-5 text-parchment/45">
        {definition.rewardSummary}
      </p>
      {card.progressLabel && (
        <p className="mt-1 text-[10px] text-parchment/35">{card.progressLabel}</p>
      )}

      {definition.action.kind === "embed" &&
        definition.action.target === "build" && (
          <div className="mt-3">
            <BuildPanel
              state={buildState}
              error={buildError}
              loggedIn={loggedIn}
              gold={gold}
              busy={buildBusy}
              onLogin={onLogin}
              onContribute={onBuildContribute}
              onClaim={onBuildClaim}
            />
          </div>
        )}

      {definition.action.kind === "embed" &&
        definition.action.target === "onboarding" && (
          <div className="mt-3">
            <OnboardingPanel
              tasks={onboarding.tasks}
              done={onboarding.done}
              count={onboarding.count}
              rewarded={onboarding.rewarded}
              onAction={onOnboardingAction}
              onClaim={onClaimOnboarding}
            />
          </div>
        )}

      {navigateAction && (
        <button
          type="button"
          onClick={() => onNavigate(navigateAction)}
          className="mt-3 min-h-10 rounded-xl border border-gold/25 bg-gold/10 px-4 text-xs text-gold transition hover:bg-gold/20"
        >
          {definition.actionLabel ?? "前往"} →
        </button>
      )}
    </article>
  );
}

export function EventCenterPanel({
  cards,
  section,
  onSectionChange,
  gold,
  loggedIn,
  buildState,
  buildError,
  buildBusy,
  onboarding,
  onOnboardingAction,
  onClaimOnboarding,
  onBuildContribute,
  onBuildClaim,
  onNavigate,
  onLogin,
}: {
  cards: EventCard[];
  section: EventCategory;
  onSectionChange: (section: EventCategory) => void;
  gold: number;
  loggedIn: boolean;
  buildState: BuildState | null;
  buildError: boolean;
  buildBusy: boolean;
  onboarding: {
    tasks: OnboardingTask[];
    done: boolean;
    count: number;
    rewarded: boolean;
  };
  onOnboardingAction: (label: string) => void;
  onClaimOnboarding: () => void;
  onBuildContribute: (points: number) => void;
  onBuildClaim: (tierId: string) => void;
  onNavigate: (action: Extract<EventAction, { kind: "navigate" }>) => void;
  onLogin: () => void;
}) {
  const sections: EventCategory[] = ["limited", "permanent"];
  const visible = cards.filter(
    (card) => card.definition.category === section,
  );
  const past = pastEventCards(cards);

  return (
    <div>
      <div
        role="tablist"
        aria-label="活动分类"
        className="grid grid-cols-2 gap-1 rounded-2xl border border-white/8 bg-ink/40 p-1"
      >
        {sections.map((category) => (
          <button
            key={category}
            id={`event-tab-${category}`}
            type="button"
            role="tab"
            aria-selected={section === category}
            onClick={() => onSectionChange(category)}
            className={`min-h-10 rounded-xl text-[11px] transition ${
              section === category
                ? "bg-gold/15 text-gold"
                : "text-parchment/45 hover:text-parchment/70"
            }`}
          >
            {EVENT_CATEGORY_LABEL[category]}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        aria-labelledby={`event-tab-${section}`}
        className="mt-3 space-y-3"
      >
        {visible.length === 0 && (
          <p className="rounded-2xl border border-white/8 bg-ink/30 px-4 py-6 text-center text-[11px] text-parchment/35">
            {section === "limited"
              ? "本期限时活动已结束，新的活动会在这里出现。"
              : "常驻内容会在这里长期保留。"}
          </p>
        )}
        {visible.map((card) => (
          <EventCardView
            key={card.definition.id}
            card={card}
            gold={gold}
            loggedIn={loggedIn}
            buildState={buildState}
            buildError={buildError}
            buildBusy={buildBusy}
            onboarding={onboarding}
            onOnboardingAction={onOnboardingAction}
            onClaimOnboarding={onClaimOnboarding}
            onBuildContribute={onBuildContribute}
            onBuildClaim={onBuildClaim}
            onNavigate={onNavigate}
            onLogin={onLogin}
          />
        ))}
      </div>

      {past.length > 0 && (
        <details className="mt-4 rounded-2xl border border-white/8 bg-ink/30 p-4">
          <summary className="cursor-pointer text-[11px] text-parchment/45">
            往期活动（{past.length}）
          </summary>
          <div className="mt-2 space-y-1.5">
            {past.map((card) => (
              <div
                key={card.definition.id}
                className="flex items-center justify-between gap-3 rounded-xl bg-ink/40 px-3 py-2 text-[10px] text-parchment/35"
              >
                <span>{card.definition.title}</span>
                <span>{card.statusLabel}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
