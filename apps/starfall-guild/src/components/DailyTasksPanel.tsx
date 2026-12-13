import { DAILY_TASKS } from "../game/content";
import { ensureDailyTasks } from "../game/economy";
import type { SaveState } from "../game/types";

export function DailyTasksPanel({
  save,
  onClaim,
  onAction,
}: {
  save: SaveState;
  onClaim: (id: string) => void;
  onAction: (id: string) => void;
}) {
  const daily = ensureDailyTasks(save);
  const dailyTasks = daily.dailyTasks;
  if (!dailyTasks) return null;
  const defs = new Map(DAILY_TASKS.map((def) => [def.id, def]));
  return (
    <div
      id="daily-tasks-panel"
      className="mt-4 rounded-2xl border border-violet-300/15 bg-ink/40 p-4"
    >
      <div className="flex items-center justify-between">
        <p className="text-[11px] tracking-[0.2em] text-violet-200/70">
          今日进度
        </p>
        <p className="text-[10px] text-parchment/30">每日 0 点刷新</p>
      </div>
      <div className="mt-3 space-y-2">
        {dailyTasks.tasks.map((task) => {
          const def = defs.get(task.id);
          if (!def) return null;
          const complete = task.progress >= task.target;
          return (
            <div
              key={task.id}
              className="flex items-center gap-3 rounded-xl bg-ink/50 px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p
                  className={`truncate text-[11px] ${
                    task.claimed
                      ? "text-parchment/30 line-through"
                      : "text-parchment/75"
                  }`}
                >
                  {def.label}
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink/70">
                    <div
                      className="h-full rounded-full bg-violet-300/60"
                      style={{
                        width: `${Math.min(100, (task.progress / task.target) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="text-[9px] text-parchment/35">
                    {Math.min(task.progress, task.target)}/{task.target}
                  </span>
                </div>
              </div>
              <span className="hidden shrink-0 text-[10px] text-gold/70 sm:block">
                +{def.rewardGold} 金币 · +{def.rewardContracts} 契约
              </span>
              <button
                type="button"
                disabled={task.claimed}
                onClick={() =>
                  complete ? onClaim(task.id) : onAction(task.id)
                }
                className="min-h-9 shrink-0 rounded-lg border border-violet-300/30 bg-violet-300/10 px-3 text-[10px] text-violet-100 transition enabled:hover:bg-violet-300/20 disabled:opacity-30"
              >
                {task.claimed ? "已领取" : complete ? "领取" : "去完成"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
