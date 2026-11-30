import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { gameRatingKeys } from "@/content/games";
import { MediaPicker } from "@/components/studio/media-picker";
import { emptyRatings, getGame } from "@/lib/site-content";
import { deleteGameAction, saveGameAction } from "../../actions";
import { requireStudioPage } from "../../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "编辑游戏",
  robots: { index: false, follow: false },
};

const inputClass =
  "mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand";
const labelClass = "block text-sm text-ink-muted";
const textareaClass =
  "mt-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-ink focus:border-brand";

export default async function StudioGameEditPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireStudioPage();
  const { slug } = await params;
  const isNew = slug === "new";
  const game = isNew
    ? {
        slug: "",
        title: "",
        originalTitle: "",
        platform: "",
        year: "",
        developer: "",
        cover: "",
        hero: "",
        screenshots: [],
        review: "",
        ratings: emptyRatings(),
        externalUrl: "",
        sourceNote: "",
      }
    : await getGame(slug);

  if (!game) notFound();

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/studio/games"
        className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
      >
        返回游戏管理
      </Link>
      <h1 className="mt-3 text-3xl font-semibold text-ink">
        {isNew ? "新建游戏" : `编辑：${game.title || game.slug}`}
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        保存后公开页立即更新。图片字段可填站内路径（/hub/...）或完整 URL。
      </p>

      <form action={saveGameAction} className="mt-8 space-y-5">
        <input type="hidden" name="originalSlug" value={game.slug} />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Slug
            <input
              name="slug"
              required
              pattern="[a-z0-9]+(?:-[a-z0-9]+)*"
              defaultValue={game.slug}
              placeholder="raging-loop"
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            标题
            <input
              name="title"
              required
              defaultValue={game.title}
              className={inputClass}
            />
          </label>
        </div>

        <label className={labelClass}>
          原名
          <input
            name="originalTitle"
            defaultValue={game.originalTitle}
            className={inputClass}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className={labelClass}>
            平台
            <input
              name="platform"
              defaultValue={game.platform}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            年份
            <input
              name="year"
              defaultValue={game.year}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            开发商
            <input
              name="developer"
              defaultValue={game.developer}
              className={inputClass}
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <MediaPicker
            name="cover"
            label="封面图"
            defaultValue={game.cover}
          />
          <MediaPicker
            name="hero"
            label="Hero 背景"
            defaultValue={game.hero}
          />
        </div>

        <MediaPicker
          name="screenshots"
          label="截图（每行一个 URL）"
          defaultValue={game.screenshots.join("\n")}
          multiple
        />

        <label className={labelClass}>
          点评（不剧透）
          <textarea
            name="review"
            rows={5}
            required
            defaultValue={game.review}
            className={textareaClass}
          />
        </label>

        <fieldset>
          <legend className="text-sm text-ink-muted">评分（0–10，留空为待评分）</legend>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {gameRatingKeys.map(({ key, label }) => (
              <label key={key} className="text-xs text-ink-muted">
                {label}
                <input
                  type="number"
                  name={`rating-${key}`}
                  min={0}
                  max={10}
                  step={1}
                  defaultValue={game.ratings[key] ?? ""}
                  className={inputClass}
                />
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            官方 / Steam 链接
            <input
              name="externalUrl"
              defaultValue={game.externalUrl}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            图片来源说明
            <input
              name="sourceNote"
              defaultValue={game.sourceNote}
              className={inputClass}
            />
          </label>
        </div>

        <button
          type="submit"
          className="min-h-11 rounded-full bg-brand px-6 text-sm font-medium text-canvas"
        >
          保存游戏
        </button>
      </form>

      {isNew ? null : (
        <form action={deleteGameAction} className="mt-10 border-t border-line pt-6">
          <input type="hidden" name="slug" value={game.slug} />
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            <input type="checkbox" name="confirm" value="yes" required />
            确认删除「{game.title}」，此操作不可恢复
          </label>
          <button
            type="submit"
            className="mt-3 min-h-11 rounded-full border border-danger/40 px-5 text-sm text-danger"
          >
            删除游戏
          </button>
        </form>
      )}
    </main>
  );
}
