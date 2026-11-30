import { MusicRow } from "@/components/hub/music-row";
import { PageIntro } from "@/components/hub/page-intro";
import { readMusic } from "@/lib/site-content";
import { sitePageMetadata } from "@/lib/site-metadata";

export const metadata = sitePageMetadata({
  title: "Music",
  description: "Kacyraho 的音乐收藏与聆听记录。",
  path: "/music",
});

export const dynamic = "force-dynamic";

export default async function MusicPage() {
  const orderedEntries = await readMusic();

  return (
    <div className="hub-page">
      <PageIntro
        title="音乐"
        english="On repeat."
        lead="点封面或曲名去 Apple Music 播放；站内不自动播放，避免音量突变。"
      >
        <p className="hub-platform-row">
          <span>Apple Music</span>
          <span className="hub-text-muted">点击曲目打开</span>
        </p>
      </PageIntro>

      <section className="hub-section" aria-label="音乐记录">
        {orderedEntries.length === 0 ? (
          <p className="hub-empty-line">还没有整理。</p>
        ) : (
          <div className="hub-music-list">
            {orderedEntries.map((entry) => (
              <MusicRow key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
