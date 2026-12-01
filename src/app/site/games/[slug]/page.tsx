import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { RatingRadar } from "@/components/hub/rating-radar";
import { gameRatingKeys, hasGameRatings } from "@/content/games";
import { getGame } from "@/lib/site-content";
import { sitePageMetadata } from "@/lib/site-metadata";

interface GamePageProps {
  params: Promise<{ slug: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: GamePageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getGame(slug);
  if (!entry) return {};

  return sitePageMetadata({
    title: entry.title,
    description: entry.review,
    path: `/games/${entry.slug}`,
  });
}

export default async function GamePage({ params }: GamePageProps) {
  const { slug } = await params;
  const entry = await getGame(slug);
  if (!entry) notFound();

  return (
    <div className="hub-page">
      <Link className="hub-back-link" href="/games">
        <ArrowLeft size={15} aria-hidden="true" />
        返回 Games
      </Link>

      <header className="hub-game-detail-hero">
        <div
          className="hub-game-detail-bg"
          style={{ backgroundImage: `url(${entry.hero})` }}
          aria-hidden="true"
        />
        <div className="hub-game-detail-head">
          {/* Local official art, sized for the detail page. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="hub-game-detail-cover"
            src={entry.cover}
            alt={`${entry.title} 封面`}
            width={600}
            height={900}
            loading="eager"
            decoding="async"
          />
          <div className="hub-game-detail-copy">
            <p className="hub-game-meta">
              {entry.platform} · {entry.year} · {entry.developer}
            </p>
            <h1 className="hub-game-detail-title">{entry.title}</h1>
            <p className="hub-game-original">{entry.originalTitle}</p>
            <p className="hub-game-detail-review">{entry.review}</p>
            <a
              className="hub-text-link"
              href={entry.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              官方 / Steam 页面
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      <section className="hub-game-shots-section" aria-labelledby="game-shots">
        <h2 id="game-shots" className="hub-game-section-title">
          画面
        </h2>
        <div className="hub-game-shots">
          {entry.screenshots.map((src, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt={`${entry.title} 游戏画面 ${index + 1}`}
              width={1600}
              height={900}
              loading="lazy"
              decoding="async"
            />
          ))}
        </div>
      </section>

      {hasGameRatings(entry.ratings) ? (
        <section className="hub-game-rating-section" aria-labelledby="game-rating">
          <div className="hub-game-rating-copy">
            <h2 id="game-rating" className="hub-game-section-title">
              评分
            </h2>
            <p className="hub-game-rating-lead">
              八个维度，0–10 分。评分由站点所有者填写。
            </p>
            <dl className="hub-game-rating-list">
              {gameRatingKeys.map(({ key, label }) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{entry.ratings[key] ?? "—"}</dd>
                </div>
              ))}
            </dl>
          </div>
          <RatingRadar title={entry.title} ratings={entry.ratings} size={320} />
        </section>
      ) : null}

      <p className="hub-game-source">{entry.sourceNote}</p>
    </div>
  );
}
