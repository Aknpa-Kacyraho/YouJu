export type JournalCategory = "site" | "content" | "fix" | "dev";

export const journalCategories: Array<{ id: JournalCategory; label: string }> = [
  { id: "site", label: "站点" },
  { id: "content", label: "内容" },
  { id: "fix", label: "修复" },
  { id: "dev", label: "开发" },
];

export interface JournalEntry {
  slug: string;
  title: string;
  date: string;
  category: JournalCategory;
  summary: string;
  body: string[];
}

// 第一版只保留真实内容的位置；没有文章时页面显示空状态。
export const journalEntries: JournalEntry[] = [];

export function getJournalEntry(slug: string): JournalEntry | undefined {
  return journalEntries.find((entry) => entry.slug === slug);
}
