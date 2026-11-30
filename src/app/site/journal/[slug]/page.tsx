import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageIntro } from "@/components/hub/page-intro";
import { getPost } from "@/lib/site-content";
import { sitePageMetadata } from "@/lib/site-metadata";

interface JournalEntryPageProps {
  params: Promise<{ slug: string }>;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: JournalEntryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const entry = await getPost(slug);
  if (!entry) return {};
  return sitePageMetadata({
    title: entry.title,
    description: entry.summary,
    path: `/journal/${entry.slug}`,
  });
}

export default async function JournalEntryPage({ params }: JournalEntryPageProps) {
  const { slug } = await params;
  const entry = await getPost(slug);
  if (!entry) notFound();

  return (
    <div className="hub-page">
      <Link className="hub-back-link" href="/journal">
        <ArrowLeft size={15} aria-hidden="true" />
        返回更新日志
      </Link>
      <PageIntro title={entry.title} lead={entry.summary} />
      <article className="hub-section hub-prose">
        <p className="hub-journal-date">
          {entry.date} / {entry.category}
        </p>
        {entry.body.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
      </article>
    </div>
  );
}
