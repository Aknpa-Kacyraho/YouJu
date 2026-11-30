import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  journalCategories,
  type JournalCategory,
} from "@/content/journal";
import { getPost } from "@/lib/site-content";
import { deletePostAction, savePostAction } from "../../actions";
import { requireStudioPage } from "../../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "编辑更新记录",
  robots: { index: false, follow: false },
};

const inputClass =
  "mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand";
const labelClass = "block text-sm text-ink-muted";
const textareaClass =
  "mt-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-ink focus:border-brand";

export default async function StudioPostEditPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireStudioPage();
  const { slug } = await params;
  const isNew = slug === "new";
  const post = isNew
    ? {
        slug: "",
        title: "",
        date: new Date().toISOString().slice(0, 10),
        category: "site" as JournalCategory,
        summary: "",
        body: [] as string[],
      }
    : await getPost(slug);

  if (!post) notFound();

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/studio/posts"
        className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
      >
        返回更新日志
      </Link>
      <h1 className="mt-3 text-3xl font-semibold text-ink">
        {isNew ? "新建记录" : `编辑：${post.title || post.slug}`}
      </h1>

      <form action={savePostAction} className="mt-8 space-y-5">
        <input type="hidden" name="originalSlug" value={post.slug} />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Slug
            <input
              name="slug"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              defaultValue={post.slug}
              placeholder="first-note"
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            日期
            <input
              type="date"
              name="date"
              required
              defaultValue={post.date}
              className={inputClass}
            />
          </label>
        </div>

        <label className={labelClass}>
          标题
          <input
            name="title"
            required
            defaultValue={post.title}
            className={inputClass}
          />
        </label>

        <label className={labelClass}>
          分类
          <select
            name="category"
            defaultValue={post.category}
            className={inputClass}
          >
            {journalCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.label}
              </option>
            ))}
          </select>
        </label>

        <label className={labelClass}>
          摘要
          <textarea
            name="summary"
            rows={2}
            required
            defaultValue={post.summary}
            className={textareaClass}
          />
        </label>

        <label className={labelClass}>
          正文（空行分段，纯文本）
          <textarea
            name="body"
            rows={16}
            required
            defaultValue={post.body.join("\n\n")}
            className={textareaClass}
          />
        </label>

        <button
          type="submit"
          className="min-h-11 rounded-full bg-brand px-6 text-sm font-medium text-canvas"
        >
          保存记录
        </button>
      </form>

      {isNew ? null : (
        <form action={deletePostAction} className="mt-10 border-t border-line pt-6">
          <input type="hidden" name="slug" value={post.slug} />
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            <input type="checkbox" name="confirm" value="yes" required />
            确认删除「{post.title}」，此操作不可恢复
          </label>
          <button
            type="submit"
            className="mt-3 min-h-11 rounded-full border border-danger/40 px-5 text-sm text-danger"
          >
            删除记录
          </button>
        </form>
      )}
    </main>
  );
}
