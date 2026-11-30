import type { Metadata } from "next";
import Link from "next/link";
import { MediaDeleteButton } from "@/components/studio/media-delete-button";
import { MediaUploadForm } from "@/components/studio/media-upload-form";
import { findMediaReferences } from "@/lib/media-references";
import { mediaUrl } from "@/lib/media";
import {
  readGames,
  readMediaStore,
  readMusic,
} from "@/lib/site-content";
import { requireStudioPage } from "../guard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "媒体库",
  robots: { index: false, follow: false },
};

export default async function StudioMediaPage() {
  await requireStudioPage();
  const [store, games, music] = await Promise.all([
    readMediaStore(),
    readGames(),
    readMusic(),
  ]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-5xl px-5 py-10 sm:px-8">
      <Link
        href="/studio"
        className="inline-flex min-h-11 items-center text-sm text-ink-muted hover:text-ink"
      >
        返回 Studio
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-ink">媒体库</h1>
          <p className="mt-2 text-sm text-ink-muted">
            共 {store.items.length} 张。上传后在 Games / Music 表单里选择；旧 URL 仍然可用。
          </p>
        </div>
      </div>

      <div className="mt-6">
        <MediaUploadForm />
      </div>

      {store.status === "invalid" ? (
        <p className="mt-6 rounded-2xl border border-danger/30 bg-danger/5 p-4 text-sm leading-6 text-danger">
          media.json 读取失败，当前不能安全地删除或上传。请先修复文件。
          <span className="mt-1 block break-all opacity-70">
            {store.error}
          </span>
        </p>
      ) : null}

      {store.status === "missing" ? (
        <p className="mt-6 rounded-2xl border border-line bg-surface p-4 text-sm leading-6 text-ink-muted">
          还没有 media.json。上传第一张图片后会创建索引。
        </p>
      ) : null}

      {store.items.length === 0 ? (
        <p className="mt-8 text-sm text-ink-muted">媒体库还是空的。</p>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {store.items
            .slice()
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
            .map((item) => {
              const references = findMediaReferences(item.id, games, music);
              return (
                <article
                  key={item.id}
                  className="rounded-2xl border border-line bg-surface p-3"
                >
                  {/* Local media is served by the /media route; no optimizer. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={mediaUrl(item.id)}
                    alt=""
                    width={item.width}
                    height={item.height}
                    loading="lazy"
                    className="aspect-square w-full rounded-xl border border-line object-cover"
                  />
                  <div className="mt-3 min-w-0">
                    <p className="truncate font-mono text-xs text-ink-muted">
                      {item.id}
                    </p>
                    <p className="mt-1 text-sm text-ink">
                      {item.width}×{item.height} · {(item.size / 1024).toFixed(0)} KB
                    </p>
                    <p className="mt-1 text-xs text-ink-muted">
                      {new Date(item.createdAt).toLocaleString("zh-CN")}
                    </p>
                  </div>
                  <div className="mt-3">
                    <MediaDeleteButton
                      id={item.id}
                      inUse={references.length > 0}
                    />
                    {references.length > 0 ? (
                      <p className="mt-2 text-xs leading-5 text-ink-muted">
                        {references.join("；")}
                      </p>
                    ) : null}
                  </div>
                </article>
              );
            })}
        </div>
      )}
    </main>
  );
}
