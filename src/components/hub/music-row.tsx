import { ArrowUpRight, Play } from "lucide-react";
import type { MusicEntry } from "@/content/music";

interface MusicRowProps {
  entry: MusicEntry;
}

export function MusicRow({ entry }: MusicRowProps) {
  const cover = entry.cover ? (
    // Cover art is local and already sized; a plain img avoids the
    // standalone image-optimizer restriction.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={entry.cover}
      alt={`${entry.title} 封面`}
      width={300}
      height={300}
      loading="lazy"
      decoding="async"
    />
  ) : null;

  const art = entry.externalUrl ? (
    <a
      className="hub-music-art"
      href={entry.externalUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`在 Apple Music 打开 ${entry.title} - ${entry.artist}（站外播放）`}
    >
      {cover}
      <span className="hub-music-play" aria-hidden="true">
        <Play size={16} />
      </span>
    </a>
  ) : (
    <span className="hub-music-art">{cover}</span>
  );

  return (
    <article className="hub-music-row">
      {art}
      <div className="hub-music-main">
        <span className="hub-music-kind">
          {entry.type === "album" ? "专辑" : "曲目"}
          {entry.moment ? (
            <span className="hub-music-pick">推荐</span>
          ) : null}
        </span>
        <strong>
          {entry.externalUrl ? (
            <a
              href={entry.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${entry.title} - ${entry.artist}（在新窗口打开）`}
            >
              {entry.title}
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          ) : (
            entry.title
          )}
        </strong>
        <p className="hub-music-meta">
          <span>{entry.artist}</span>
          {entry.album ? (
            <span className="hub-music-album"> · 《{entry.album}》</span>
          ) : null}
        </p>
      </div>
    </article>
  );
}
