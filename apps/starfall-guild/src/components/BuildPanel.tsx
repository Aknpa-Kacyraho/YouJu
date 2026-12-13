import { formatDuration, formatNumber } from "../game/economy";
import type { BuildState } from "../game/build";

export function BuildPanel({
  state,
  error,
  loggedIn,
  gold,
  busy,
  onLogin,
  onContribute,
  onClaim,
}: {
  state: BuildState | null;
  error: boolean;
  loggedIn: boolean;
  gold: number;
  busy: boolean;
  onLogin: () => void;
  onContribute: (points: number) => void;
  onClaim: (tierId: string) => void;
}) {
  if (!state) {
    return (
      <div className="rounded-2xl border border-gold/15 bg-ink/40 p-4">
        <p className="text-[11px] text-parchment/40">
          {error
            ? "建造进度暂时不可用；单机养成内容不受影响。"
            : "正在读取星桥建设进度…"}
        </p>
      </div>
    );
  }

  const { project, phases, me } = state;
  const settled = project.status === "SETTLED";
  const remainingTarget = Math.max(0, state.totalTarget - state.totalProgress);
  const overall =
    state.totalTarget > 0
      ? Math.min(100, (state.totalProgress / state.totalTarget) * 100)
      : 0;
  const endsIn = Math.max(0, project.endsAt - state.serverNow);
  const endsInLabel =
    endsIn >= 86_400_000
      ? `${Math.ceil(endsIn / 86_400_000)} 天`
      : formatDuration(Math.ceil(endsIn / 1000));
  const myPoints = me?.points ?? 0;
  const maxPoints = me?.maxPoints ?? 20;
  const canContribute = loggedIn && !settled;
  const currentPhase = phases.find((phase) => phase.current);

  return (
    <div className="rounded-2xl border border-gold/20 bg-ink/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] tracking-[0.3em] text-gold/50">
            版本建造 · 全服共同目标
          </p>
          <h2 className="mt-1 font-display text-2xl text-parchment">
            {project.title}
          </h2>
          <p className="mt-1 max-w-xl text-[11px] leading-5 text-parchment/45">
            {project.subtitle}
          </p>
        </div>
        <div className="text-right text-[10px] text-parchment/35">
          <p>
            {settled
              ? "本期已结束"
              : `剩余 ${endsInLabel}`}
          </p>
          <p className="mt-1">{state.participants} 位团长参与</p>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-[10px] text-parchment/40">
          <span>
            总进度 {state.totalProgress}/{state.totalTarget} 点
          </span>
          <span>
            还差 {remainingTarget} 点 · 1 点 = {formatNumber(state.pointGold)} 金币
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-ink/70">
          <div
            className="h-full rounded-full bg-gradient-to-r from-gold/70 to-moss/70 transition-all"
            style={{ width: `${overall}%` }}
          />
        </div>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {phases.map((phase) => {
          const percent =
            phase.target > 0
              ? Math.min(100, (phase.progress / phase.target) * 100)
              : 0;
          return (
            <div
              key={phase.id}
              className={`rounded-xl border px-3 py-2 ${
                phase.complete
                  ? "border-moss/25 bg-moss/5"
                  : phase.current
                    ? "border-gold/35 bg-gold/5"
                    : "border-gold/10 bg-ink/40"
              }`}
            >
              <div className="flex items-center justify-between text-[10px]">
                <span
                  className={
                    phase.complete
                      ? "text-moss/80"
                      : phase.current
                        ? "text-gold/80"
                        : "text-parchment/35"
                  }
                >
                  {phase.label}
                  {phase.complete ? " · 已完成" : phase.current ? " · 建设中" : ""}
                </span>
                <span className="text-parchment/40">
                  {phase.progress}/{phase.target}
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink/70">
                <div
                  className={`h-full rounded-full ${
                    phase.complete ? "bg-moss/60" : "bg-gold/60"
                  }`}
                  style={{ width: `${percent}%` }}
                />
              </div>
              <p className="mt-1.5 line-clamp-2 text-[9px] leading-4 text-parchment/30">
                {phase.description}
              </p>
            </div>
          );
        })}
      </div>

      <div className="mt-3 rounded-xl border border-gold/10 bg-ink/50 px-3 py-3">
        {loggedIn ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-parchment/50">
                我的捐献{" "}
                <b className="text-gold">
                  {myPoints}/{maxPoints} 点
                </b>
                {currentPhase && !settled
                  ? ` · 当前阶段：${currentPhase.label}`
                  : ""}
              </span>
              <span className="text-parchment/30">
                捐献只消耗金币，不产生抽卡货币
              </span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {[1, 5].map((points) => {
                const cost = points * state.pointGold;
                const disabled =
                  busy ||
                  !canContribute ||
                  myPoints + points > maxPoints ||
                  gold < cost ||
                  !currentPhase;
                return (
                  <button
                    key={points}
                    type="button"
                    disabled={disabled}
                    onClick={() => onContribute(points)}
                    className="min-h-10 rounded-xl border border-gold/25 bg-gold/10 px-4 text-[11px] text-gold transition enabled:hover:bg-gold/20 disabled:opacity-35"
                  >
                    捐献 {points} 点 · {formatNumber(cost)} 金币
                  </button>
                );
              })}
              {settled && (
                <span className="self-center text-[10px] text-parchment/35">
                  本期已结束，建设成果已保留。
                </span>
              )}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] text-parchment/45">
              游客可以查看建设进度；登录后可以捐献金币、留下参与记录。
            </p>
            <button
              type="button"
              onClick={onLogin}
              className="min-h-9 rounded-lg border border-gold/30 bg-gold/10 px-3 text-[10px] text-gold"
            >
              登录后参与 →
            </button>
          </div>
        )}
      </div>

      {me && (
        <div className="mt-3">
          <p className="text-[10px] tracking-[0.2em] text-gold/50">
            建设纪念
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {me.rewards.map((reward) => (
              <div
                key={reward.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                  reward.claimed
                    ? "border-moss/20 bg-moss/5"
                    : reward.eligible
                      ? "border-gold/25 bg-gold/5"
                      : "border-gold/10 bg-ink/40"
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-[11px] text-parchment/70">
                    {reward.label}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[9px] leading-4 text-parchment/30">
                    {reward.description}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!reward.eligible || reward.claimed || busy}
                  onClick={() => onClaim(reward.id)}
                  className={`min-h-8 shrink-0 rounded-lg border px-3 text-[10px] ${
                    reward.claimed
                      ? "border-moss/20 text-moss/60"
                      : "border-gold/25 text-gold disabled:opacity-35"
                  }`}
                >
                  {reward.claimed ? "已领取" : reward.eligible ? "领取" : "未达成"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {state.recent.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] tracking-[0.2em] text-gold/50">
            最近的参与者
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {state.recent.map((entry, index) => (
              <span
                key={`${entry.name}-${entry.at}-${index}`}
                className="rounded-full border border-gold/10 px-2 py-1 text-[9px] text-parchment/40"
              >
                {entry.name} · {entry.phase} +{entry.points}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
