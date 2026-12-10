import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import {
  getLeaderboard,
  type LeaderboardEntry,
} from "@/platform/engine/leaderboard";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "总排行榜",
  robots: { index: false, follow: false },
};

function rankClassName(rank: number): string {
  if (rank === 1) return "text-brand";
  if (rank === 2) return "text-ink";
  if (rank === 3) return "text-cipher";
  return "text-ink-muted";
}

function LeaderboardRow({
  entry,
  isSelf,
}: {
  entry: LeaderboardEntry;
  isSelf: boolean;
}) {
  return (
    <li
      className={`grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-line/70 px-4 py-3 last:border-b-0 sm:px-5 ${
        isSelf ? "bg-brand/10" : ""
      }`}
    >
      <span
        className={`font-display text-lg tabular-nums ${rankClassName(entry.rank)}`}
      >
        {String(entry.rank).padStart(2, "0")}
      </span>
      <div className="min-w-0">
        <p className="truncate text-[15px] font-medium text-ink">
          {entry.displayName}
          {isSelf ? (
            <span className="ml-2 rounded-full bg-brand/15 px-2 py-0.5 text-[11px] text-brand">
              你
            </span>
          ) : null}
        </p>
        <p className="mt-0.5 text-[12px] text-ink-muted">
          胜 {entry.wins} · 平 {entry.draws} · 负 {entry.losses} ·{" "}
          {entry.games} 局
        </p>
      </div>
      <div className="text-right">
        <p className="text-xl font-semibold tabular-nums text-brand">
          {entry.points}
        </p>
        <p className="text-[11px] text-ink-muted">
          胜率 {entry.winRate.toFixed(1)}%
        </p>
      </div>
    </li>
  );
}

export default async function LeaderboardPage() {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");

  const data = await getLeaderboard(current.user.id);
  const isGuest = current.user.isAnonymous;

  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6">
        <p className="text-xs tracking-[0.3em] text-brand">
          YOUJU · LEADERBOARD
        </p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          总排行榜
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
          全站竞技积分。只统计注册玩家；游客、机器人、练习局和取消局都不计入。
          胜 3 分，平 1 分，负 0 分。
        </p>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-ink-muted">
          当前计入：《四子棋》《黑白棋》《翻色棋》《炮术》《落槌》《同步》；剧情与演示游戏不计入。
        </p>
        <nav className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
          <Link
            href="/rooms"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            返回房间
          </Link>
          <Link
            href="/me"
            className="inline-flex min-h-11 items-center text-ink-muted hover:text-brand"
          >
            我的对局
          </Link>
        </nav>
      </header>

      {isGuest ? (
        <div className="mb-5 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3 text-[14px] leading-6 text-brand">
          你当前是游客，游玩记录不会进入总排行榜。注册账号后才会参与排名。
        </div>
      ) : null}

      {data.entries.length === 0 ? (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-2xl font-medium text-ink">排行榜还是空的</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            注册玩家完成一局计入排名的游戏后，这里会出现第一条记录。
            现在可以去房间开一局《四子棋》《黑白棋》《翻色棋》或《炮术》。
          </p>
          <Link
            href="/rooms"
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
          >
            去房间
          </Link>
        </section>
      ) : (
        <section aria-label="总排行榜">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1 text-[12px] text-ink-muted">
            <span>
              {data.totalPlayers} 名玩家 · 计入 {data.countedGames} 局
            </span>
            <span>显示前 {data.entries.length} 名</span>
          </div>

          <ol className="overflow-hidden rounded-2xl border border-line bg-surface">
            {data.entries.map((entry) => (
              <LeaderboardRow
                key={entry.userId}
                entry={entry}
                isSelf={entry.userId === current.user.id}
              />
            ))}
          </ol>

          {data.self && data.self.rank > data.entries.length ? (
            <div className="mt-4 rounded-xl border border-brand/30 bg-brand/10 px-4 py-3">
              <p className="text-[13px] text-ink-muted">
                你的排名在展示范围之外：
              </p>
              <ol className="mt-2 overflow-hidden rounded-xl border border-line bg-surface">
                <LeaderboardRow
                  entry={data.self}
                  isSelf
                />
              </ol>
            </div>
          ) : null}
        </section>
      )}
    </main>
  );
}
