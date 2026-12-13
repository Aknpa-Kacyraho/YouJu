import { useEffect, useState } from "react";
import {
  PERSONAL_WEEKLY_TIERS,
  WEEKLY_GOAL_TIERS,
} from "../game/content";
import {
  fetchLeaderboard,
  leaderboardEnabled,
  type LeaderboardData,
  type LeaderboardFetchResult,
} from "../game/leaderboard";
import type { SaveState } from "../game/types";

type FailureReason = Extract<LeaderboardFetchResult, { ok: false }>["reason"];

export function LeaderboardPanel({
  save,
  refreshKey,
  accountLoggedIn,
  onClaimWeekly,
  onRename,
}: {
  save: SaveState;
  refreshKey: number;
  accountLoggedIn: boolean;
  onClaimWeekly: (tierId: string) => void;
  onRename: (name: string) => Promise<boolean>;
}) {
  const enabled = leaderboardEnabled();
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [failure, setFailure] = useState<FailureReason | null>(null);
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"weekly" | "overall">("weekly");
  const [nameDraft, setNameDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState("");

  useEffect(() => {
    let cancelled = false;

    function refresh() {
      if (document.visibilityState === "hidden") return;
      setLoading(true);
      fetchLeaderboard().then((result) => {
        if (cancelled) return;
        if (result.ok) {
          setData(result.data);
          setFailure(null);
          setRetryAfter(0);
        } else {
          setFailure(result.reason);
          if (result.reason === "rate_limited") {
            setRetryAfter(result.retryAfterSeconds);
          }
        }
        setLoading(false);
      });
    }

    refresh();
    const interval = window.setInterval(refresh, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onRefresh = () => refresh();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("starfall:leaderboard-refresh", onRefresh);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("starfall:leaderboard-refresh", onRefresh);
    };
  }, [refreshKey]);

  useEffect(() => {
    if (data?.me?.name) setNameDraft(data.me.name);
  }, [data?.me?.name]);

  const rows = data ? (tab === "weekly" ? data.weekly : data.overall) : [];
  const percent = data
    ? Math.min(100, (data.progress / Math.max(1, data.target)) * 100)
    : 0;
  const claimedWeekly =
    data && save.weeklyGoal?.week === data.week
      ? (save.weeklyGoal.claimed ?? [])
      : [];
  const me = data?.me ?? null;
  const personalScore = me?.weekScore ?? 0;

  async function handleRename() {
    const clean = nameDraft.trim();
    if (clean.length < 2) {
      setRenameError("昵称需要 2-16 个字符");
      return;
    }
    setRenaming(true);
    setRenameError("");
    const ok = await onRename(clean);
    setRenaming(false);
    if (!ok) {
      setRenameError("改名失败，请稍后再试");
    }
  }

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
          {data ? (
            <>
              <p>
                {data.season} 赛季 · {data.week} 起一周
              </p>
              <p className="mt-0.5">
                本周个人 {personalScore} 分 · 累计 {me?.total ?? 0} 分
              </p>
            </>
          ) : (
            <p>正在读取赛季信息…</p>
          )}
        </div>
      </div>

      {enabled ? (
        <>
          <div className="mt-3 rounded-xl bg-ink/50 px-3 py-2">
            <div className="flex items-center justify-between text-[10px]">
              <span className="text-parchment/45">本周全服目标</span>
              <span className="text-gold">
                {data
                  ? `${data.progress} / ${data.target}`
                  : loading
                    ? "加载中…"
                    : "暂不可用"}
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-ink/70">
              <div
                className="h-full rounded-full bg-gradient-to-r from-gold/60 to-fuchsia-300/60"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[9px] text-parchment/30">
              {data
                ? WEEKLY_GOAL_TIERS.map((tier) => (
                    <span key={tier.id}>
                      {Math.round((tier.threshold / data.target) * 100)}%{" "}
                      {tier.label}
                    </span>
                  ))
                : null}
            </div>
          </div>

          {failure && (
            <p className="mt-2 rounded-xl border border-amber-300/15 bg-amber-300/5 px-3 py-2 text-[10px] leading-5 text-amber-100/70">
              {failure === "rate_limited"
                ? `排行榜刷新太频繁，请约 ${Math.max(1, Math.ceil(retryAfter / 60))} 分钟后再试。`
                : failure === "network"
                  ? "网络连接失败，保留上次榜单数据。"
                  : "排行榜服务暂时不可用，保留上次榜单数据。"}
            </p>
          )}

          {!accountLoggedIn && (
            <p className="mt-2 rounded-xl border border-gold/15 bg-gold/5 px-3 py-2 text-[10px] leading-5 text-parchment/55">
              游客可以查看公开榜单；登录游局账号后，远征积分才会计入 S1
              赛季，并可领取周目标奖励。
            </p>
          )}

          {accountLoggedIn && data && (
            <>
              <div className="mt-2 space-y-1.5">
                {WEEKLY_GOAL_TIERS.map((tier) => {
                  const reached = data.progress >= tier.threshold;
                  const claimed = claimedWeekly.includes(tier.id);
                  const eligible = personalScore >= 1;
                  const canClaim = reached && eligible && !claimed;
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
                        disabled={!canClaim}
                        onClick={() => onClaimWeekly(tier.id)}
                        className={`min-h-8 rounded-lg border px-3 text-[10px] ${
                          claimed
                            ? "border-moss/20 text-moss/60"
                            : canClaim
                              ? "border-gold/30 bg-gold/10 text-gold"
                              : "border-white/8 text-parchment/25"
                        }`}
                      >
                        {claimed
                          ? "已领取"
                          : !reached
                            ? "未达成"
                            : !eligible
                              ? "完成一次远征解锁"
                              : "领取"}
                      </button>
                    </div>
                  );
                })}
                <p className="px-1 text-[9px] text-parchment/30">
                  全服目标达成后，本周至少完成一次远征的玩家可领取；奖励每周重置。
                </p>
              </div>

              <div className="mt-3 rounded-xl border border-violet-300/15 bg-violet-300/5 p-3">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-violet-200/75">个人周目标</span>
                  <span className="text-violet-100">{personalScore} 分</span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {PERSONAL_WEEKLY_TIERS.map((tier) => {
                    const reached = personalScore >= tier.threshold;
                    const claimed = claimedWeekly.includes(tier.id);
                    const canClaim = reached && !claimed;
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
                          disabled={!canClaim}
                          onClick={() => onClaimWeekly(tier.id)}
                          className={`min-h-8 rounded-lg border px-2.5 text-[9px] ${
                            claimed
                              ? "border-moss/20 text-moss/60"
                              : canClaim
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

              <div className="mt-3 rounded-xl border border-white/5 bg-ink/30 p-3">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-parchment/50">榜单昵称</span>
                  <span className="text-parchment/70">{me?.name ?? "—"}</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    value={nameDraft}
                    onChange={(event) => setNameDraft(event.target.value)}
                    maxLength={16}
                    className="min-h-9 flex-1 rounded-lg border border-gold/15 bg-ink/70 px-2 text-[11px] text-parchment/75 outline-none"
                    placeholder="昵称 2-16 字"
                  />
                  <button
                    type="button"
                    onClick={handleRename}
                    disabled={renaming}
                    className="min-h-9 rounded-lg border border-gold/25 px-3 text-[10px] text-gold/70 disabled:opacity-50"
                  >
                    {renaming ? "保存中…" : "保存昵称"}
                  </button>
                </div>
                {renameError && (
                  <p className="mt-1 text-[9px] text-amber-200/70">
                    {renameError}
                  </p>
                )}
              </div>
            </>
          )}

          <div className="mt-3 flex gap-1.5">
            {(
              [
                ["weekly", "周榜"],
                ["overall", "S1 总榜"],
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
            {me && (
              <span className="ml-auto self-center text-[10px] text-parchment/45">
                我的排名：周榜{" "}
                {me.weeklyRank ? `#${me.weeklyRank}` : "未上榜"} · 总榜{" "}
                {me.overallRank ? `#${me.overallRank}` : "未上榜"}
              </span>
            )}
          </div>

          <div className="mt-2 space-y-1">
            {loading && !data && (
              <p className="py-3 text-center text-[11px] text-parchment/35">
                正在读取排行榜…
              </p>
            )}
            {!loading && !data && failure && (
              <p className="py-3 text-center text-[11px] text-parchment/35">
                暂时无法连接排行榜，请稍后刷新。
              </p>
            )}
            {data && rows.length === 0 && (
              <p className="py-3 text-center text-[11px] text-parchment/35">
                {tab === "weekly"
                  ? "本周还没有人上榜，去完成一次远征吧。"
                  : "S1 赛季还没有探索记录。"}
              </p>
            )}
            {data &&
              rows.slice(0, 5).map((row) => (
                <div
                  key={`${tab}-${row.rank}-${row.name}`}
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
            <p className="px-1 pt-1 text-[9px] text-parchment/30">
              S1 赛季总榜在新赛季开始时重置；历史周榜保留，显示玩家当前昵称。
            </p>
          </div>
        </>
      ) : (
        <p className="mt-3 rounded-xl bg-ink/50 px-3 py-2 text-[10px] leading-5 text-parchment/35">
          当前为单机模式。登录游局账号后可参与全服探索榜与周目标。
        </p>
      )}
    </div>
  );
}
