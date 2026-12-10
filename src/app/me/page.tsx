import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/platform/auth/guards";
import { listUserGames, type UserGameItem } from "@/platform/engine/user-games";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "我的对局",
  robots: { index: false, follow: false },
};

function formatDate(value: Date): string {
  return value.toLocaleString("zh-CN");
}

function resultLabel(game: UserGameItem): {
  text: string;
  className: string;
} {
  if (game.result === "WIN") {
    return { text: "胜利", className: "bg-success/15 text-success" };
  }
  if (game.result === "LOSS") {
    return { text: "失败", className: "bg-danger/10 text-danger" };
  }
  if (game.result === "DRAW") {
    return { text: "平局", className: "bg-surface-raised text-ink-muted" };
  }
  if (game.status === "ACTIVE") {
    return { text: "进行中", className: "bg-brand/15 text-brand" };
  }
  return { text: "已结束", className: "bg-surface-raised text-ink-muted" };
}

function modeLabel(mode: UserGameItem["mode"]): string {
  return mode === "PERSISTENT" ? "长期" : "快速";
}

export default async function MyGamesPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string | string[] }>;
}) {
  const current = await getCurrentSession(await headers());
  if (!current) redirect("/enter");

  const params = await searchParams;
  const rawCursor = Array.isArray(params.cursor)
    ? params.cursor[0]
    : params.cursor;

  let page;
  try {
    page = await listUserGames(current.user.id, { cursor: rawCursor });
  } catch {
    redirect("/me");
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <header className="mb-6">
        <p className="text-xs tracking-[0.3em] text-brand">YOUJU · MY GAMES</p>
        <h1 className="mt-3 text-3xl font-semibold text-ink sm:text-4xl">
          我的对局
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-ink-muted">
          你参与过的快速游戏与长期游戏。只显示公开结果，不展示完整状态或他人私有信息。
        </p>
        <p className="mt-2 text-[15px] text-ink-muted">
          当前账号：<span className="break-all text-ink">{current.user.name}</span>
        </p>
        <p className="mt-2 text-[15px]">
          <Link
            href="/leaderboard"
            className="inline-flex min-h-11 items-center text-brand hover:underline"
          >
            查看总排行榜
          </Link>
        </p>
      </header>

      {page.games.length === 0 ? (
        <section className="rounded-2xl border border-line bg-surface p-6">
          <h2 className="text-2xl font-medium text-ink">还没有对局</h2>
          <p className="mt-2 text-[15px] leading-6 text-ink-muted">
            创建或加入一个房间，开局后这里会记录你的对局。
          </p>
          <Link
            href="/rooms"
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-brand/40 bg-brand/10 px-5 text-[15px] text-brand"
          >
            去房间
          </Link>
        </section>
      ) : (
        <section aria-label="对局列表" className="space-y-3">
          {page.games.map((game) => {
            const result = resultLabel(game);
            return (
              <article
                key={game.id}
                className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-lg font-medium text-ink">
                    {game.gameName}
                  </h2>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] ${result.className}`}
                  >
                    {result.text}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-ink-muted">
                  {modeLabel(game.mode)} · {game.playerCount} 人 · 座位{" "}
                  {game.seat + 1} · {formatDate(game.createdAt)}
                </p>
                {game.reason ? (
                  <p className="mt-1 text-[13px] text-ink-muted">
                    结算：{game.reason}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-4">
                  <Link
                    href={`/games/${encodeURIComponent(game.id)}`}
                    className="inline-flex min-h-11 items-center text-[15px] text-brand hover:underline"
                  >
                    查看对局
                  </Link>
                  {game.roomCode ? (
                    <Link
                      href={`/rooms/${encodeURIComponent(game.roomCode)}`}
                      className="inline-flex min-h-11 items-center text-[15px] text-ink-muted hover:text-brand"
                    >
                      房间 {game.roomCode}
                    </Link>
                  ) : null}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {page.nextCursor ? (
        <Link
          href={`/me?cursor=${encodeURIComponent(page.nextCursor)}`}
          className="mt-5 inline-flex min-h-11 items-center rounded-full border border-line px-5 text-[15px] text-ink-muted hover:text-brand"
        >
          更早的对局
        </Link>
      ) : null}

      <p className="mt-8 flex flex-wrap gap-4 text-[15px] text-ink-muted">
        <Link
          href="/rooms"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          返回房间
        </Link>
        <Link
          href="/feedback"
          className="inline-flex min-h-11 items-center text-brand hover:underline"
        >
          反馈与建议
        </Link>
      </p>
    </main>
  );
}
