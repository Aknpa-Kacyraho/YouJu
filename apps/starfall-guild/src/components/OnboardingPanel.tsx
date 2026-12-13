export interface OnboardingTask {
  label: string;
  done: boolean;
}

export function OnboardingPanel({
  tasks,
  done,
  count,
  rewarded,
  onAction,
  onClaim,
}: {
  tasks: OnboardingTask[];
  done: boolean;
  count: number;
  rewarded: boolean;
  onAction: (label: string) => void;
  onClaim: () => void;
}) {
  return (
    <div
      id="onboarding-panel"
      className="rounded-2xl border border-gold/15 bg-ink/40 p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] tracking-[0.2em] text-gold/55">完成进度</p>
        <p className="text-[10px] text-parchment/35">
          {count}/{tasks.length}
        </p>
      </div>
      <p className="mt-1 text-[10px] leading-5 text-parchment/40">
        先完成这 5 件事，把「经营 → 招募 → 远征」的循环跑起来。
      </p>
      <div className="mt-2 space-y-1.5">
        {tasks.map((task) => (
          <div
            key={task.label}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
              task.done
                ? "border-moss/20 bg-moss/5"
                : "border-gold/10 bg-ink/30"
            }`}
          >
            <p
              className={`min-w-0 flex-1 text-[10px] ${
                task.done ? "text-moss/70" : "text-parchment/60"
              }`}
            >
              {task.done ? "✓" : "○"} {task.label}
            </p>
            {task.done ? (
              <span className="text-[9px] text-moss/50">完成</span>
            ) : (
              <button
                type="button"
                onClick={() => onAction(task.label)}
                className="min-h-8 rounded-lg border border-gold/20 px-2.5 text-[9px] text-gold/80"
              >
                去完成 →
              </button>
            )}
          </div>
        ))}
      </div>
      {rewarded ? (
        <p className="mt-3 rounded-xl border border-moss/15 bg-moss/5 px-3 py-2 text-[10px] text-moss/60">
          已领取新手奖励 +20 契约 +500 金币
        </p>
      ) : (
        done && (
          <button
            type="button"
            onClick={onClaim}
            className="mt-3 min-h-10 w-full rounded-xl border border-gold/30 bg-gold/10 px-4 text-xs text-gold"
          >
            领取新手奖励 +20 契约 +500 金币
          </button>
        )
      )}
    </div>
  );
}
