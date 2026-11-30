import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { PageIntro } from "@/components/hub/page-intro";
import { journalCategories } from "@/content/journal";
import { readPosts } from "@/lib/site-content";
import { sitePageMetadata } from "@/lib/site-metadata";

export const dynamic = "force-dynamic";

export const metadata = sitePageMetadata({
  title: "更新日志",
  description: "Kacyraho 的站点更新与开发记录。",
  path: "/journal",
});

export default async function JournalPage() {
  const journalEntries = await readPosts();

  return (
    <div className="hub-page">
      <PageIntro
        title="更新日志"
        english="What changed."
        lead="站点、内容与开发上的变更记录。"
      />
      <section className="hub-section" aria-label="日志列表">
        {journalEntries.length === 0 ? (
          <p className="hub-empty-line">还没有更新记录。</p>
        ) : (
          <>
            <p className="hub-category-line">
              {journalCategories.map((category) => category.label).join(" / ")}
            </p>
            <div className="hub-journal-list">
              {journalEntries.map((entry) => (
                <Link className="hub-journal-row" href={`/journal/${entry.slug}`} key={entry.slug}>
                  <span className="hub-journal-date">{entry.date}</span>
                  <span className="hub-journal-main">
                    <strong>{entry.title}</strong>
                    <span>{entry.summary}</span>
                  </span>
                  <ArrowUpRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
