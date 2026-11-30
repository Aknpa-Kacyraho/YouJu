"use client";

import type { CoopStationView } from "../rules/types";

export function CoopCluePanel({
  view,
  canReveal,
  revealing,
  onReveal,
  playerName,
}: {
  view: CoopStationView;
  canReveal: boolean;
  revealing: string | null;
  onReveal: (clueId: string) => void;
  playerName: (seat: number) => string;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-medium text-ink">你的私有线索</h2>
          <span className="rounded-full bg-brand/15 px-2.5 py-1 text-[11px] text-brand">
            仅你可见
          </span>
        </div>
        <p className="mt-2 text-[13px] leading-5 text-ink-muted">
          每回合可免费公开 1 条；公开后进入公共面板，不消耗棋盘行动。
        </p>

        {view.privateClues.length === 0 ? (
          <p className="mt-4 text-[15px] text-ink-muted">你没有私有线索。</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {view.privateClues.map((clue) => (
              <li
                key={clue.id}
                className="rounded-xl border border-line bg-surface-raised px-3 py-3"
              >
                <p className="text-[15px] leading-6 text-ink">{clue.text}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ink-muted">
                    {clue.shared ? "已公开" : "未公开"}
                  </span>
                  {clue.shared ? (
                    <span className="rounded-full bg-success/15 px-2 py-1 text-[11px] text-success">
                      公共
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={!canReveal || revealing !== null}
                      onClick={() => onReveal(clue.id)}
                      className="min-h-11 rounded-full border border-brand/40 bg-brand/10 px-3 text-[13px] text-brand disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {revealing === clue.id
                        ? "公开中…"
                        : view.hasRevealedThisRound
                          ? "本回合已公开"
                          : "公开这条"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-2xl font-medium text-ink">公共线索</h2>
          <span className="text-xs text-ink-muted">
            {view.publicClues.length} 条
          </span>
        </div>
        {view.publicClues.length === 0 ? (
          <p className="mt-3 text-[15px] text-ink-muted">
            还没有公开线索。先公开一条，让队友能一起推理。
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {view.publicClues.map((clue) => (
              <li
                key={clue.id}
                className="rounded-xl bg-surface-raised px-3 py-3"
              >
                <p className="text-[15px] leading-6 text-ink">{clue.text}</p>
                <p className="mt-1 text-[11px] text-ink-muted">
                  来自 {playerName(clue.ownerSeat)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <h2 className="text-2xl font-medium text-ink">线索数量</h2>
        <ul className="mt-3 space-y-2">
          {view.clueCounts.map((count) => (
            <li
              key={count.seat}
              className="flex items-center justify-between gap-3 text-[15px] text-ink-muted"
            >
              <span>
                {playerName(count.seat)}
                {count.seat === view.selfSeat ? "（你）" : ""}
              </span>
              <span>
                {count.unshared} 未公开 / {count.total} 条
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
