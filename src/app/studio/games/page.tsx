import type { Metadata } from "next";
import Link from "next/link";
import { readGames } from "@/lib/site-content";
import { requireStudioPage } from "../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "游戏管理",
  robots: { index: false, follow: false },
};

export default async function StudioGamesPage() {
  await requireStudioPage();
  const games = await readGames();

  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-5 py-10 sm:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Link
            href="/studio"
            className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
          >
            返回 Studio
          </Link>
          <h1 className="mt-3 text-3xl font-semibold text-ink">游戏管理</h1>
          <p className="mt-2 text-sm text-ink-muted">
            共 {games.length} 个游戏。修改保存后立即生效，不需要重新构建。
          </p>
        </div>
        <Link
          href="/studio/games/new"
          className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-medium text-canvas"
        >
          新建游戏
        </Link>
      </div>

      <div className="mt-8 divide-y divide-line border-y border-line">
        {games.map((game) => {
          const filled = Object.values(game.ratings).filter(
            (value) => typeof value === "number",
          ).length;
          return (
            <Link
              key={game.slug}
              href={`/studio/games/${game.slug}`}
              className="grid gap-2 py-5 transition-colors hover:bg-surface sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            >
              <div>
                <p className="text-xs tracking-[0.12em] text-ink-muted">
                  {game.platform} · {game.year}
                </p>
                <h2 className="mt-1 text-lg font-medium text-ink">
                  {game.title}
                </h2>
                <p className="mt-1 line-clamp-2 text-sm leading-6 text-ink-muted">
                  {game.review}
                </p>
              </div>
              <span className="text-sm text-ink-muted">
                评分 {filled}/8 · 编辑
              </span>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
