import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageIntro } from "@/components/hub/page-intro";
import { hasGameRatings } from "@/content/games";
import { socialLinks } from "@/content/site";
import { readGames } from "@/lib/site-content";
import { sitePageMetadata } from "@/lib/site-metadata";

export const dynamic = "force-dynamic";

export const metadata = sitePageMetadata({
  title: "Games",
  description: "Kacyraho 的游戏经历与游戏设计记录。",
  path: "/games",
});

export default async function GamesPage() {
  const gameEntries = await readGames();
  const steam = socialLinks.find((link) => link.id === "steam");

  return (
    <div className="hub-page">
      <PageIntro
        title="游戏"
        english="Worlds I spend time in."
        lead="游戏收藏、游玩记录与设计想法。"
      >
        <p className="hub-platform-row">
          <span>Steam</span>
          {steam?.href ? (
            <a
              href={steam.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Steam 主页（在新窗口打开）"
            >
              Steam 主页
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          ) : (
            <span className="hub-text-muted">链接待配置</span>
          )}
        </p>
      </PageIntro>

      <section className="hub-section" aria-label="游戏记录">
        {gameEntries.length === 0 ? (
          <p className="hub-empty-line">
            游戏收藏还在整理。想先看玩过什么，可以去上面的 Steam 主页。
          </p>
        ) : (
          <div className="hub-game-grid">
            {gameEntries.map((entry) => (
              <article className="hub-game-card" key={entry.slug}>
                <Link
                  className="hub-game-cover"
                  href={`/games/${entry.slug}`}
                  aria-label={`${entry.title} 详情`}
                >
                  {/* Local official art, already sized for the card. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={entry.cover}
                    alt={`${entry.title} 封面`}
                    width={600}
                    height={900}
                    loading="lazy"
                    decoding="async"
                  />
                </Link>
                <div className="hub-game-body">
                  <p className="hub-game-meta">
                    {entry.platform} · {entry.year}
                  </p>
                  <h2 className="hub-game-title">
                    <Link href={`/games/${entry.slug}`}>{entry.title}</Link>
                  </h2>
                  <p className="hub-game-original">{entry.originalTitle}</p>
                  <p className="hub-game-review">{entry.review}</p>
                  {hasGameRatings(entry.ratings) ? (
                    <p className="hub-game-score-note">
                      查看评分
                      <span>详情页八维雷达图</span>
                    </p>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
