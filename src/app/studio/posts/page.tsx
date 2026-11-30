import type { Metadata } from "next";
import Link from "next/link";
import { readPosts } from "@/lib/site-content";
import { requireStudioPage } from "../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "更新日志管理",
  robots: { index: false, follow: false },
};

export default async function StudioPostsPage() {
  await requireStudioPage();
  const posts = await readPosts();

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
          <h1 className="mt-3 text-3xl font-semibold text-ink">
            更新日志管理
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            共 {posts.length} 条。保存后更新日志页立即更新。
          </p>
        </div>
        <Link
          href="/studio/posts/new"
          className="inline-flex min-h-11 items-center rounded-full bg-brand px-5 text-sm font-medium text-canvas"
        >
          新建记录
        </Link>
      </div>

      {posts.length === 0 ? (
        <p className="mt-10 rounded-2xl border border-line bg-surface p-6 text-sm text-ink-muted">
          还没有更新记录。点「新建记录」开始。
        </p>
      ) : (
        <div className="mt-8 divide-y divide-line border-y border-line">
          {posts.map((post) => (
            <Link
              key={post.slug}
              href={`/studio/posts/${post.slug}`}
              className="block py-5 transition-colors hover:bg-surface"
            >
              <p className="text-xs tracking-[0.12em] text-ink-muted">
                {post.date} · {post.category}
              </p>
              <h2 className="mt-1 text-lg font-medium text-ink">{post.title}</h2>
              <p className="mt-1 line-clamp-2 text-sm leading-6 text-ink-muted">
                {post.summary}
              </p>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
