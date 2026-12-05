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

// 没有 Studio posts.json 时作为公开站的真实初始记录。
export const journalEntries: JournalEntry[] = [
  {
    slug: "police-filing-2026-12-05",
    title: "公安联网备案通过",
    date: "2026-12-05",
    category: "site",
    summary:
      "网站完成公安联网备案，备案号川公网安备51130202000678号，页脚已补充查询入口。",
    body: [
      "2026-12-05，kacyraho.site 的公安联网备案通过，公安备案号为川公网安备51130202000678号。",
      "页脚已加入公安备案号与全国互联网安全管理服务平台查询链接；ICP 备案号同步更新为蜀ICP备2026076032号-1。",
      "备案门禁已完成，游局的公开开放验收继续进行。",
    ],
  },
  {
    slug: "icp-filing-2026-11-30",
    title: "个人网站完成 ICP 备案",
    date: "2026-11-30",
    category: "site",
    summary: "kacyraho.site 获得蜀ICP备2026076032号，备案信息已加入网站页脚。",
    body: [
      "2026-11-30，kacyraho.site 的 ICP 备案通过，备案号为蜀ICP备2026076032号。",
      "根域页脚已加入备案号与工信部备案查询链接；游局页脚也会在 play 开放后显示同一备案号。",
      "公安联网备案仍在审核中，通过后会补充公安备案号。",
    ],
  },
  {
    slug: "youju-0-1-22",
    title: "游局生产版本更新至 0.1.22",
    date: "2026-11-30",
    category: "dev",
    summary: "根域页脚上线 ICP 备案号；生产镜像 0.1.22 健康，play 仍保持关闭。",
    body: [
      "游局生产镜像更新到 0.1.22，根域个人站页脚显示 ICP 备案号。",
      "本次更新只涉及页脚展示，没有修改 play 入口、Caddy、DNS 或数据库。play.kacyraho.site 仍按计划保持 404。",
      "回滚镜像为 0.1.21。",
    ],
  },
  {
    slug: "studio-media-m2",
    title: "Studio 媒体库 M2 上线，验收进行中",
    date: "2026-11-29",
    category: "dev",
    summary: "媒体上传、索引、公开读取与备份纳入已完成；真实管理员上传和恢复验收仍待完成。",
    body: [
      "个人站 Studio 的媒体库 M2 已上线：支持 JPEG/PNG/WebP 上传、媒体索引、公开读取，以及 Games/Music 引用。",
      "媒体文件已纳入每日 Studio 备份。",
      "当前仍处于生产验收阶段：真实管理员上传、首次含媒体快照和 VPS 外 age identity 恢复尚未完成。",
    ],
  },
];

export function getJournalEntry(slug: string): JournalEntry | undefined {
  return journalEntries.find((entry) => entry.slug === slug);
}
