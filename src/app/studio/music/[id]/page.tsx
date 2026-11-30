import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { MusicEntry } from "@/content/music";
import { DeleteMusicForm } from "@/components/studio/delete-music-form";
import { MediaPicker } from "@/components/studio/media-picker";
import { readMusicStore } from "@/lib/site-content";
import { saveMusicAction } from "../../actions";
import { requireStudioPage } from "../../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "编辑音乐",
  robots: { index: false, follow: false },
};

const inputClass =
  "mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand";
const labelClass = "block text-sm text-ink-muted";

export default async function StudioMusicEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStudioPage();
  const { id } = await params;
  const isNew = id === "new";
  const store = await readMusicStore();
  const entry = isNew
    ? ({
        id: "",
        title: "",
        artist: "",
        album: "",
        type: "track",
        cover: "",
        externalUrl: "",
        moment: false,
        sortOrder: 0,
      } satisfies MusicEntry)
    : store.entries.find((item) => item.id === id);

  if (!entry) notFound();

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-5 py-10 sm:px-8">
      <Link
        href="/studio/music"
        className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
      >
        返回音乐管理
      </Link>
      <h1 className="mt-3 text-3xl font-semibold text-ink">
        {isNew ? "新增音乐" : `编辑：${entry.title || entry.id}`}
      </h1>
      <p className="mt-2 text-sm text-ink-muted">
        封面可填 /hub/music/ 站内路径或 HTTPS 图片 URL；外链必须是 Apple Music。
      </p>

      <form action={saveMusicAction} className="mt-8 space-y-5">
        <input type="hidden" name="originalId" value={entry.id} />

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            曲名
            <input
              name="title"
              required
              defaultValue={entry.title}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            艺术家
            <input
              name="artist"
              required
              defaultValue={entry.artist}
              className={inputClass}
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            专辑
            <input
              name="album"
              defaultValue={entry.album}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            类型
            <select
              name="type"
              defaultValue={entry.type}
              className={inputClass}
            >
              <option value="track">曲目</option>
              <option value="album">专辑</option>
            </select>
          </label>
        </div>

        <MediaPicker
          name="cover"
          label="封面"
          defaultValue={entry.cover ?? ""}
        />

        <label className={labelClass}>
          Apple Music 链接
          <input
            name="externalUrl"
            defaultValue={entry.externalUrl ?? ""}
            placeholder="https://music.apple.com/..."
            className={inputClass}
          />
        </label>

        <label className="flex items-center gap-3 text-sm text-ink-muted">
          <input
            type="checkbox"
            name="moment"
            value="yes"
            defaultChecked={entry.moment}
          />
          标记为推荐
        </label>

        <button
          type="submit"
          className="min-h-11 rounded-full bg-brand px-6 text-sm font-medium text-canvas"
        >
          保存音乐
        </button>
      </form>

      {isNew ? null : (
        <DeleteMusicForm id={entry.id} title={entry.title} />
      )}
    </main>
  );
}
