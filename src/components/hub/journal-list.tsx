import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { readPosts } from "@/lib/site-content";

export async function JournalList() {
  const entries = await readPosts();

  if (entries.length === 0) {
    return <p className="hub-empty-line">还没有更新记录。</p>;
  }

  return (
    <div className="hub-journal-list">
      {entries.slice(0, 3).map((entry) => (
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
  );
}
