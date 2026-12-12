import { useEffect, useState } from "react";
import {
  PERSONAL_WEEKLY_TIERS,
  WEEKLY_GOAL_TIERS,
} from "../game/content";
import {
  currentWeekKey,
  fetchLeaderboard,
  getPlayerId,
  getPlayerName,
  leaderboardEnabled,
  setPlayerName,
  type LeaderboardData,
} from "../game/leaderboard";
import type { SaveState } from "../game/types";

export function LeaderboardPanel({
  save,
  refreshKey,
  onClaimWeekly,
}: {
  save: SaveState;
  refreshKey: number;
  onClaimWeekly: (tierId: string, week: string, progress: number) => void;
}) {
  const enabled = leaderboardEnabled();
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [tab, setTab] = useState<"weekly" | "overall">("weekly");
  const [name, setName] = useState(getPlayerName);
  const [savedName, setSavedName] = useState(getPlayerName);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const week = currentWeekKey();
  const localWeekScore =
    save.exploreWeek?.week === week ? save.exploreWeek.score : 0;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    function refresh() {
      if (document.visibilityState === "hidden") return;
      window.setTimeout(() => {
        setLoading(true);
        fetchLeaderboard(save.profileId ?? getPlayerId()).then((result) => {
          if (cancelled) return;
          setData(result);
          setFailed(!result);
          setLoading(false);
        });
      }, 150);
    }
    refresh();
    window.addEventListener("starfall:leaderboard-refresh", refresh);
    document.addEventListener("visibilitychange", refresh);
    const interval = window.setInterval(refresh, 10_000);
    return () => {
      cancelled = true;
      window.removeEventListener("starfall:leaderboard-refresh", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.clearInterval(interval);
    };
  }, [enabled, refreshKey, save.profileId]);

  const rows = data ? (tab === "weekly" ? data.weekly : data.overall) : [];
  const percent = data ? Math.min(100, (data.progress / data.target) * 100) : 0;
  const claimedWeekly =
    data && save.weeklyGoal?.week === data.week
      ? (save.weeklyGoal.claimed ?? [])
      : [];
  const personalScore = Math.max(localWeekScore, data?.me?.weekScore ?? 0);

  return (
    <div className="mt-4 rounded-2xl border border-gold/15 bg-ink/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] tracking-[0.3em] text-gold/55">
            全服探索榜
          </p>
          <p className="mt-1 text-[11px] text-parchment/45">
            远征评级会转化为探索积分，和全服玩家一起推进本周目标。
          </p>
        </div>
        <div className="text-right text-[10px] text-parchment/35">
          本周个人 {localWeekScore} 分 · 累计 {save.explorePoints ?? 0} 分
        </div>
      </div>

      {enabled ? (
        <>
          <div className="mt-3 rounded-xl bg-ink/50 px-3 py-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-parchment/45">本周全服目标</span>
              <span className="text-gold">
                {data ? `${data.progress} / ${data.target}` : "加载中…"}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold/60 to-fuchsia-300/60"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[9px] text-parchment/30">
              <span>25% 星火</span>
              <span>60% 星潮</span>
              <span>100% 星海</span>
            </div>
          </div>

          {data && (
            <div className="mt-2 space-y-1.5">
              {WEEKLY_GOAL_TIERS.map((tier) => {
                const reached = data.progress >= tier.threshold;
                const claimed = claimedWeekly.includes(tier.id);
                return (
                  <div
                    key={tier.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                      claimed
                        ? "border-moss/20 bg-moss/5"
                        : reached
                          ? "border-gold/25 bg-gold/5"
                          : "border-white/5 bg-ink/30"
                    }`}
                  >
                    <div>
                      <p className="text-[11px] text-parchment/75">
                        {tier.label} · {tier.threshold.toLocaleString()} 分
                      </p>
                      <p className="text-[9px] text-parchment/40">
                        +{tier.gold} 金币 · +{tier.contracts} 契约 · +
                        {tier.starlight} 星缘
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!reached || claimed}
                      onClick={() =>
                        onClaimWeekly(tier.id, data.week, data.progress)
                      }
                      className={`min-h-8 rounded-lg border px-3 text-[10px] ${
                        claimed
                          ? "border-moss/20 text-moss/60"
                          : reached
                            ? "border-gold/30 bg-gold/10 text-gold"
                            : "border-white/8 text-parchment/25"
                      }`}
                    >
                      {claimed ? "已领取" : reached ? "领取" : "未达成"}
                    </button>
                  </div>
                );
              })}
              <p className="px-1 text-[9px] text-parchment/30">
                达成后所有参与玩家都可领取；奖励每周重置。
              </p>
            </div>
          )}

          {data && (
            <div className="mt-3 rounded-xl border border-violet-300/15 bg-violet-300/5 p-3">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-violet-200/75">个人周目标</span>
                <span className="text-violet-100">{personalScore} 分</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {PERSONAL_WEEKLY_TIERS.map((tier) => {
                  const reached = personalScore >= tier.threshold;
                  const claimed = claimedWeekly.includes(tier.id);
                  return (
                    <div
                      key={tier.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-ink/30 px-2.5 py-1.5"
                    >
                      <div>
                        <p className="text-[10px] text-parchment/70">
                          {tier.label} · {tier.threshold} 分
                        </p>
                        <p className="text-[9px] text-parchment/35">
                          +{tier.gold} 金币 · +{tier.contracts} 契约
                          {tier.starlight > 0
                            ? ` · +${tier.starlight} 星缘`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!reached || claimed}
                        onClick={() =>
                          onClaimWeekly(tier.id, data.week, personalScore)
                        }
                        className={`min-h-8 rounded-lg border px-2.5 text-[9px] ${
                          claimed
                            ? "border-moss/20 text-moss/60"
                            : reached
                              ? "border-gold/30 bg-gold/10 text-gold"
                              : "border-white/8 text-parchment/25"
                        }`}
                      >
                        {claimed ? "已领取" : reached ? "领取" : "未达成"}
                      </button>
                    </div>
                  );
                })}
              </div>
              <p className="mt-1 text-[9px] text-parchment/30">
                个人目标独立于全服目标，奖励每周重置。
              </p>
            </div>
          )}

          <div className="mt-3 flex items-center gap-2">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={16}
              className="min-h-9 flex-1 rounded-lg border border-gold/15 bg-ink/70 px-2 text-[11px] text-parchment/75 outline-none"
              placeholder="昵称 2-16 字"
            />
            <button
              type="button"
              onClick={() => {
                setSavedName(setPlayerName(name));
                window.dispatchEvent(new Event("starfall:leaderboard-refresh"));
              }}
              className="min-h-9 rounded-lg border border-gold/25 px-3 text-[10px] text-gold/70"
            >
              保存昵称
            </button>
          </div>
          <p className="mt-1 text-[9px] text-parchment/30">
            当前昵称：{savedName}
          </p>

          <div className="mt-3 flex gap-1.5">
            {(
              [
                ["weekly", "周榜"],
                ["overall", "总榜"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`min-h-8 rounded-full px-3 text-[10px] transition ${
                  tab === id
                    ? "bg-gold/15 text-gold"
                    : "text-parchment/40 hover:text-parchment/65"
                }`}
              >
                {label}
              </button>
            ))}
            {data?.me && (
              <span className="ml-auto self-center text-[10px] text-parchment/45">
                我的排名：周榜{" "}
                {data.me.weeklyRank ? `#${data.me.weeklyRank}` : "未上榜"} ·
                总榜 {data.me.overallRank ? `#${data.me.overallRank}` : "未上榜"}
              </span>
            )}
          </div>

          <div className="mt-2 space-y-1">
            {loading && rows.length === 0 && (
              <p className="py-3 text-center text-[11px] text-parchment/35">
                正在读取排行榜…
              </p>
            )}
            {failed && (
              <p className="py-3 text-center text-[11px] text-parchment/35">
                排行榜服务暂时不可用，探索积分仍会保留在本机。
              </p>
            )}
            {!loading &&
              !failed &&
              rows.slice(0, 5).map((row) => (
                <div
                  key={`${row.rank}-${row.name}`}
                  className="flex items-center justify-between rounded-lg bg-ink/40 px-3 py-1.5 text-[11px]"
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={
                        row.rank === 1
                          ? "text-gold"
                          : row.rank <= 10
                            ? "text-fuchsia-200/80"
                            : "text-parchment/35"
                      }
                    >
                      #{row.rank}
                    </span>
                    <span className="text-parchment/70">{row.name}</span>
                  </span>
                  <span className="text-gold/80">{row.score}</span>
                </div>
              ))}
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-ink/50 px-3 py-2 text-[10px] leading-5 text-parchment/35">
          单机模式：本周探索 {localWeekScore} 分，累计{" "}
          {save.explorePoints ?? 0} 分。启动 `apps/starfall-server` 或配置
          `VITE_STARFALL_API` 后即可参与全服排行榜与周目标。
        </p>
      )}
    </div>
  );
}
