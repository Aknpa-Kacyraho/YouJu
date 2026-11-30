import type { Metadata } from "next";
import Link from "next/link";
import { readMusicStore } from "@/lib/site-content";
import { moveMusicAction } from "../actions";
import { requireStudioPage } from "../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "音乐管理",
  robots: { index: false, follow: false },
};

export default async function StudioMusicPage() {
  await requireStudioPage();
  const store = await readMusicStore();
  const entries = store.entries;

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
          <h1 className="mt-3 text-3xl font-semibold text-ink">音乐管理</h1>
          <p className="mt-2 text-sm text-ink-muted">
            共 {entries.length} 首。上移/下移调整顺序，保存后 /music 立即更新。
          </p>
        </div>
        <Link
          href="/studio/music/new"
          className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-medium text-canvas"
        >
          新增音乐
        </Link>
      </div>

      {store.status === "missing" ? (
        <p className="mt-8 rounded-2xl border border-line bg-surface p-4 text-sm leading-6 text-ink-muted">
          还没有 music.json，当前显示 10 首默认曲目；第一次保存后会写入正式文件。
        </p>
      ) : null}

      {store.status === "invalid" ? (
        <p className="mt-8 rounded-2xl border border-danger/30 bg-danger/5 p-4 text-sm leading-6 text-danger">
          music.json 读取失败，当前显示默认曲目。修复文件前不要保存，避免覆盖原数据。
          <span className="mt-1 block break-all opacity-70">
            {store.error}
          </span>
        </p>
      ) : null}

      <div className="mt-8 divide-y divide-line border-y border-line">
        {entries.map((entry, index) => (
          <div
            key={entry.id}
            className="grid gap-3 py-4 sm:grid-cols-[64px_minmax(0,1fr)_auto] sm:items-center"
          >
            {entry.cover ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={entry.cover}
                alt=""
                width={64}
                height={64}
                className="h-16 w-16 rounded-lg border border-line object-cover"
              />
            ) : (
              <span className="h-16 w-16 rounded-lg border border-line bg-surface" />
            )}
            <div className="min-w-0">
              <p className="text-xs tracking-[0.1em] text-ink-muted">
                {entry.type === "album" ? "专辑" : "曲目"}
                {entry.moment ? " · 推荐" : ""}
              </p>
              <h2 className="truncate text-lg font-medium text-ink">
                {entry.title}
              </h2>
              <p className="truncate text-sm text-ink-muted">
                {entry.artist} · 《{entry.album}》
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <form action={moveMusicAction}>
                <input type="hidden" name="id" value={entry.id} />
                <input type="hidden" name="direction" value="up" />
                <button
                  type="submit"
                  disabled={index === 0}
                  aria-label={`上移 ${entry.title}`}
                  className="grid h-11 w-11 place-items-center rounded-full border border-line text-ink-muted disabled:opacity-30"
                >
                  ↑
                </button>
              </form>
              <form action={moveMusicAction}>
                <input type="hidden" name="id" value={entry.id} />
                <input type="hidden" name="direction" value="down" />
                <button
                  type="submit"
                  disabled={index === entries.length - 1}
                  aria-label={`下移 ${entry.title}`}
                  className="grid h-11 w-11 place-items-center rounded-full border border-line text-ink-muted disabled:opacity-30"
                >
                  ↓
                </button>
              </form>
              <Link
                href={`/studio/music/${entry.id}`}
                className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm text-ink-muted hover:text-ink"
              >
                编辑
              </Link>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
